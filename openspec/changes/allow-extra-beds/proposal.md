# Colchão extra acima da capacidade do quarto

## Why

Quarto para 4 pessoas não aparece na nova reserva quando o grupo tem 5. Na prática o hotel coloca um colchão no chão e hospeda o grupo. Pedido de 14/12/2026.

## What Changes

- A reserva aceita até **2 pessoas acima da capacidade** do quarto (colchão extra). Quarto para 4 aceita até 6.
- Quem passa da capacidade é cobrado como **hóspede adicional**, pela regra de idade de sempre. O desconto manual continua disponível.
- Recepção e gerente podem fazer, sem aprovação extra.
- Na nova reserva, o quarto que precisa de colchão aparece na lista com a indicação "+1 colchão" ou "+2 colchões", e o resumo avisa antes de criar.
- A **IA do WhatsApp continua respeitando a capacidade** do quarto: não oferece colchão extra por conta própria.

## Capabilities

### New Capabilities

- `extra-beds`: ocupação acima da capacidade com colchão extra.

## Impact

Validação de hóspedes nas rotas de reserva (criação, edição e cotação), parâmetro novo na consulta de disponibilidade, nova reserva no frontend. Sem mudança no banco.

## Non-goals

- Cadastrar quantos colchões o hotel tem ou controlar o estoque deles.
- Cobrança específica de colchão.
- Colchão extra nas consultas da IA do WhatsApp e na landing.
