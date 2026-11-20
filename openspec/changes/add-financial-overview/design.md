## Context

A motivação está em `proposal.md`. Este é o estado do código que define a abordagem:

- O perfil Administrador (`platform_admin`), o `requireRole("platform_admin")` e o histórico `audit_events` com `recordAudit(client, actor, event)` já existem (`add-platform-admin-role`).
- Os pagamentos ficam em `reservation_payments`: lançamentos imutáveis, com estorno como linha negativa (`entry_type = 'reversal'`). `reservations.total_price` é o total da reserva e `check_in_date` é `timestamptz`, convertido para data no fuso do hotel (`env.HOTEL_TIMEZONE`).
- A Gestão (`modules/management`) já calcula receita, a receber e vencido por mês, só para o Gerente. Ela não muda.
- Não existe tabela de temporada. As datas da tarifa de verão (`activate-summer-tariffs`) usam fim exclusivo: 2026-12-01 a 2027-03-01.
- O banco já usa `btree_gist` e `EXCLUDE USING gist` para reservas. O `errorHandler` traduz qualquer `23P01` como conflito de quarto.

## Goals / Non-Goals

**Goals:**

- Mostrar ao Administrador, por temporada, recebido, a receber, despesas e saldo com números que batem com os lançamentos.
- Lançar, corrigir, pagar e anular despesas sem apagar nada, com tudo no Histórico.
- Deixar o formulário de despesa pronto para a `add-expense-capture` preencher a partir da foto.

**Non-Goals:**

- Foto, IA, itens da nota e anexos.
- Contabilidade: plano de contas, regime de competência, impostos.
- Mudar a Gestão, a `revenue-summary` ou qualquer cálculo de preço.

## Decisions

### 1. Tabelas

`seasons`:
- `id`, `name` (único sem diferenciar caixa), `starts_on DATE`, `ends_on DATE`.
- O fim é exclusivo, como nas tarifas: "Verão 2026/27, de 01/12 a 01/03" vale para check-ins até 28/02. A tela mostra as duas datas como foram digitadas.
- `CHECK (ends_on > starts_on)` e `EXCLUDE USING gist (daterange(starts_on, ends_on) WITH &&)`: o banco recusa sobreposição mesmo com duas gravações ao mesmo tempo.
- `created_by`, `created_at`, `updated_at`.

`expenses`:
- `id`, `season_id` (FK, obrigatório), `supplier`, `category` (CHECK com a lista fixa), `description`, `invoice_date DATE`, `amount NUMERIC(12,2) CHECK (amount > 0)`, `due_date DATE`, `paid_on DATE NULL`.
- `voided_at`, `voided_by`, `void_reason`: anular grava os três. A despesa anulada não volta.
- `version INTEGER`: a edição manda a versão que leu, e uma versão diferente responde 409. Dois Administradores editando a mesma despesa não sobrescrevem um ao outro sem saber.
- `created_by`, `created_at`, `updated_at`.
- Índice por `(season_id, due_date)`.

Categorias guardadas como código (`food_beverage`, `cleaning_laundry`, `maintenance`, `staff`, `utilities`, `taxes_fees`, `other`), com o rótulo em português no frontend.

Alternativa descartada: tabela de categorias editável. A lista foi decidida fixa, e uma tabela traria tela e regras de desativação sem pedido.

### 2. Números da temporada

Todos em centavos no SQL, com "hoje" no fuso do hotel:

- **Reservas da temporada:** `starts_on <= (check_in_date AT TIME ZONE tz)::date < ends_on`.
- **Recebido:** soma de `reservation_payments.amount` dessas reservas, qualquer que seja a data do lançamento. Os estornos já são negativos. Reservas canceladas entram, porque o dinheiro que ficou é dinheiro recebido.
- **A receber:** para cada reserva não cancelada, `max(0, total_price - pago)`, somado. Excesso de pagamento de reserva legada não vira número negativo.
- **Despesas pagas:** despesas não anuladas com `paid_on`.
- **A pagar:** não anuladas, sem `paid_on`, com `due_date >= hoje`.
- **Vencidas:** não anuladas, sem `paid_on`, com `due_date < hoje`.
- **Saldo:** recebido menos despesas pagas.
- **Por categoria:** total das despesas não anuladas (pagas ou não) por categoria.
- **Próximos vencimentos:** as não anuladas e sem `paid_on`, ordenadas pelo vencimento, vencidas primeiro, até 8.

Alternativa descartada: recebido pela data do pagamento. O sinal pago em outubro para janeiro ficaria fora do verão, e o dono decidiu que ele conta.

### 3. Rotas

Todas com `requireRole("platform_admin")`, em kebab-case:

- `GET /api/seasons`, `POST /api/seasons`, `PATCH /api/seasons/:id`;
- `GET /api/finance/summary?seasonId=`: números da seção 2. Sem `seasonId`, usa a temporada que contém hoje ou, fora dela, a mais recente;
- `GET /api/expenses?seasonId=&status=`, em que `status` é `open`, `overdue`, `paid`, `voided` ou vazio para todas;
- `POST /api/expenses`, `PATCH /api/expenses/:id` (campos, `paidOn` e `version`) e `POST /api/expenses/:id/void` (`reason`).

Uma temporada com despesas pode ter as datas alteradas. As despesas continuam ligadas a ela pelo id.

O conflito de temporada é checado na transação antes do `INSERT`, com a mensagem "Já existe a temporada X nesse período". O `23P01` que sobrar de uma corrida é traduzido na própria rota, antes de chegar ao `errorHandler`, que falaria em quarto.

### 4. Histórico

Ações novas em `audit_events`, com `details` de formato fixo:

- `season_created` e `season_updated`: nome e datas, antes e depois;
- `expense_created`: fornecedor, categoria, total, vencimento e temporada;
- `expense_updated`: só os campos que mudaram, antes e depois. Marcar ou desmarcar `paid_on` é uma edição;
- `expense_voided`: fornecedor, total e motivo.

O registro entra pelo mesmo `client` da transação: se ele falhar, a mudança é desfeita. A aba Histórico de `/usuarios` ganha os rótulos.

### 5. Tela

- Item "Financeiro" no menu com `roles: ["platform_admin"]`. Os outros perfis que abrem `/financeiro` voltam para a tela inicial.
- No topo, o seletor de temporada e o botão para cadastrar ou editar temporada.
- Uma faixa de números: recebido, despesas pagas, saldo, a receber, a pagar e vencidas.
- Embaixo, à esquerda, a lista de despesas com os filtros a pagar, vencidas, pagas, anuladas e todas, e o botão "Nova despesa". À direita, despesas por categoria e próximos vencimentos.
- Lançar e editar em `Sheet`, como nas outras telas. Anular pede o motivo num diálogo.
- Cabe em 1440×900 sem rolar a página, e a lista rola por dentro, seguindo a direção visual aprovada.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas e serviços | Sim, módulo novo `finance` | Uma conta errada no resumo engana o dono | Testes de integração com valores conhecidos. Reverter o commit |
| Frontend | Sim, tela e item de menu novos | A tela aparece para quem não deve | Item com `roles: ["platform_admin"]` e as rotas com 403 testadas na matriz |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: tabelas `seasons` e `expenses` | A restrição de sobreposição recusa uma temporada legítima | As tabelas são novas e aditivas, e o código antigo as ignora |
| Papéis | Não muda papel. Usa o `platform_admin` | — | — |
| Preço (`calculateReservationTotal`, `pricing_rules`) | Não | — | — |
| Contrato de API | Só rotas novas | — | Reverter o commit |
| Produção (Caddy, Compose, env, volume) | Não | — | — |
| Rollback | Reverter o código | Despesas lançadas ficam nas tabelas sem tela | Voltar a versão reaproveita os dados |

## Risks / Trade-offs

- [O recebido conta pelo check-in, e a Gestão mostra receita pelas noites] → são números diferentes de propósito. O rótulo diz "Recebido das reservas da temporada", e a nota de domínio explica.
- [Uma reserva que atravessa o fim da temporada] → entra inteira na temporada do check-in.
- [Temporada editada depois de ter despesas] → as despesas seguem pelo id e as somas mudam junto. Só o Administrador edita, e fica no Histórico.
- [Valores em ponto flutuante] → `NUMERIC` no banco, somas em centavos e conversão só na resposta.

## Migration Plan

1. Subir backend e frontend juntos. As tabelas nascem vazias.
2. O Administrador cadastra a temporada atual e começa a lançar as despesas.
3. Rollback: reverter os commits. As tabelas podem ficar.

## Open Questions

Nenhuma. A foto da nota e a IA ficam para a `add-expense-capture`.
