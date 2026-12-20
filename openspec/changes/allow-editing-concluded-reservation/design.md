## Context

- `PUT /api/reservations/:id` recusa `Cancelada` e `Concluída` com 409 ("não podem ser editadas"). Para `EmAndamento`, já valida acompanhante novo com a regra completa do check-in.
- O `PUT` já aceita `roomId` diferente: confere quarto em manutenção ou desativado, trava os dois quartos (`pg_advisory_xact_lock`) e procura sobreposição em `BLOCKING_RESERVATION_STATUSES`. O banco tem ainda a restrição `reservations_no_overlapping_stays`.
- O drawer da reserva manda sempre `roomId: reservation.roomId`. Trocar quarto só existe no arrastar da Agenda (`buildMovePayload`, que mantém a diária quando a categoria muda) e no encaixe de brechas (só Pendente e Confirmada).
- O evento `updated` grava em `reason` o `priceOverrideReason` (ou o motivo de preço já gravado).

## Goals / Non-Goals

**Goals:** a recepção corrige quarto, datas, pessoas e valor de qualquer reserva não cancelada, inclusive concluída, e o histórico diz por quê.

**Non-Goals:**
- reabrir uma reserva concluída (voltar para Hospedada);
- editar reserva cancelada;
- reenviar extrato ou ficha sozinho depois da edição;
- mudar o encaixe de brechas da Agenda.

## Decisions

### 1. `editReason` separado do motivo de preço

O corpo do `PUT` ganha `editReason` (3 a 500 caracteres, opcional no schema). Com a reserva `Concluída`, sem ele a resposta é 400 com `details.code = "CONCLUDED_EDIT_REASON_REQUIRED"`. O evento `updated` grava `editReason` em `reason`; sem ele, continua o motivo de preço. A coluna `price_override_reason` não recebe o `editReason`, para não trocar a justificativa do preço manual. Alternativa descartada: reusar `priceOverrideReason`, que apagaria a justificativa do valor.

### 2. Concluída segue a regra da Hospedada

Acompanhante novo numa concluída passa pela regra completa do check-in; quem já estava mantém só nome e idade. A troca de status não acontece na edição: o `UPDATE` grava o status que já estava.

### 3. Campo Quarto com a lista de quartos, não com a disponibilidade

`/api/rooms/availability` esconde o quarto atual nas datas da própria reserva e recusa datas passadas de uma concluída. O campo lista os quartos ativos (`/api/rooms`), com o atual sempre presente. A cotação (`/reservations/quote`, que já exclui a própria reserva) responde 409 "O quarto não está disponível" antes de salvar, e o `PUT` confere de novo dentro da transação.

### 4. Valor na troca pelo drawer

O drawer usa a cotação: valor manual é mantido (`preserveManualRate`), valor de tabela é recalculado pelo novo quarto e aparece antes de salvar. O arrastar da Agenda continua mantendo a diária quando a categoria muda. Os dois caminhos ficam diferentes de propósito: no drawer a recepção vê o novo total e pode digitar o valor manual.

### 5. Um só pedido de motivo no frontend

Os três caminhos que gravam uma concluída (salvar a edição, salvar uma pessoa na aba Hóspedes, arrastar na Agenda) pedem o motivo na mesma janela antes de enviar.

## Impacto

- **Regra de reserva:** reserva concluída deixa de ser imutável. Risco: alterar valor de uma conta fechada. Mitigação: motivo obrigatório no backend e evento `updated` com estado anterior e novo, autor e motivo.
- **Preço:** `calculateReservationTotal` e a cotação não mudam; a concluída passa pelo mesmo cálculo da Hospedada.
- **Papéis:** `receptionist`, `admin` e `platform_admin` editam concluída, como já editam hospedada.
- **Contrato de API:** campo novo opcional `editReason` no `PUT`. Quem não manda continua funcionando para os outros status.
- **Financeiro e relatórios:** mudar valor ou datas de uma concluída muda o saldo e os números do período; os pagamentos não mudam.
- **Volta atrás:** reverter os commits volta o 409 para concluída. Não há migration nem dado novo; os eventos gravados continuam válidos.
