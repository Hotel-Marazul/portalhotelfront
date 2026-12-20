## 1. Confirmação ao concluir

- [ ] 1.1 Confirmação sempre, com saída antecipada e saldo na mesma janela.
  - `reserva-data.ts`: função pura com título, texto, aviso de saída antecipada (dia do hotel) e saldo.
  - `ReservationDrawer.tsx`: "Concluir hospedagem" passa pelo termo (se preciso) e sempre pela confirmação; a janela "Concluir com saldo em aberto?" sai.
  - Verificar:
    - `reserva-data.test.mjs`: saída antecipada no fuso do hotel, dia do check-out sem aviso, saldo no texto;
    - navegador: concluir sem saldo pede confirmação; "Voltar" não conclui; antes do check-out mostra o aviso.

## 2. Fechamento

- [ ] 2.1 `.mente/dominio` e `openspec-verify` com `verification.md` aprovado.
