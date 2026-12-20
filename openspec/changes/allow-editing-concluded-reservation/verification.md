# Verificação: allow-editing-concluded-reservation

Data: 2026-12-20 · Commit: c468ef4

## Resultado
APROVADA. A edição tem o campo Quarto, e a reserva concluída pode ser editada com motivo obrigatório no backend, que vai para o histórico.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Trocar o quarto pela edição da reserva | `frontend/src/components/reserva/ReservaResumo.tsx:159`, `frontend/src/components/reservations/ReservationDrawer.tsx:290` (lista), `:306` (cotação), `:433` (`PUT`) | navegador local; `backend/tests/integration/concluded-reservation-edit.test.ts` (troca de quarto pelo `PUT`) | ✅ |
| Trocar o quarto de uma reserva hospedada | mesmo caminho | navegador local: Clara (hospedada) do 104 para o 105, banco com `105 / EmAndamento` | ⚠️ sem teste automatizado de componente |
| Quarto ocupado | cotação: `backend/src/modules/reservations/reservations.routes.ts:1056`; `PUT`: `:2104` | integração (concluída para o quarto C ocupado → 409); navegador: 103 ocupado mostrou "O quarto não está disponível para o período informado." | ✅ |
| Valor manual na troca | `resolveReservationPricingSnapshot` (`preserveManualRate`), sem mudança | sem teste novo: o comportamento já existia; o arrastar da Agenda segue mantendo a diária (`buildMovePayload`) | ⚠️ |
| Edição de reserva concluída com motivo | `reservations.routes.ts:2047` (400), `:2129` (acompanhantes como na Hospedada), `:2221` (motivo no evento); `reservations.schema.ts:165` | `concluded-reservation-edit.test.ts` | ✅ |
| Trocar o quarto de uma reserva concluída | `ReservationDrawer.tsx:419` (janela do motivo) | integração (status continua `Concluída`, `reason` no evento `updated`, `audit.reason` no detalhe); navegador: 105 → 104 com motivo, aba Histórico mostrou "Motivo: …" | ✅ |
| Concluída sem motivo | `reservations.routes.ts:2047` | integração (400 `CONCLUDED_EDIT_REASON_REQUIRED`, quarto não muda) | ✅ |
| Valor manual numa concluída | `reservations.routes.ts:2221` usa `editReason` no evento e mantém `price_override_reason` | integração (total 450, `price_override_reason` = motivo do preço, nenhum `statement_whatsapp_sent`) | ✅ |
| Arrastar uma reserva concluída na Agenda | `frontend/src/components/clientes/ReservationTimeline.tsx:151`, `:163`, `:298` | navegador local: soltar a Clara (concluída) no 105 abriu a janela do motivo e salvou com o motivo no histórico | ⚠️ sem teste automatizado de componente |
| Reserva cancelada | `reservations.routes.ts:2043` | integração (409) | ✅ |
| Motivo de 3 a 500 caracteres no portal | `frontend/src/components/reserva/reserva-data.ts:73`, `MotivoConcluidaDialog.tsx` | `frontend/tests/reserva-data.test.mjs:120` | ✅ |

## Testes executados
- `cd backend && npm run build && npm test` → passou (165 testes).
- `cd backend && npm run test:integration:db` → passou (69 de 69 arquivos, `# fail 0` em todos, incluindo `concluded-reservation-edit`).
- `cd frontend && npx tsc --noEmit -p . && npm run lint` → passou, sem aviso.
- `cd frontend && npm run test:reservation` → passou (245 testes).

## Ressalvas
- O frontend não tem testes de componente; o campo Quarto, a janela do motivo e o arrastar foram conferidos no navegador local.
- Salvar uma pessoa na aba Hóspedes de uma concluída pede o mesmo motivo (`handleSaveCompanion` em `ReservationDrawer.tsx`); desistir do motivo devolve `false` e o painel continua aberto, sem erro. Não foi clicado no navegador: a reserva de teste não tinha acompanhante.
- Na edição pelo drawer, valor de tabela é recalculado pelo novo quarto; no arrastar da Agenda, a diária é mantida quando a categoria muda. A diferença é de propósito (`design.md`, decisão 4).

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `PUT /api/reservations/:id` com reserva concluída (`reservations.routes.ts:2047`) | Sim: log de acesso com método, caminho (id da reserva) e status; erro 500 cai em `unhandled_error` | Sim: o log de acesso não grava corpo nem query (`backend/src/middlewares/security.ts:47`); o motivo fica só em `reservation_events` | Sim: evento `updated` com estado anterior e novo, autor, motivo e correlação | OK |
| `GET /api/reservations/:id` com `audit.reason` | Sem caminho novo de falha | O motivo é texto da equipe, visto pelos mesmos perfis que editam | Só leitura | OK |

- Erro provocado: `curl -X PUT /api/reservations/aaaaaaaa-…0004` sem `editReason`, com a reserva concluída → resposta `{"message":"Informe por que está alterando uma reserva já concluída.","details":{"code":"CONCLUDED_EDIT_REASON_REQUIRED"}}` e no log `::1 PUT /api/reservations/aaaaaaaa-0000-4000-8000-000000000004 400 125 7.251 ms`.
- Ressalvas: nenhuma.
