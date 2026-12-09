# Observações na reserva

## Why

A recepção anota à parte o que o hóspede pediu ("berço no quarto", "chega depois das 22h") e o que foi combinado. No caderno isso ficava ao lado da reserva; no sistema não há onde escrever. Pedido de 09/12/2026.

## What Changes

- Campo **Observações** (texto livre, opcional, até 1000 caracteres) na reserva.
- Preenchido na nova reserva, inclusive na reserva parcial.
- Aparece no detalhe da reserva (aba Resumo) e pode ser editado em qualquer status, sem entrar no modo de edição de datas e preço.
- Cada alteração fica no histórico da reserva (`reservation_events`, ação `notes_updated`).

## Capabilities

### New Capabilities

- `reservation-notes`: observações livres da reserva.

## Impact

Banco (coluna aditiva `reservations.notes`), rotas de reserva (criação, leitura e rota nova `PATCH /api/reservations/:id/notes`), nova reserva e detalhe da reserva no frontend.

## Non-goals

- Conferência das datas antes de salvar e mensagem de confirmação para o hóspede (discutidas em 09/12/2026, ficaram para depois).
- Tipo de ajuste no desconto.
- Mostrar as observações na tela Hoje ou mandá-las para a IA do WhatsApp.
