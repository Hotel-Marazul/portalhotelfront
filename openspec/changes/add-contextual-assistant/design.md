# Design

## Decisões aprovadas

1. Uma instância no AppShell. Provider de contexto independente da página, com histórico apenas em memória. Rotas públicas e sessões não autenticadas não mostram o assistente.
2. Página registra contexto (screen, reservationId, filtros). Backend valida tudo e busca fatos atuais. Não recebe HTML, screenshot, dados de formulário, cookies ou preços do navegador.
3. POST /api/assistant/messages usa sessão existente; GET /api/assistant/status informa disponibilidade. Flag ASSISTANT_ENABLED desativada por padrão.
4. Backend chama /assistant/plan, executa no máximo uma consulta permitida e chama /assistant/answer. Agents não chama backend nem banco. Planejador só pode escolher detalhe, lista, política ou ajuda, sem SQL/URL/ID arbitrário.
5. Leituras compartilham as funções operacionais de reservas. Sem alterações de reserva. Dados financeiros e identificadores pessoais não são enviados ao modelo neste marco; respostas apontam para o registro para conferir detalhes.
6. Sessões opacas vinculadas ao usuário, TTL de 30 minutos, limite global e por usuário. Histórico enviado ao modelo limitado e somente do mesmo contexto. Mudança de contexto descarta histórico semântico anterior, mas a interface conserva os turnos rotulados.
7. Limites por usuário e execução, duas chamadas ao modelo, resposta limitada e cancelamento antes de consultas subsequentes. Sem repetição automática. Cancelar não garante estorno ou interrupção da cobrança do provedor.
8. O MVP usa limites e sessões em memória no único processo backend atual. Não habilitar múltiplas réplicas antes de fornecer armazenamento compartilhado de sessão e quotas. Reinício encerra sessões e zera contadores; não é orçamento financeiro durável.
9. Fontes e links são construídos pelo backend. Saída do modelo é texto simples e só pode citar chaves fornecidas. Dados textuais de hóspedes são dados não confiáveis.
10. No detalhe modal, um ponto de montagem dentro do Sheet mantém o chat na árvore de foco do modal, sem enfraquecer o comportamento dos outros diálogos.

## Contrato

Pedido: message (1–2000), requestId UUID, conversationId UUID opcional, context estrito com screen, revision, reservationId opcional e filtros de reservas permitidos. Usuário/papel vêm exclusivamente da sessão.

Resposta: conversationId, requestId, contextRevision, answer, sources (title/href/observedAt), consultedFilters e truncated. Valores desconhecidos e períodos ambíguos geram esclarecimento, nunca uma consulta sem limites.

## Impacto

| Área | Risco | Como desfazer |
|---|---|---|
| Backend | gateway novo; isolamento e quotas | desativar ASSISTANT_ENABLED |
| Frontend | overlay e contexto desatualizado | flag oculta launcher; integração aditiva |
| Agents | contratos e prompts novos | gateway desativado; WhatsApp preservado |
| Banco | nenhuma migration; somente leituras operacionais | não aplicável |
| Papéis | admin e receptionist autenticados; sem ampliar finanças | mesmas permissões de leitura |
| Preço/reserva | nenhuma regra de escrita ou cálculo alterada | leituras extraídas preservam contratos existentes |
| API existente | extração de funções de leitura sem mudar payload público | testes de regressão |
| Produção | flag nova, sem alteração de credenciais/Compose operacional | flag off; sem deploy nesta sessão |

## Validação

Testes de schemas, escopo de contexto, isolamento de usuários, limites, expiração, cancelamento e saída malformada. Contratos Python com cliente simulado. Browser desktop/celular e mudança de reserva durante resposta. Nenhuma mensagem real ou mutação operacional nos testes.

## Continuação — balão e resposta rápida

O launcher e painel são montados uma vez no AssistantProvider do AppShell. Histórico e sessão ficam em memória, sem localStorage. Cada turno guarda o rótulo do contexto capturado no envio. Cancelamento aborta a requisição; respostas atrasadas não sobrescrevem o contexto. Uma pilha de registros restaura os filtros da Agenda ao fechar o detalhe da reserva. Cada Sheet registra um AssistantDock; uma pilha de docks preserva o foco em diálogos aninhados e restaura o ponto anterior ao fechar.

O plano aceita `quick_reply_draft`, apenas para admin. A IA devolve `quickReplyDraft` opcional e validado pelo contrato de modelos existente. Não recebe acesso de escrita. A prévia mostra atalho, título e corpo editáveis; o usuário escolhe Salvar resposta rápida. Esse botão chama POST /api/whatsapp/quick-replies, cuja autorização admin, unicidade e validação continuam sendo a autoridade. Nenhuma mensagem é enviada ao hóspede. As demais operações continuam sendo leituras.

Ativação local usa ASSISTANT_ENABLED=true no backend/.env ignorado pelo Git. Desativar essa flag oculta o launcher e recusa chamadas ao modelo. Não houve mudança de credenciais ou ativação de produção.


## Correção de modelo e contexto WhatsApp — 2026-10-31

O assistente reutiliza o mesmo OpenAIModelClient padrão do WhatsApp, pareando WHATSAPP_AI_MODEL com WHATSAPP_AI_REASONING_EFFORT. O usuário confirmou gpt-5.6-luna com medium. A versão anterior combinava OPENAI_MODEL=gpt-4o-mini com o reasoning do WhatsApp, causando HTTP 400 unsupported_parameter (reasoning.effort) no provedor e 502 para a interface. Erros dos agents agora registram somente classe e status, sem corpo, perguntas ou respostas.

O contexto do frontend inclui whatsappConversationId somente na tela WhatsApp. O backend valida o UUID e a tela, consulta a leitura corrente pela chave da conversa e envia somente campos estruturados, com supressão de dados financeiros e identificação em textos livres. O planejador recebe somente hasConversation, sem o ID. whatsapp_conversation é uma operação de leitura separada; a fonte é construída pelo backend e validada por allowlist no navegador. Mudança de conversa altera a revisão e o escopo da sessão. Não foi criado acesso do modelo ao banco nem às mensagens brutas.
