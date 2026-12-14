## Context

- `validateReservationGuests` (`reservations.routes.ts`) recusa `1 + guests.length > capacity` na criação, na edição e na cotação.
- `findAvailableRooms` (`availability.service.ts`) filtra `capacity >= guestCount`. Usado pela rota `/api/rooms/availability` (nova reserva) e por `facts.service.ts` (IA do WhatsApp).
- A nova reserva busca a lista com `guestCount=1` e separa no frontend (`groupRooms`) quem comporta o grupo. Antes de criar, confere de novo com o tamanho real do grupo.
- O preço já cobra cada acompanhante além do primeiro pela regra de idade. Nada muda no cálculo.

## Decisions

### 1. Limite
`EXTRA_BED_LIMIT = 2` em `backend/src/utils/reservation.ts`, espelhado em `nova-reserva-data.ts`. A reserva aceita `1 + guests.length <= capacity + 2`. Decidido com o usuário em 14/12/2026 (opções eram 1, 2 ou sem limite).

### 2. Disponibilidade
`findAvailableRooms` ganha a opção `extraBeds`. A rota aceita `extraBeds=1` na query; sem ela, o filtro continua estrito. Só a nova reserva do portal manda `extraBeds=1`. A IA do WhatsApp continua estrita, para não prometer colchão.

### 3. Tela
`groupRooms` passa a aceitar quartos até `capacity + 2`. Cada quarto que precisa de colchão mostra "+N colchão(ões)" na lista e o resumo mostra um aviso. A frase dos quartos que ficaram de fora passa a dizer o máximo com colchão.

### 4. Registro
O número de pessoas e a capacidade ficam no snapshot de preço e nos hóspedes da reserva. Não há campo novo: colchão = pessoas − capacidade, calculado na hora.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: validação de hóspedes, disponibilidade | Aceitar grupo grande demais | Limite fixo de 2, com teste de integração |
| Frontend | Sim: nova reserva (lista de quartos, resumo) | Recepção não perceber o colchão | Indicação no quarto e aviso no resumo |
| Agents (FastAPI) | Não | — | — |
| Banco | Não | — | — |
| Papéis | Recepção e gerente | Nenhum novo | — |
| Preço (`calculateReservationPricing`) | Não muda; adicionais já são cobrados por idade | — | — |
| Reserva / disponibilidade | Sim: ocupação acima da capacidade | Overbooking? Não: a disponibilidade por quarto e datas é a mesma | Reverter o código volta ao limite estrito; reservas já feitas continuam válidas na leitura, mas a edição delas passaria a recusar |
| Contrato de API | Aditivo: `extraBeds` na disponibilidade | Nenhum | Opcional |
| WhatsApp / IA | Não: continua estrito | — | — |
| Rollback | Reverter o código | Reservas com colchão não podem ser editadas sem tirar pessoas | Aumentar a capacidade do quarto antes de reverter |
