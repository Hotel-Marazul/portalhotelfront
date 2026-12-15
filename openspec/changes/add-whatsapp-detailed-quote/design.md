## Context

- `backend/src/modules/whatsapp/facts.service.ts` monta os fatos da conversa: disponibilidade por categoria e `prices` (`{ category, total }`), cotando a tabela padrão e os pacotes ativos. A diária especial não tem período desde `update-season-rates-and-guest-address`, então nunca é cotada.
- `suggestions.service.ts` descarta a sugestão quando algum "R$ x,xx" não é um `total` de `prices`.
- `agents/prompts/whatsapp_suggest.md` manda dar só o total e proíbe valor por diária; `agents/whatsapp/suggest.py` corta a resposta em 200 caracteres (change `tighten-whatsapp-reply-suggestions`).
- `calculateReservationPricing` e `additionalGuestCharges` (`backend/src/utils/reservation.ts`) já dão a diária base, o tipo (casal/solteiro) e o valor de cada acompanhante.

## Decisions

### 1. Regra de uso na tarifa especial
Colunas novas em `rate_plans`, só para a diária especial (`billing_mode = 'daily'`):
- `festive_from DATE NULL`, `festive_until DATE NULL` — período das festas (as duas ou nenhuma; `until >= from`);
- `weekend_max_nights INTEGER NULL` (1 a 14) — fim de semana curto.

Elas só orientam a cotação do agente; o cálculo de preço e a reserva não as leem. Vão na API (`festiveFrom`, `festiveUntil`, `weekendMaxNights`), no histórico de alteração (`rate_plan_changed`) e na tela de tarifas, no bloco da diária especial.

### 2. Qual tarifa o agente cota
Função pura `quotedRatePlan(plans, checkIn, checkOut)`:
1. Diária especial ativa com entrada (civil) entre `festive_from` e `festive_until`, inclusive → ela, para a estadia inteira.
2. Senão, diária especial ativa com `weekend_max_nights`, estadia com até esse número de noites e alguma noite de sexta ou sábado → ela.
3. Senão, nenhuma (tabela padrão).
Com mais de uma candidata, vale a de período das festas, depois a de nome em ordem alfabética (determinístico).
Se a escolhida não tem valor para a categoria/regime ou recusa a estadia (mínimo de noites), aquela categoria/regime cai na tabela padrão. Pacotes continuam cotados como hoje.

### 3. Fatos detalhados
Cada item de `prices` mantém `category` e `total` (a fila e o painel de leitura já usam) e ganha:
`categoryName`, `mealPlan`, `ratePlan` (nome ou null), `roomsFree`, `nights`, `base: { occupancy: "casal" | "solteiro", perNight }`, `additionals: [{ label, perNight | perStay, free }]` (ex.: "criança de 11 anos", "adulto adicional", "criança de 2 anos" com `free: true`) e `dailyTotal` (base + adicionais por diária). `stay` ganha `checkInWeekday` e `checkOutWeekday` ("sexta-feira").

### 4. Validação de preço
O conjunto de valores aceitos na sugestão passa a ter, de cada item: `total`, `dailyTotal`, `base.perNight` e cada adicional pago. Fatos antigos (sem detalhe) continuam aceitando só os totais.

### 5. Agente
- Prompt: formato da resposta com preço (quantidade só com 1 ou 2 quartos livres; por opção: base + adicionais com idade = diária total; depois o total das N diárias; até 2 opções; termina perguntando qual prefere). Valores sempre copiados dos fatos.
- `suggest.py`: limite de 450 caracteres quando a resposta tem "R$"; 200 nas outras.
- `hotel_clock_context` passa a mandar `hotelWeekday`.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: `/api/rate-plans` aceita e devolve os 3 campos | Tela antiga mandar corpo sem eles | Campos opcionais, nulos por padrão |
| Backend: WhatsApp | Sim: `facts.service.ts`, validação em `suggestions.service.ts` | Agente cotar a tarifa errada; sugestão boa ser descartada | Função pura testada por cenário; valores aceitos incluem todo o detalhe |
| Frontend | Sim: tela de tarifas | Gerente não entender os campos | Texto curto de ajuda em cada campo |
| Agents (FastAPI) | Sim: prompt, limite 450, dia da semana | Resposta longa demais | Corte no fim de frase já existe; 450 só com preço |
| Banco | Sim: 3 colunas nulas em `rate_plans` com CHECK | Nenhum dado muda | Colunas aditivas |
| Papéis | Só `admin` edita tarifas (como hoje) | — | — |
| Preço | Não muda o cálculo; muda qual tarifa o agente cota | Cotar especial onde o hotel cobra padrão | Regra só vale com campos preenchidos pelo gerente; recepção revisa antes de enviar |
| Contrato de API | Aditivo | — | — |
| Rollback | Reverter o código | Colunas ficam sem uso | Nenhum |

## Observabilidade

Mudança de regra de tarifa grava `rate_plan_changed` com os campos novos. A sugestão grava `basis` e os fatos usados ficam em `whatsapp_conversation_readings.facts`, então dá para ver qual tarifa foi cotada e com quais valores. Sugestão descartada por preço continua sem gravar (comportamento atual).
