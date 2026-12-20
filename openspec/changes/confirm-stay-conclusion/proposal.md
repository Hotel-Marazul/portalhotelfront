## Why

Em 20/12/2026, a reserva do Marcos Roberto Contini foi concluída 8 segundos depois do check-in, no dia da entrada. O botão principal da reserva troca de "Iniciar hospedagem" para "Concluir hospedagem" no mesmo lugar e, sem saldo e sem consumo, conclui no primeiro clique. O extrato final foi para o WhatsApp do hóspede e a correção precisou ser feita direto no banco.

## What Changes

- **"Concluir hospedagem" sempre pede confirmação.** A janela traz o nome do titular, o quarto e a data do check-out. Nada muda até a recepção confirmar.
- **Saída antecipada em destaque.** Se hoje, no fuso do hotel, é antes do dia do check-out, a janela avisa "Saída antecipada: o check-out estava marcado para dd/mm".
- **Saldo na mesma janela.** O saldo em aberto aparece nessa confirmação, no lugar da janela separada "Concluir com saldo em aberto?".
- **A ordem do check-out continua:** primeiro o termo de consumos (quando há consumo sem termo), depois a confirmação, depois a conclusão.
- **Continua igual:** o backend, as regras da transição e o envio do extrato final no check-out.

## Capabilities

### Modified Capabilities

- `reservation-lifecycle-and-availability`: requisito novo, "Confirmação antes de concluir a hospedagem".

## Impact

- **Frontend:** `ReservationDrawer.tsx` (fluxo do próximo passo) e uma função pura em `reserva-data.ts` com o texto da confirmação.
- **Backend, banco, Agents, produção:** não mudam.
