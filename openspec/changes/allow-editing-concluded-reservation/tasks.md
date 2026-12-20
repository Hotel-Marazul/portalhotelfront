## 1. Edição

- [x] 1.1 Backend aceita editar reserva concluída com motivo.
  - `updateReservationSchema` ganha `editReason`; o `PUT` aceita `Concluída`, exige o motivo (400 `CONCLUDED_EDIT_REASON_REQUIRED`), valida acompanhantes como na Hospedada e grava o motivo no evento `updated`.
  - Verificar: integração com troca de quarto e de valor numa concluída (status mantido, motivo no histórico, nenhum envio), sem motivo (400), quarto ocupado (409), cancelada (409).
- [x] 1.2 Campo Quarto no Editar da reserva.
  - `ReservationDrawer.tsx`: seletor com os quartos ativos e o atual marcado; cotação e `PUT` com o quarto escolhido.
  - Verificar: navegador troca o quarto de uma hospedada; quarto ocupado mostra o aviso da cotação.
- [x] 1.3 Concluída editável no portal, com motivo.
  - `canEdit` libera Concluída; uma janela de motivo serve ao salvar a edição, ao salvar uma pessoa na aba Hóspedes e ao arrastar no mapa da Agenda; `requireGuestNames` vale também para Concluída.
  - Verificar: `reserva-data.test.mjs` (`canEdit`); navegador troca o quarto de uma concluída com motivo e o histórico mostra o motivo.

## 2. Fechamento

- [x] 2.1 `.mente` (domínio e decisão técnica), `openspec-observe` e `openspec-verify` com `verification.md` aprovado.
