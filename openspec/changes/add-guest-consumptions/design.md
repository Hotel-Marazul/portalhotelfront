## Context

A motivação está em `proposal.md`. Este é o estado do código que define a abordagem:

- O saldo da reserva é calculado em quatro lugares, sempre como `total_price − soma de reservation_payments`:
  - `getReservationDetailsByIds` em `modules/reservations/reservations.routes.ts`, que gera `totalPaid`, `balanceDue` e `financialException`;
  - o limite do `POST /reservations/:id/payments`, no mesmo arquivo;
  - `balances()` em `modules/management/management.queries.ts`, que alimenta o "a receber" e o "vencido" da Gestão;
  - `reservationTotals()` em `modules/finance/finance.service.ts`.
- `total_price` vem de `calculateReservationTotal` e alimenta a receita da Gestão por noite. Ele não deve mudar com consumo.
- `reservation_events` é append-only (trigger), com `action` livre. A aba Histórico da reserva já lê dali.
- Os papéis estão em `canManage`/`requireRole`. A recepção (`receptionist`) não edita tarifa.
- Tarifas (`app/categoria/page.tsx`) já está cheia em 1440×900. O padrão de "desativar em vez de apagar" (`deactivate-instead-of-delete`) vale para cadastros.

## Goals / Non-Goals

**Goals:**

- Uma regra só para "conta da reserva" = diárias + consumos ativos, usada nos quatro lugares.
- Lançamento rápido no balcão: item, quantidade e salvar.
- Preço congelado no lançamento.

**Non-Goals:**

- Estoque, comanda separada, desconto em consumo.
- Mudar `calculateReservationTotal`, `total_price` ou a receita da Gestão.

## Decisions

### 1. Tabelas

`consumption_items`:
- `id`, `name` (único sem diferenciar caixa), `unit_price NUMERIC(10,2) CHECK (> 0)`;
- `active`, `deactivated_at`, `deactivated_by`, como nos outros cadastros;
- `created_at` e `updated_at`.

`reservation_consumptions`:
- `id`, `reservation_id`, `item_id`;
- `item_name` e `unit_price`, copiados do item no lançamento;
- `quantity INTEGER CHECK (1..99)`;
- `amount NUMERIC(10,2)`, que é `unit_price × quantity`, gravado;
- `idempotency_key UUID` único por reserva: um duplo clique no balcão não lança duas vezes;
- `created_by`, `created_at`;
- `cancelled_at`, `cancelled_by`, `cancel_reason`, com `CHECK (cancelled_at IS NULL OR cancel_reason IS NOT NULL)`.

Os três itens iniciais só são gravados quando `consumption_items` está vazia, numa transação com trava da tabela. Se o Gerente renomear ou desativar um deles, a subida seguinte não o recria.

### 2. Conta da reserva numa view

A view `reservation_consumption_totals` traz `reservation_id` e `consumptions_total`, somando só os lançamentos não cancelados. Os quatro cálculos de saldo passam a usar `total_price + COALESCE(consumptions_total, 0)`, por `LEFT JOIN` na view ou por subconsulta. Nunca por `JOIN` direto em `reservation_consumptions` junto com `reservation_payments`, porque isso multiplicaria as linhas.

- O detalhe da reserva ganha `consumptionsTotal`, e `balanceDue` e `financialException` passam a usar a conta. `totalPrice` continua sendo só as diárias.
- O limite do pagamento usa a conta. Pagar o consumo é um pagamento comum.
- A receita da Gestão (`management.queries.ts`, por noite) e a `revenue-summary` continuam em `total_price`.

Alternativa descartada: somar o consumo em `total_price`. Isso distorceria a diária média e a receita por noite, e misturaria um campo que vem de `calculateReservationTotal` com lançamentos manuais.

### 3. Rotas

- `GET /api/consumption-items?includeInactive=`: todos os perfis veem os ativos, e só `canManage` vê os inativos.
- `POST /api/consumption-items` e `PUT /api/consumption-items/:id` (nome e preço): só `requireRole("admin")`. Grava `consumption_item_changed` em `audit_events` com o antes e o depois.
- `POST /api/consumption-items/:id/deactivate|reactivate`: só `admin`.
- `GET /api/reservations/:id/consumptions`: todos os perfis.
- `POST /api/reservations/:id/consumptions` (`itemId`, `quantity`, `idempotencyKey`): todos os perfis. Trava a reserva com `FOR UPDATE`, recusa com 409 se o status não for `EmAndamento` nem `Concluída` e com 400 se o item estiver inativo. Grava `consumption_added` em `reservation_events`.
- `POST /api/reservations/:id/consumptions/:consumptionId/cancel` (`reason`): todos os perfis. 409 se já cancelado. Grava `consumption_cancelled` em `reservation_events`.

### 4. Tela

- **Tarifas:** um botão "Itens de consumo" no cabeçalho, só para quem gerencia, abre um `Sheet` com a lista, o preço e as ações. A página continua cabendo em 1440×900.
- **Reserva aberta:** aba "Consumos", entre Hóspedes e Pagamentos. Lista os lançamentos (item, quantidade, valor, quem e quando) e os cancelados riscados com o motivo. Tem o botão "Lançar consumo", que abre um formulário curto: item, quantidade com − e +, e o valor calculado.
- **Pagamentos:** a linha de saldo mostra diárias, consumos, pago e saldo.
- **Hoje:** na aba Hospedados, um botão "Consumo" por linha abre o mesmo formulário de lançamento, sem abrir a reserva.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas e serviços | Sim, módulo novo `consumptions` | Lançamento em reserva errada | Status checado com a reserva travada. Cancelamento com motivo |
| Frontend | Sim: aba nova, botão no Hoje, sheet em Tarifas | Aba a mais aperta a reserva no celular | Abas com rolagem lateral, como já é hoje |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: duas tabelas, uma view e três itens iniciais | Um `JOIN` errado no saldo multiplicaria valores | Testes de saldo com pagamento e consumo juntos. As tabelas são aditivas |
| Papéis | Recepção lança e cancela, Gerente cadastra itens | A recepção mudar preço | `requireRole("admin")` nas rotas de item, coberto na matriz |
| Preço (`calculateReservationTotal`, `pricing_rules`) | Não. `total_price` não muda | — | — |
| Saldo e pagamento | Sim: conta = diárias + consumos | Pagamento recusado ou aceito errado | Testes de limite com consumo. Reverter o commit volta ao saldo só de diárias |
| Contrato de API | Aditivo: `consumptionsTotal` no detalhe da reserva. `balanceDue` muda de valor quando há consumo | Tela antiga mostra saldo sem explicar a diferença | Frontend publicado junto |
| Produção (Caddy, Compose, env, volume) | Não | — | — |
| Rollback | Reverter o código | Com consumos lançados, o saldo volta a ignorá-los | As tabelas ficam, e voltar a versão restaura |

## Risks / Trade-offs

- [O consumo em reserva concluída muda um saldo que já estava zerado] → é o caso do frigobar conferido na saída. O saldo reaparece em "a receber" e no "vencido" da Gestão, que é o lugar certo para cobrar.
- [Preço com centavos] → `NUMERIC`, com o valor calculado em centavos no backend.
- [Recepção cancela o próprio erro sem aprovação] → o cancelamento fica no histórico da reserva, com quem, quando e o motivo.

## Migration Plan

1. Subir backend e frontend juntos. As tabelas e os três itens nascem na subida.
2. O Gerente confere os preços em Tarifas → Itens de consumo.
3. Rollback: reverter os commits. As tabelas podem ficar.

## Open Questions

Nenhuma.
