# Dividir estadia

## Why

Um quarto com dois casais de 26 a 29/12, e um casal muda para outro quarto no dia 27. Só a noite de 26 deve ser cobrada para 4 pessoas; nas outras, cada casal paga a tarifa de casal no próprio quarto. Hoje a reserva tem um quarto e uma ocupação para a estadia inteira, e nada no sistema separa isso. Pedido de 15/12/2026.

## What Changes

- No detalhe da reserva, botão **"Dividir estadia"**: a recepção escolhe a data, quem muda e para onde vai (outro quarto ou "Sai do hotel").
- O sistema grava tudo de uma vez (ou nada):
  - a reserva original (mesmo número, pagamentos e histórico) fica só até a data, com todo mundo;
  - uma reserva nova para quem fica no quarto, da data até a saída;
  - uma reserva nova para quem muda de quarto (não existe quando a escolha é "Sai do hotel").
- O titular original vai com o lado dele; a parte sem ele ganha como titular um dos próprios hóspedes (cadastro existente ou rápido, com nome e telefone).
- Cada parte é precificada pelo cálculo de sempre, com a tarifa e a alimentação da original; a diária manual vem preenchida e a recepção ajusta; o desconto fica na original e pode ser redistribuído.
- As partes ficam no grupo da original (ou num grupo novo) e o detalhe mostra o total e o saldo somados.
- Funciona em reservas já existentes, Pendentes, Confirmadas ou Hospedadas. Pacote não divide.
- A troca no meio da estadia não conta como chegada nem saída no painel do dia.

## Capabilities

### New Capabilities

- `stay-split`: dividir uma reserva a partir de uma data, por troca de quarto ou saída de parte dos hóspedes.

O grupo de `add-multi-room-booking` passa a aceitar reservas com datas diferentes e reservas criadas antes (as partes de uma divisão): os não-objetivos "grupo com datas diferentes por quarto" e "juntar reservas já existentes num grupo" deixam de valer só para a divisão.

## Impact

Banco (coluna `reservations.split_from_reservation_id`), rota nova `POST /api/reservations/:id/split` (com prévia em `POST /api/reservations/:id/split/preview`), contagens do painel do dia, detalhe da reserva no frontend.

## Non-goals

- Desfazer a divisão (juntar de novo).
- Mover pagamento entre as partes.
- Dividir em mais de uma data numa operação (dá para dividir uma parte de novo depois).
- Titular que paga mas não se hospeda no quarto.
- Dividir reserva de pacote.
