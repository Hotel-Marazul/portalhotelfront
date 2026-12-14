# Verificação: add-reception-assistant-agent

Data: 2026-12-14 · Commit: 662a2a8

## Resultado
APROVADA COM RESSALVAS. Todos os cenários estão implementados e as regras do backend têm teste. O comportamento do modelo (recusar preço, usar só a ferramenta certa) foi conferido num ensaio com a IA real, não num teste automático, e o balão não foi aberto no navegador.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Disponibilidade · uma noite | `backend/src/modules/assistant/assistant.tools.ts:39` (saída = dia seguinte; `findAvailableRooms`); cartão por categoria em `frontend/src/components/assistant/AssistantCards.tsx` | `tests/integration/assistant-tools.test.ts` (05/01 → 06/01, categorias, ids no cartão); `assistant-chat.test.ts` (ponta a ponta) | ✅ |
| Disponibilidade · ocupado ou manutenção não aparece | mesma regra da Nova reserva (`availability.service.ts`, `BLOCKING_RESERVATION_STATUSES`) | `assistant-tools.test.ts` (9101 Pendente e 9202 em manutenção fora) | ✅ |
| Disponibilidade · período sem quarto o tempo todo | `assistant.tools.ts:54` (noite a noite, até 15 quartos) | `assistant-tools.test.ts` (4 pessoas, 05–07/01: 9201 livre só em 05/01) | ✅ |
| Disponibilidade · atalho "Nova reserva" | `assistant-context.ts:53`, `nova-reserva-data.ts:382`, `reservas/page.tsx` (nova=1), `ModalNovaReserva.tsx:171` (quarto aplicado depois da disponibilidade, só se estiver livre) | `frontend/tests/assistant-cards.test.mjs` (link e leitura dos parâmetros, valores inválidos ignorados) | ⚠️ aplicação do quarto no modal sem teste automático (componente) |
| Movimento do dia | `assistant.tools.ts:96` (mesmas consultas da tela Hoje) | `assistant-tools.test.ts` (entrada do 9101 em 05/01); ensaio real ("quem chega hoje?", "e amanhã, quem sai?") | ✅ |
| Busca sem CPF, telefone ou e-mail | `assistant.tools.ts:131`, `:90` (sem id e dinheiro para a IA; observação sanitizada) | `assistant-tools.test.ts` (sem "99999", sem valores; saldo só no cartão) | ✅ |
| Somente leitura e sem preço · pedido de preço | prompt `agents/prompts/reception_assistant.md` regra 4; trava `assistant.service.ts:67` | `assistant.test.ts` e `assistant-chat.test.ts` (`money_in_answer`); ensaio real ("quanto custa…" → recusa) | ⚠️ recusa do modelo só no ensaio; a trava do backend é testada |
| Autorização · vencido, encerrado, escopo, sem chave | `assistant.tools.routes.ts:21`, `assistant.tool-token.ts`, `assistant.turns.ts` | `assistant-tools.test.ts` (sem chave, chave errada, sessão, escopo, vencido, outro usuário, pergunta encerrada, limite de 6); `security-matrix.test.ts` | ✅ |
| Autorização · token das ferramentas como sessão | `backend/src/utils/jwt.ts:44` | `assistant-tools.test.ts` (`/api/User/me` → 401); `security-matrix.test.ts` ("token das ferramentas") | ✅ |
| Falha da IA | `assistant.service.ts` (`AssistantFailure`), `agents/app/assistant_router.py`; balão devolve a pergunta ao campo (`AssistantWidget.tsx:65`) | `assistant-chat.test.ts` (502 com a mensagem); `agents/tests/test_assistant.py` (falha do modelo → 502 sem detalhe) | ✅ |
| Token fora do modelo | `agents/reception/agent.py` (`dependencies`, `add_dependencies_to_context=False`) | `test_assistant.py` (token e chave ausentes de tudo o que vai à OpenAI) | ✅ |

## Testes executados
- `node scripts/openspec-audit.mjs add-reception-assistant-agent` → 0 falhas, 0 avisos.
- `cd backend && npm run build && npm test` → passou (151 testes).
- `cd backend && npm run test:integration:db` → passou (57/57 arquivos).
- `cd frontend && npm run lint && npx tsc --noEmit -p . && npm run test:reservation` → passou (199 testes).
- `cd agents && AGENTS_API_KEY=… python -m pytest -q` (venv com `agno==3.3.4`) → passou (30 testes).
- Ensaio local com a IA real (gpt-5.6-luna/medium, banco de desenvolvimento): disponibilidade de 05/01 (32 quartos, 4 categorias, 4,7 s), 4 pessoas de 03 a 06/01, 30/12 a 02/01 (virada do ano certa), movimento de hoje e amanhã, busca "Silva" (só o cartão da reserva depois do ajuste do prompt em 7661ebd), pedido de preço recusado, pedido de token/CPF recusado.

## Ressalvas
- O balão e o modal pré-preenchido não foram abertos no navegador.
- Recusar preço e escolher a ferramenta certa dependem do modelo; a trava de "R$" no backend segura o pior caso.
- Em produção o assistente depende do `OPENAI_API_KEY` que já está no `.env.production` da VPS (o mesmo do WhatsApp). Se não estiver, o balão aparece e responde com erro. Desligar exige commit trocando `ASSISTANT_ENABLED` no `docker-compose.prod.yaml`, pipeline e deploy manual.
- Tarefa 6 (publicar) em aberto.
- Depois da verificação, cbb912d tirou o saldo a pagar das reservas canceladas na busca (com teste).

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
