# Verificação: add-guest-consumptions

Data: 2026-11-19 · Commit: 6b7a970

## Resultado
APROVADA COM RESSALVAS. Todos os cenários estão implementados, cobertos por testes que passaram e conferidos no navegador. As ressalvas são de tela e de observabilidade, não de comportamento.

## Requisitos

| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Itens: itens iniciais e não recriar o desativado | `backend/src/db/consumptions-schema.ts` (semeia só com a tabela vazia, com trava) | `guest-consumptions.test.ts:47` (três itens e preços; água desativada continua desativada depois de `initializeDatabase`) | ✅ |
| Itens: recepção tenta mudar preço | `backend/src/modules/consumptions/consumptions.routes.ts:21`, `:25` e `:35` (`requireRole("admin")`) | `guest-consumptions.test.ts:47` (403 em POST, PUT e desativar), `security-matrix.test.ts` (rotas de item na lista do Gerente), `consumos.mjs` (sem o botão em Tarifas) | ✅ |
| Itens: mudança de preço no histórico | `backend/src/modules/consumptions/items.service.ts` (`updateItem`) | `guest-consumptions.test.ts:47` (`consumption_item_changed` com 7 → 8), `consumos.mjs` (Gerente muda o preço da água) | ✅ |
| Itens: nome único, desativado oferece reativar | `items.service.ts` (`assertFreeName`, `inactive_duplicate`) | `guest-consumptions.test.ts:47` | ✅ |
| Lançar: duas latas | `backend/src/modules/consumptions/launches.service.ts` (`launchConsumption`) | `guest-consumptions.test.ts:114` e `:178`, `consumos.mjs` (pelo Hoje e pela reserva) | ✅ |
| Lançar: preço congelado | idem (`item_name` e `unit_price` copiados) | `guest-consumptions.test.ts:114` (14 e depois 8) | ✅ |
| Lançar: reserva antes do check-in | idem (`CONSUMPTION_STATUSES`, reserva travada) | `guest-consumptions.test.ts:114` (Pendente, Confirmada e Cancelada = 409; Concluída = 201) | ✅ |
| Lançar: item desativado | idem | `guest-consumptions.test.ts:114` (400, e os antigos continuam somando) | ✅ |
| Lançar: duplo clique | `UNIQUE (reservation_id, idempotency_key)`, chave por tentativa no `LaunchConsumptionDialog` | `guest-consumptions.test.ts:114` (duas chamadas simultâneas = 201 e 200; mesma chave com outra quantidade = 409) | ✅ |
| Cancelar | `launches.service.ts` (`cancelConsumption`) | `guest-consumptions.test.ts:114` (motivo obrigatório, segundo cancelamento = 409, `consumption_cancelled` com o motivo), `consumos.mjs` | ✅ |
| Conta: pagamento do consumo | view `reservation_consumption_totals`; `reservations.routes.ts` (detalhe e limite do pagamento) | `guest-consumptions.test.ts:178` (saldo 14, R$ 15 = 409, R$ 14 = 201, sem `financialException`), `consumos.mjs` (aba Pagamentos) | ✅ |
| Conta: Gestão | `management.queries.ts` (`balances`) | `guest-consumptions.test.ts:178` (receita igual, a receber +14), `management-metrics.test.ts` continua passando | ✅ |
| Conta: Financeiro e `total_price` intocado | `finance.service.ts` (`reservationTotals`) | `guest-consumptions.test.ts:178` (a receber +14, `total_price` = 500,00), `financial-overview.test.ts` continua passando | ✅ |

## Testes executados
- `cd backend && npm run build` → passou.
- `cd backend && npm test` → passou (125 testes).
- `cd backend && npm run test:integration:db` → passou (48/48 arquivos no banco `portal_hotel_test`), no commit aefa6ac. Os commits seguintes só mexem em frontend e documentação.
- `cd frontend && npm run lint` → passou.
- `cd frontend && npm run test:reservation` → passou (173 testes).
- Navegador (Chrome headless, backend na porta 5099 com o banco descartável `portal_hotel_e2e`, frontend em `next start` na 3399): `node tests/browser/consumos.mjs` → passou. Hoje e Tarifas cabem em 1440×900 sem rolar a página, e no celular o botão Consumo aparece sem rolagem horizontal.
- `node scripts/openspec-audit.mjs add-guest-consumptions` → 0 falhas, 0 avisos.

## Ressalvas
- Com a aba nova, as abas da reserva aberta (Resumo, Hóspedes, Consumos, Pagamentos · saldo, Histórico) passam da largura do painel em 1440 px, e "Histórico" fica parcialmente escondida, alcançável pela rolagem lateral que a lista de abas já tinha. Fica como está. Se incomodar, dá para encurtar "Pagamentos · saldo".
- O roteiro de navegador não roda no CI.
- O resumo da aba Histórico da reserva mostra só o último evento, como antes. Os lançamentos e cancelamentos aparecem completos na aba Consumos.

## Observabilidade
Resultado: OK COM RESSALVAS

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| Itens: criar, editar, desativar, reativar (`consumptions.routes.ts:21`, `:25` e `:35`) | 409 com a mensagem do nome, 403 para a recepção. Erro inesperado vira `unhandled_error` com método e caminho (o id na edição) | Sem dado pessoal | `consumption_item_changed` em `audit_events`, na mesma transação. Desativar e reativar guardam quem e quando na própria linha | OK |
| Listar e lançar consumo (`consumptions.routes.ts:46` e `:54`) | 409 com o andamento da reserva, 400 para item inativo ou quantidade fora da faixa. Erro inesperado vira `unhandled_error` com o id da reserva no caminho | O errorHandler não loga corpo | `consumption_added` em `reservation_events`, na mesma transação | OK |
| Cancelar (`consumptions.routes.ts:63`) | 409 se já cancelado, 404 se o lançamento não é da reserva. Erro inesperado vira `unhandled_error` com a reserva e o lançamento no caminho | Motivo só no histórico da reserva | `consumption_cancelled` com o motivo, e a linha guarda quem, quando e por quê | OK |
| Saldo, limite de pagamento, Gestão e Financeiro | Sem caminho novo de erro: as consultas existentes ganharam o `LEFT JOIN` na view | — | O pagamento continua em `reservation_events` como antes | OK |

- Erro provocado: com um trigger que falha no `INSERT` de `reservation_consumptions` no banco descartável, `POST /api/reservations/6586f37c-…/consumptions` → status 500 e `{"event":"unhandled_error","method":"POST","path":"/api/reservations/6586f37c-a502-48e0-87a8-c0f75439b876/consumptions","name":"error","message":"falha simulada do lançamento",…}`. O trigger foi removido em seguida.
- Ressalvas:
  - Os 409 de negócio (andamento da reserva, cancelamento repetido) não são logados. A recepção vê a mensagem, e nada muda no banco.
  - O desativar e o reativar de item não entram em `audit_events`, como nos outros cadastros (`deactivate-instead-of-delete`). O quem e quando ficam na própria linha.
