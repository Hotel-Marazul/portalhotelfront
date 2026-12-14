## Context

- `POST /api/reservations` cria uma reserva por vez, numa transação, com trava consultiva por chave de idempotência e por quarto, conferência de conflito de datas, cálculo de preço e evento `created`.
- Cada reserva tem `idempotency_key` única e `idempotency_fingerprint`.
- Pagamentos, consumos, transições e cancelamento são por reserva.

## Decisions

### 1. Modelo
`reservations.booking_group_id UUID NULL`, com índice parcial. Reserva sozinha tem `NULL`. Não existe tabela de grupo: o grupo é o conjunto de reservas com o mesmo id.

### 2. Criação atômica
`POST /api/reservations/group` com:

```json
{
  "clientId": "uuid", "checkInDate": "AAAA-MM-DD", "checkOutDate": "AAAA-MM-DD",
  "status": "Pendente" | "Confirmada", "statusReason": "…", "notes": "…",
  "idempotencyKey": "uuid",
  "rooms": [
    { "roomId": "uuid", "mealPlan": "breakfast" | "half_board",
      "ratePlanId": "uuid" | null, "ratePlanVersion": 1,
      "guests": [{ "name": "", "age": 8, "pricingRuleId": "uuid" | null }],
      "dailyRateOverride": 900, "discountAmount": 0, "priceOverrideReason": "…" }
  ]
}
```

De 2 a 10 quartos, sem repetir quarto. A lógica de criação do `POST /api/reservations` vira uma função usada pelas duas rotas, dentro de uma única transação. As travas dos quartos são pegas em ordem de id antes de criar, para duas recepções não se travarem. Qualquer erro desfaz tudo.

Resposta `201`: `{ "bookingGroupId": "uuid", "reservations": [ReservationDetail, …] }`, na ordem de `rooms`.

### 3. Idempotência
`booking_group_id` e as chaves de cada reserva saem da chave do pedido (hash de `idempotencyKey` + posição). Repetir o mesmo pedido devolve `200` com as mesmas reservas; repetir com dados diferentes devolve `409`, como na reserva sozinha.

### 4. Leitura
O detalhe (`GET /api/reservations/:id` e as respostas de escrita) ganha `bookingGroupId` e `group`: lista dos outros quartos (`id`, `roomLabel`, `status`, `totalPrice`, `balanceDue`) e somas (`totalPrice`, `balanceDue`) do grupo, contando a própria reserva. Quarto cancelado continua na lista, mas fica fora das somas. A lista de reservas ganha só `bookingGroupId`.

### 5. Tela
A nova reserva mantém o formulário atual como "Quarto 1". "Adicionar outro quarto" abre outro bloco com ocupação, alimentação, tarifa, lista de quartos (sem os já escolhidos) e ajuste de preço, cada um com a própria cotação. O resumo mostra o total de cada quarto e o total do grupo. Sem bloco extra, a tela usa a rota de sempre.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: criação refatorada em função, rota de grupo, detalhe | Refatoração quebrar a reserva sozinha | Suíte de integração inteira de reservas antes do commit |
| Frontend | Sim: nova reserva e detalhe | Formulário ficar alto demais | A coluna do formulário já rola; cada bloco tem "Tirar este quarto" |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: 1 coluna nula e índice | Nenhum dado muda | Coluna aditiva |
| Papéis | Iguais aos da reserva sozinha (Confirmada só gerente) | — | — |
| Reserva / disponibilidade | Sim: vários quartos numa transação | Overbooking ou trava cruzada | Travas por quarto em ordem fixa; conflito confere cada quarto |
| Preço | Não muda: cada quarto usa o cálculo central | — | — |
| Contrato de API | Aditivo: rota nova, `bookingGroupId` e `group` no detalhe | Nenhum | Campos opcionais |
| Rollback | Reverter o código | Grupos ficam como reservas soltas | Sem efeito em preço ou disponibilidade |
