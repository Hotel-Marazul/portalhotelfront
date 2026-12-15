# Verificação: add-whatsapp-detailed-quote

Data: 2026-12-15 · Commit: ecd9b62

## Resultado
APROVADA COM RESSALVAS. Os requisitos estão implementados e testados até os fatos e a validação. O texto escrito pelo modelo só foi conferido pelo prompt, sem chamada real. Falta a tarefa 6: cadastrar em produção.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Orçamento detalhado: diária base, adicionais, diária total e total nos fatos | `backend/src/modules/whatsapp/quote.ts` (`quoteBreakdown`), `facts.service.ts` (`prices`) | `quote.test.ts` (casal + criança de 11 anos, terceiro adulto e bebê), `seasonal-tariffs.test.ts` (604/1208, `roomsFree` 1) | ✅ |
| Cenário: casal com criança e um quarto livre | fatos acima + `agents/prompts/whatsapp_suggest.md` (seção Orçamento) | fatos: `seasonal-tariffs.test.ts`; texto do modelo: sem teste | ⚠️ |
| Cenário: valor fora dos fatos é descartado | `suggestions.service.ts` (`validateSuggestionParts` com `quotableAmounts`) | `quote.test.ts` (R$ 490,00 recusado), `suggestions.test.ts`, `whatsapp-suggestions.test.ts` (R$ 999,99 → null + log) | ✅ |
| Cenário: resposta sem preço continua com até 200 | `agents/whatsapp/suggest.py` (`QUOTE_MAX_CHARS` só com "R$") | `test_text_without_price_still_limited_to_200`, `test_quote_with_price_keeps_up_to_450_chars` | ✅ |
| Cadastro do período das festas e do fim de semana na tarifa especial | `rate-plans-schema.ts` (colunas + CHECK), `rate-plans.routes.ts`, `RatePlans.tsx` | `rate-plan-quote-rules.test.ts` (API, validação, histórico) | ✅ |
| Cenário: fim de semana antes do Natal (18–20/12) | `quote.ts` (`quotedRatePlan`) | `quote.test.ts` linha 22; `seasonal-tariffs.test.ts` (sexta a domingo) | ✅ |
| Cenário: estadia longa fora das festas | `quotedRatePlan` | `quote.test.ts` linha 27; `seasonal-tariffs.test.ts` (fevereiro, 5 diárias → padrão) | ✅ |
| Cenário: entrada nas festas, estadia inteira | `quotedRatePlan` | `quote.test.ts` linhas 24–25; `seasonal-tariffs.test.ts` (28/12, 6 diárias) | ✅ |
| Cenário: meio de semana curto | `quotedRatePlan` | `quote.test.ts` linha 28 (terça a quinta → padrão) | ✅ |
| Sem valor especial para categoria/regime → tabela padrão | `facts.service.ts` (fallback no `catch`) | `seasonal-tariffs.test.ts` (meia pensão e outra categoria → `ratePlan` null) | ✅ |
| Dia da semana para o agente | `quote.ts` (`weekdayName`), `stay.checkInWeekday`, `agents/whatsapp/clock.py` (`hotelWeekday`) | `quote.test.ts`, `test_whatsapp_clock.py` | ✅ |

## Testes executados
- `cd backend && npm run build` → passou
- `cd backend && npm test` → passou (161 testes)
- `cd backend && npm run test:integration:db` → passou (59/59 arquivos no banco `portal_hotel_test`)
- `cd frontend && npm run lint` → passou
- `cd frontend && npm run test:reservation` → passou (216 testes)
- `cd agents && AGENTS_API_KEY=… uv run --no-project --with-requirements requirements.txt --with pytest python -m pytest -q` → passou (32 testes)
- `node scripts/openspec-audit.mjs add-whatsapp-detailed-quote` → 0 falhas, 0 avisos

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| Salvar tarifa com regras de cotação (`POST/PUT /api/rate-plans`) | erro de validação volta 400 com mensagem; demais caem no handler global | sem dado pessoal | `rate_plan_changed` com os campos novos no histórico | OK |
| Montar fatos da cotação (`buildConversationFacts`) | queda para a tabela padrão é esperada e não é logada (ver ressalva) | sem texto de conversa | não muda reserva | OK |
| Validar a sugestão (`getOrCreateSuggestion`) | `whatsapp_suggestion_rejected` com `conversationId` e `reason` (antes sumia como 204 sem log) | só ids e código; `log-safety.test.ts` passou | não muda reserva | OK |
| Limite de 450 no agents (`normalize_suggestion_output`) | corte determinístico, sem erro | sem log novo | — | OK |

- Erro provocado: `npm run test:integration:db -- whatsapp-suggestions` com o agente devolvendo "R$ 999,99" → `{"event":"whatsapp_suggestion_rejected","conversationId":"…","reason":"invalid_price"}` (conferido no teste).
- Ressalvas: o log da queda da tarifa especial para a padrão foi testado e retirado, porque aparece a cada categoria sem valor de meia pensão, que é o caso normal. A causa sai da tela de tarifas, já que a escolha é determinística.

## Ressalvas
- O texto final da sugestão depende do modelo. O prompt manda copiar os valores, e a validação recusa qualquer R$ que não seja calculado, mas não houve chamada real ao modelo.
- A tela de tarifas não foi aberta no navegador. Lint, tipos e testes do frontend passaram.
- Tarefa 6 pendente: cadastrar em produção o período das festas e o fim de semana de até 3 diárias na tarifa "Natal e Ano Novo 2026/2027", e publicar. Depende do usuário (datas do período e autorização para publicar).
