## Why

O Marcos Roberto Contini entrou no quarto 104, mas a reserva foi criada no 128. Para corrigir, a recepção não encontrou onde trocar o quarto: a tela "Editar" da reserva não tem campo de quarto (só o arrastar no mapa da Agenda troca), e a reserva já estava concluída, que o sistema não deixa editar. A correção precisou ser feita direto no banco.

## What Changes

- **Campo "Quarto" no Editar da reserva**, em toda reserva que pode ser editada: Pendente, Confirmada, Hospedada e, agora, Concluída.
  - Lista os quartos ativos, com o atual marcado. A cotação da edição mostra na hora se o quarto está ocupado nas datas e qual fica o valor.
  - Valor manual continua igual na troca; valor de tabela é recalculado pelo novo quarto, e a recepção pode digitar o valor manual com o motivo, como hoje.
- **Reserva Concluída pode ser editada como uma Hospedada:** quarto, datas, acompanhantes e valor, por todos os perfis.
  - Salvar exige o motivo "Por que está alterando uma reserva já concluída?". O motivo vai para o histórico da reserva.
  - A reserva continua Concluída. Nenhum extrato é reenviado; se precisar, a recepção usa "Enviar" na linha do extrato.
  - Vale também para salvar uma pessoa na aba Hóspedes e para arrastar a reserva no mapa da Agenda: os dois pedem o mesmo motivo.
- **Continua igual:** reserva Cancelada não pode ser editada; não existe "reabrir" uma reserva concluída; quarto e datas continuam sem poder sobrepor outra reserva.

## Capabilities

### Modified Capabilities

- `reservation-lifecycle-and-availability`: requisitos novos, "Trocar o quarto pela edição da reserva" e "Edição de reserva concluída com motivo".

## Impact

- **Backend:** `PUT /api/reservations/:id` aceita `Concluída` com o campo novo `editReason`; validação de acompanhantes igual à da Hospedada.
- **Frontend:** `ReservationDrawer.tsx` (campo Quarto, motivo), `reserva-data.ts` (`canEdit`), `ReservationTimeline.tsx` (motivo ao arrastar concluída).
- **Banco, Agents, produção:** não mudam.
