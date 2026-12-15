# Verificação: add-stay-split

Data: 2026-12-15 · Commit: f130fca

## Resultado
APROVADA COM RESSALVAS: todos os cenários estão implementados e cobertos por teste de backend com banco e por teste de regra pura no frontend; a tela ainda não foi conferida no navegador com o backend rodando.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Dividir estadia | `backend/src/modules/reservations/reservations.routes.ts:1587` (`splitReservationInTransaction`), `split.ts` (lados e status), `frontend/src/components/reserva/DividirEstadia.tsx` | `tests/integration/stay-split.test.ts`, `src/modules/reservations/split.test.ts`, `frontend/tests/dividir-estadia-data.test.mjs` | ✅ |
| · Casal muda de quarto | idem; preço via `priceSplitPiece` | stay-split: 670 / 860 / 860, titular Carla, grupo 2390, saldo 1390; `split.test.ts` "casal muda de quarto"; front "casal muda de quarto" | ✅ |
| · Quarto de destino ocupado | conferência de conflito por parte em `splitReservationInTransaction` | stay-split: 409 com "6105", nenhuma reserva nova, versão da original igual | ✅ (a tela mostra a mensagem do servidor; sem teste de tela) |
| · Parte dos hóspedes sai do hotel | `planSplitSides` (`move = null`) | stay-split: 2 reservas, titular sozinho em tarifa de solteiro; `split.test.ts`; front "sai do hotel…" | ✅ |
| · Diária manual | `priceSplitPiece` herda a diária pelo `existing`; `prices.<parte>` troca | stay-split: 900 / 1800 / 1000; front "diária manual…" | ✅ |
| · Pacote | 409 em `splitReservationInTransaction`; botão oculto (`canSplitStay`) | stay-split: 409 "pacote"; front "botão…" | ✅ |
| · Pedido repetido | chaves derivadas `split:stay`/`split:move` + impressão digital | stay-split: 200 com os mesmos ids; 409 com dados diferentes | ✅ |
| · (design) mínimo de noites | `relaxMinimumNights` em `resolveReservationPricingSnapshot` | stay-split: tarifa de 3 noites dividida em 1 + 2 (713 / 946 / 946) | ✅ |
| Divisão com hóspede na casa | `splitStatuses` (`split.ts`), `/split/handover` (`reservations.routes.ts:1864`) | stay-split + `split.test.ts` "status das partes" | ✅ |
| · Divisão no dia | idem | stay-split: original Concluída, parte EmAndamento | ✅ |
| · Troca no dia marcado | `/split/handover`; botão "Fazer a troca" em `frontend/src/components/today/TodayMovement.tsx:56` | stay-split: 409 antes da data, 200 no dia (original Concluída, partes EmAndamento), 409 depois; today-data "a split original leaving today offers the handover…" | ✅ |
| Troca não é chegada nem saída | `counter-summary` (`reservations.routes.ts:2514`), `today-data.ts`, `rooms-data.ts`, `assistant.tools.ts` | stay-split: `checkInsHoje`/`checkOutsHoje` = 0; today-data "split parts are not arrivals…"; quartos-data "a split part is not an arrival…" | ✅ |
| · Painel no dia da troca | idem | idem | ✅ |
| (design) saldo e a receber por grupo | `getBookingGroupSummary`, `finance.service.ts:23`, `management.queries.ts:77` | stay-split (saldo do grupo 1390 e `balances` 1390); `financial-overview.test.ts` (grupo compensado) | ✅ |

## Testes executados
- `node scripts/openspec-audit.mjs add-stay-split` → 0 falhas, 0 avisos (5/7 tarefas: faltam esta verificação e a publicação).
- `cd backend && npm run build && npm test` → passou (157 testes).
- `cd backend && npm run test:integration:db` → passou (58/58 arquivos, banco `portal_hotel_test` no `marazul-db`).
- `cd frontend && npm run lint && npm run test:reservation` → lint sem erros; passou (216 testes).
- `cd frontend && npx tsc --noEmit` → sem erros.

## Ressalvas
- A tela "Dividir estadia" e o "Fazer a troca" não foram abertos no navegador com o backend no ar; os contratos que ela chama (`/api/rooms/availability` com `guestCount`/`extraBeds`, `/api/client` → `{ items }`, `/api/client/create` → hóspede com `id`) foram conferidos no código do backend.
- Novo titular de parte que nasce hospedada não passa pela conferência de CEP/país do check-in comum.
- Se a original for cancelada depois da divisão, o sinal dela sai da soma do grupo (reserva cancelada não entra no total nem no pago do grupo), como já era nos grupos de vários quartos.
- Valores das partes são os atuais (tabela da categoria e versão atual da tarifa especial), como na edição de reserva.

## Observabilidade
Resultado: OK COM RESSALVAS

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `POST /api/reservations/:id/split/preview` (`backend/src/modules/reservations/reservations.routes.ts:1819`) | 4xx: linha de acesso com método, caminho (id da reserva) e status; 5xx: `unhandled_error` com stack no log | Sim: nenhum log novo; resposta só com quarto, datas, pessoas e preço | Não grava nada (ROLLBACK), não precisa | OK |
| `POST /api/reservations/:id/split` (`reservations.routes.ts:1840`, lógica em `:1587`) | Idem; mensagens 400/409 dizem o quarto ou o lado que falhou | Sim | Evento `split` na original (estado anterior/novo, `partIds`, `splitDate`, autor, `correlation_id` = chave do pedido); `created` em cada parte com `splitFromReservationId`; `status_transition` quando a original conclui | OK |
| `POST /api/reservations/:id/split/handover` (`reservations.routes.ts:1864`) | Idem | Sim | `status_transition` na original e em cada parte, com autor e motivo "Troca de quarto da estadia dividida." | OK |
| `GET /api/reservations/counter-summary` (`reservations.routes.ts:2514`) | 5xx: `unhandled_error` | Sim | Só leitura | OK |
| A receber do Financeiro (`backend/src/modules/finance/finance.service.ts:23`) e da Gestão (`backend/src/modules/management/management.queries.ts:77`) | 5xx: `unhandled_error` | Sim | Só leitura | OK |

- Erro provocado: `cd backend && npm run test:integration:db -- stay-split` (quarto de destino ocupado e repetição com dados diferentes) → `127.0.0.1 POST /api/reservations/34dc3e47-0427-46d5-b953-9a394dcf1e4f/split 409 95 3.008 ms`, e no banco nenhuma reserva nova e `version` da original inalterada.
- Diagnóstico pelo banco: `SELECT * FROM reservation_events WHERE correlation_id = '<chave do pedido>'` mostra a divisão inteira (original e partes); `reservations.split_from_reservation_id` liga as partes à original.
- Ressalvas:
  - Como no resto das rotas de reserva, os 4xx não têm a mensagem no log, só a linha de acesso com status; a mensagem fica na resposta para a recepção. Não foi adicionado log novo.
  - Parte que nasce hospedada (divisão no dia ou "Fazer a troca") não passa pela conferência de CEP/país do novo titular feita no check-in comum; o evento registra quem fez.
