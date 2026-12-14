# Verificação — add-reception-assistant-agent

## Observabilidade
Resultado: OK COM RESSALVAS

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `POST /api/assistant/messages` (`backend/src/modules/assistant/assistant.routes.ts:13`) | `assistant_turn` com `requestId`, `status`, `reason` (`agents_unreachable`, `agents_http_<n>`, `invalid_agent_reply`, `money_in_answer`, `rejected`, `unexpected`) e duração; sucesso com ferramentas e nº de cartões (`:25`, `:29`) | Sem pergunta, resposta, nomes ou token (teste) | Só leitura: nada a auditar | OK |
| Consultas internas `/internal/assistant-tools/*` (`assistant.tools.routes.ts:63-66`) | `assistant_tool` com ferramenta, status e duração (`:51`, `:54`); 500 cai no `unhandled_error`; recusa de acesso aparece no morgan (caminho + 401/429) | Argumentos (nomes buscados) não vão para o log | Só leitura | OK |
| Agente `POST /assistant/chat` (`agents/app/assistant_router.py:21`) | `assistant_agent_failed` com tipo do erro, timeout e status do provedor (`:29`); `assistant_agent_answered` com ferramentas (`:33`) | Logger `agno` em WARNING, `telemetry=False`, `AGNO_TELEMETRY=false`; sem pergunta nem argumentos | — | OK |
| Ferramentas do agente → backend (`agents/reception/tools.py:31`, `:35`) | `assistant_tool_failed` com ferramenta, status/tipo e duração; o erro volta ao modelo como mensagem | Token só no cabeçalho, nunca logado | — | OK |
| OpenAI (externo) | Falha → 502 no agents (`assistant_agent_failed`) e `agents_http_502` no backend | Corpo do provedor não sai | — | OK |

- Erro provocado: `cd backend && npm run test:integration:db assistant-chat` → agents falso com erro, resposta com "R$" e agents inacessível geram, em ordem, `{"event":"assistant_turn",...,"outcome":"failed","status":502,"reason":"agents_http_500"}`, `reason":"money_in_answer"` e `reason":"agents_unreachable"`; o teste confere que a pergunta não aparece no log.
- Ensaio local com a IA real (gpt-5.6-luna/medium), 2026-12-14: `grep -ci "silva\|eyJ"` nos logs do agents e do backend = 0; linhas `assistant_turn` só com ferramentas, cartões e duração.
- Ressalvas: o `requestId` do backend não vai para o agents, então a ligação entre `assistant_turn` e `assistant_agent_failed` é pelo horário (volume baixo, um hotel). Perguntas não ficam gravadas em lugar nenhum (decisão: histórico só em memória), então não há como rever depois o que foi perguntado.
