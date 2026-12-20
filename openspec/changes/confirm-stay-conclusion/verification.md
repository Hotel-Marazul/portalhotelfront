# Verificação: confirm-stay-conclusion

Data: 2026-12-20 · Commit: c468ef4

## Resultado
APROVADA. "Concluir hospedagem" sempre passa pela confirmação, com saída antecipada e saldo na mesma janela, e "Voltar" não conclui.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Confirmação antes de concluir a hospedagem | `frontend/src/components/reserva/reserva-data.ts:107` (`conclusionPrompt`), `frontend/src/components/reservations/ReservationDrawer.tsx:568` | `frontend/tests/reserva-data.test.mjs:100` | ✅ |
| Concluir sem saldo e sem consumo | `ReservationDrawer.tsx:568` abre a janela em vez de chamar a transição; a janela "Concluir com saldo em aberto?" saiu | navegador local (Clara, 104): a janela abriu com nome, quarto e check-out | ⚠️ sem teste automatizado de componente |
| Voltar na confirmação | `ConfirmDialog` com "Voltar" fecha sem chamar `handleStatusChange` | navegador local: depois de "Voltar", `GET /api/reservations/…0004` devolveu `EmAndamento` | ⚠️ sem teste automatizado de componente |
| Saída antecipada | `reserva-data.ts:107`, comparação pelo dia do hotel (`formatReservationCalendarDate`) | `reserva-data.test.mjs:100` (antes, no dia e depois do check-out, inclusive 22/12 23:30 no hotel = 23/12 UTC) | ✅ |
| Saldo em aberto | `reserva-data.ts:107` (`balance`) e o texto na mesma janela | `reserva-data.test.mjs:100` | ✅ |
| Consumo sem termo | `ReservationDrawer.tsx:544`: o termo abre antes; `onSigned`/`onWaive` voltam a `handleNextStep(true)`, que abre a confirmação | sem teste: o fluxo do termo não mudou, só o passo seguinte | ⚠️ |

## Testes executados
- `cd frontend && npx tsc --noEmit -p . && npm run lint` → passou, sem aviso.
- `cd frontend && npm run test:reservation` → passou (245 testes).
- Navegador local (1440×900, Recepção): reserva hospedada com check-out em 21/12 mostrou "Saída antecipada: o check-out estava marcado para 21/12." e o saldo de R$ 800,00 na mesma janela.

## Ressalvas
- O frontend não tem testes de componente; os cenários de clique foram conferidos no navegador local.
- Só frontend: backend, banco e produção não mudam. `openspec-observe` não se aplica.
