# Verificação: improve-reservation-summary-detail

Data: 2026-12-15 · Commit: 5e4d7b7 (+ log do fallback neste commit)

## Resultado
APROVADA COM RESSALVAS: requisitos implementados e testados por funções puras e integração; a tela não foi aberta no navegador.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Estadia do grupo explicada no Resumo | `frontend/src/components/reserva/ReservaGrupo.tsx`, `resumo-data.ts:146` (stayTree), `reservations.routes.ts:849` (campos do item), `:871` (paidTotal) | `tests/resumo-data.test.mjs`, `tests/integration/stay-split.test.ts` | ✅ |
| Cenário: Estadia dividida (123 → 123 e 131 em 27/12) | `resumo-data.ts:124` (splitSentence) | `resumo-data.test.mjs` "as partes da divisão…" com o caso real; integração confere pessoas, diárias e origem de cada parte | ✅ |
| Cenário: Reserva com consumos | `ReservaGrupo.tsx:19` | integração confere `consumptionsTotal` = 0; sem teste com consumo lançado | ⚠️ |
| Preço da reserva por diária | `resumo-data.ts:56` (priceRows), `ReservaResumo.tsx` (PriceRowView) | `resumo-data.test.mjs` (adicionais, por diária, datas com dia da semana, intervalo, pacote, desconto) | ✅ |
| Cenário: Adicionais por hóspede | `reservations.routes.ts:513` (storedAdditionalGuests) | integração: original com [38, 120] e [39, 120] | ✅ |
| Cenário: Regra alterada depois | `reservations.routes.ts:513` (soma tem de bater) | integração: regra 120 → 150 devolve lista vazia | ✅ |
| Cenário: Hóspede sem regra | `reservations.routes.ts:513` (catch com log) | integração: regra removida → 200 e lista vazia, log `reservation_guest_charges_unavailable` | ✅ |

## Testes executados
- `cd backend && npm run build && npm test` → passou (161)
- `cd backend && npm run test:integration:db` → 60/60 arquivos passaram
- `cd frontend && npx tsc --noEmit && npm run lint && npm run test:reservation` → passou (222)
- `openspec validate improve-reservation-summary-detail --strict` → válida

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| GET /reservations/:id (adicionais por hóspede) | conta impossível (sem regra, idade fora) → `reservation_guest_charges_unavailable` com reservationId; conta que não bate é esperada (regra alterada) e não loga | sem a mensagem do erro (leva nome do hóspede); CPF continua mascarado | só leitura, nada a auditar | OK |
| Itens do grupo (campos novos) | não montam adicionais por hóspede (só a reserva aberta), então não logam | nenhum campo sensível novo | só leitura | OK |

- Erro provocado: `npm run test:integration:db -- stay-split` (acompanhante pago sem regra) → `{"event":"reservation_guest_charges_unavailable","reservationId":"779bacd9-…"}`

## Ressalvas
- Tela não aberta no navegador; layout conferido só por tipos, lint e funções puras.
- Consumos na linha do grupo sem teste com consumo lançado.
- Os adicionais por hóspede só vêm no detalhe da reserva aberta e nas respostas de alteração; listas, grupo e ferramentas do assistente não os montam nem logam.
