## Context

- Uma reserva tem um quarto, um titular (`client_id`, conta como 1 pessoa) e acompanhantes (`reservation_guests`). O preço sai de `calculateReservationPricing` para a estadia inteira, com uma só ocupação.
- O grupo (`booking_group_id`, change `add-multi-room-booking`) liga reservas e soma total e saldo no detalhe.
- A estadia ocupa `[check_in, check_out)`: saída e entrada no mesmo dia, no mesmo quarto, não conflitam.
- O `PUT /api/reservations/:id` reprecifica com `resolveReservationPricingSnapshot`, herdando da reserva gravada a tarifa (id e versão), a alimentação, a diária manual e o desconto.
- O painel "Hoje" monta chegadas e saídas no frontend a partir da lista de reservas; `GET /api/reservations/counter-summary` conta check-ins e check-outs do dia no backend.

## Decisions

### 1. Modelo
Coluna `reservations.split_from_reservation_id UUID NULL REFERENCES reservations(id)`, com índice parcial. As partes novas apontam para a reserva dividida. Nenhuma tabela nova. As partes e a original ficam no `booking_group_id` da original; se ela não tinha grupo, um novo é criado e gravado também nela.

### 2. Rota
`POST /api/reservations/:id/split` e `POST /api/reservations/:id/split/preview` (mesmo corpo):

```json
{
  "version": 3,
  "idempotencyKey": "uuid",
  "splitDate": "2026-12-27",
  "holderMoves": false,
  "movingGuestIds": ["uuid", "uuid"],
  "destination": { "kind": "room", "roomId": "uuid" } | { "kind": "leave" },
  "newHolder": { "clientId": "uuid", "guestId": "uuid" },
  "prices": {
    "original": { "dailyRateOverride": 900, "discountAmount": 0, "priceOverrideReason": "…" },
    "stay": { … }, "move": { … }
  }
}
```

- `splitDate` estritamente entre a entrada e a saída da original.
- Quem muda = titular (se `holderMoves`) + `movingGuestIds`; quem fica = o resto. Os dois lados precisam de pelo menos uma pessoa.
- O lado sem o titular original precisa de `newHolder`: `guestId` é um dos acompanhantes desse lado, que deixa a lista de acompanhantes e vira titular com o cadastro `clientId` (a tela busca ou cadastra o hóspede antes, pela rota de hóspedes que já existe). Com `"leave"` e o titular ficando, não há `newHolder`.
- `destination.roomId` diferente do quarto da original.
- Resposta `201`: `{ bookingGroupId, original: ReservationDetail, parts: [ReservationDetail…] }`. A prévia responde `200` com `{ original, parts }` resumidos (quarto, datas, pessoas, preço calculado), calculados na mesma transação e desfeitos com `ROLLBACK`.

### 3. O que é gravado, numa transação
1. Trava da chave de idempotência e travas dos quartos (original e destino) em ordem de id; `FOR UPDATE` na original; confere `version`.
2. Recusa (409): status fora de Pendente, Confirmada ou Hospedada (`EmAndamento`); dados pendentes; tarifa de pacote.
3. Original: `check_out_date = splitDate`, mesmos hóspedes, reprecificada (ajuste de `prices.original`), `version + 1`, evento `split`.
4. Parte "fica": mesmo quarto, `splitDate → saída original`, titular original ou `newHolder`, acompanhantes de quem fica.
5. Parte "muda" (só com quarto de destino): quarto de destino, mesmas datas da parte "fica", com conferência de conflito.
6. Partes: acompanhantes copiados com identificação (nascimento, CPF, documento, vínculo e autorização conferida) e ids novos; evento `created` com `reason` "Divisão da reserva …".

### 4. Preço
Cada parte usa `resolveReservationPricingSnapshot` com a original como `existing`: mesma tarifa especial, mesma alimentação, mesma diária manual (se houver) e o motivo. Como na edição, os valores são os de hoje: a tarifa da categoria atual e, se a tarifa especial foi editada depois da reserva, a versão atual dela (a prévia mostra o resultado antes de gravar). O mínimo de noites da tarifa não é exigido nas partes (a estadia inteira já o cumpriu): a rota passa a tarifa com `minimumNights` zerado; o cálculo central não muda. O desconto fica na original; nas partes é 0, salvo se vier em `prices`. Desconto maior que o subtotal da parte recusa (400), como hoje.

### 5. Status
- Original Pendente ou Confirmada: as partes nascem com o mesmo status. A permissão de criar Confirmada (só gerente) não se aplica, porque a original já passou por ela.
- Original Hospedada e `splitDate` ≤ hoje: a original vira Concluída (evento `transitioned`, motivo "Divisão de estadia") e as partes nascem Hospedadas.
- Original Hospedada e `splitDate` > hoje: as partes nascem Confirmadas.

### 6. Troca no dia
`POST /api/reservations/:id/split/handover` (corpo `{ version }`) na original Hospedada, a partir da data da divisão: numa transação, conclui a original e põe Hospedadas as partes Confirmadas ou Pendentes, sem pedir de novo dados de check-in (os hóspedes já fizeram o check-in na original). No painel "Hoje", a original aparece nas saídas com a ação "Fazer a troca" e as partes não aparecem nas chegadas. `counter-summary` deixa de contar partes como check-in e originais divididas como check-out.

### 7. Leitura
Detalhe e lista ganham `splitFromReservationId` e, na original, `splitInto: [id…]`. Cada item de `group.reservations` ganha `checkInDate` e `checkOutDate`, porque o mesmo quarto pode aparecer duas vezes no grupo. O saldo do grupo passa a ser o total do grupo menos tudo o que foi pago nele: o sinal maior que a diária que ficou na original abate o saldo das partes (antes, o saldo de cada reserva era somado sem crédito). O mesmo vale para o "a receber" do Financeiro (`finance.service.ts`, saldo por conta = grupo) e da Gestão (`balances` em `management.queries.ts`, crédito do grupo abate as outras reservas a partir da que sai primeiro).

### 8. Idempotência
As chaves das partes saem da chave do pedido (`derivedUuid(key, "split:stay" | "split:move")`). Repetir o mesmo pedido devolve `200` com as mesmas reservas; com dados diferentes, `409`.

### 9. Tela
"Dividir estadia" no detalhe (`ReservationDrawer`), para recepção e gerente, oculto em pacote, cancelada, concluída e dados pendentes. O painel tem data, lista de hóspedes com "fica" ou "muda", destino (quarto livre ou "Sai do hotel"), titular da parte sem titular (acompanhante + busca ou cadastro rápido) e a prévia das partes com o preço; com diária manual, um campo de valor por parte e o motivo.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: split, preview, handover, contagens do dia, detalhe | Partes com preço ou hóspedes errados | Testes de integração por cenário; prévia antes de gravar |
| Frontend | Sim: detalhe da reserva, grupo, painel "Hoje" | Troca no dia ficar confusa | Ação única "Fazer a troca" |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: 1 coluna nula com FK e índice | Nenhum dado muda | Coluna aditiva |
| Papéis | `receptionist` e `admin` dividem | Recepção gerar Confirmada sem gerente | Só herda o status da original |
| Reserva / disponibilidade | Sim: encurta a original e cria até duas reservas | Overbooking no destino | Travas por quarto em ordem fixa, conferência de conflito e a constraint `reservations_no_overlapping_stays` |
| Preço | Não muda o cálculo central; partes usam a mesma função | Mínimo de noites ignorado indevidamente | Só na divisão, com teste |
| Contrato de API | Aditivo: rotas novas e campos novos no detalhe, na lista e no grupo | Nenhum | Campos opcionais |
| Rollback | Reverter o código | Partes já gravadas ficam como reservas comuns do grupo | Sem efeito em preço ou disponibilidade |

## Observabilidade

Evento `split` na original (estado anterior e novo, ids das partes, autor, correlação) e `created` em cada parte; evento `transitioned` na conclusão automática e na troca do dia. Erros 409/400 com mensagem dizendo qual lado ou quarto falhou.
