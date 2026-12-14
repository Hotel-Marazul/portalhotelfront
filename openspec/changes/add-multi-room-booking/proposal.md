# Vários quartos na mesma reserva

## Why

A folha do hotel tem hóspedes com dois quartos no mesmo nome e no mesmo período. Hoje a recepção cria uma reserva de cada vez e nada mostra que elas andam juntas. Pedido de 14/12/2026.

## What Changes

- Na nova reserva, botão **"Adicionar outro quarto"**: cada quarto tem a própria ocupação (adultos, crianças e idades), alimentação, tarifa, valor cadastrado ou diária total manual, e desconto.
- Ao criar, o sistema grava **uma reserva por quarto**, todas de uma vez: ou todas são criadas, ou nenhuma (se um quarto ficar indisponível no meio, nada é gravado).
- As reservas ficam **ligadas no mesmo grupo**. Cada uma tem a própria conta, check-in, check-out e cancelamento.
- O detalhe de cada reserva mostra os outros quartos do grupo, com status, total e saldo, e o total e o saldo somados do grupo.
- Mesma pessoa, mesmas datas e mesmas observações para todos os quartos do grupo.

## Capabilities

### New Capabilities

- `multi-room-booking`: grupo de reservas criadas juntas para o mesmo hóspede.

## Impact

Banco (coluna `reservations.booking_group_id`), rota nova `POST /api/reservations/group`, detalhe da reserva, nova reserva e detalhe no frontend.

## Non-goals

- Uma conta única para o grupo (pagamento lançado em cada quarto).
- Grupo com datas diferentes por quarto.
- Reserva parcial em grupo.
- Juntar reservas já existentes num grupo ou tirar uma reserva do grupo.
