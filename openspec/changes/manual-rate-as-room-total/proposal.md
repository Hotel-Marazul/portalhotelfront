# Diária manual é o total do quarto, também na tarifa especial

## Why

Com tarifa especial escolhida, a nova reserva não deixa digitar a diária manual. A folha de valores do hotel traz o total por noite do quarto para o grupo (adultos e crianças juntos). A recepção quer marcar a ocupação com as idades e digitar esse total. Pedido de 14/12/2026.

## What Changes

- A **diária manual passa a ser o total por noite do quarto**, para o grupo todo. Os adicionais por idade **não são somados** por cima. Vale em qualquer reserva, com ou sem tarifa especial (decisão de 14/12/2026).
- Com **tarifa especial diária**, a diária manual é aceita e substitui o valor da tarifa.
- Com **pacote**, o valor manual é o **total do pacote** para o grupo. As datas fixas e o mínimo de noites do pacote continuam valendo.
- O motivo do ajuste continua obrigatório. Adultos, crianças e idades continuam registrados.
- Na tela, o campo passa a se chamar "Diária total do quarto" ("Total do pacote" no pacote), com a explicação de que já inclui todos os hóspedes.

## Capabilities

### Modified Capabilities

- Diária manual da reserva (preço).

## Impact

Cálculo central `calculateReservationPricing`, validação do corpo da reserva, preservação da diária manual na edição, troca de quarto pela agenda, nova reserva e edição da reserva no frontend. Sem mudança no banco.

## Non-goals

- Valor manual por pessoa ou por faixa de idade.
- Mudar o total de reservas já criadas: o snapshot de preço delas é mantido enquanto a ocupação, as datas e o preço não mudarem.
