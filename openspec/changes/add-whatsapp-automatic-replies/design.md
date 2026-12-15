## Context

- `ingestion.service.ts` (`ingestOutbound`): mensagem com `fromMe` que não veio do portal entra com `origin = 'phone'` e zera `awaiting_since`/`unread_count`, além de marcar `whatsapp_episodes.first_response_at`.
- `ingestion.service.ts` (reconciliação) volta a conversa para "aguardando" se há mensagem do hóspede depois da última enviada; `outbound.service.ts` recusa o envio (409 "Alguém respondeu…") se houve envio depois da última mensagem vista.
- `suggestions.service.ts` (`getOrCreateSuggestion`) só gera para conversa com `awaiting_since`; `requestConversationReanalysis` já relê qualquer conversa.
- Eventos da Evolution não trazem marca de mensagem automática (conferido na produção em 15/12: chaves de `data` e `contextInfo` iguais às das mensagens humanas).

## Decisions

### 1. Lista de textos
Tabela `whatsapp_automatic_replies (id, text, normalized_text UNIQUE, created_by_user_id, created_at)`. A normalização é feita sempre no Postgres, `regexp_replace(btrim(text), '\s+', ' ', 'g')`, para cadastro e comparação usarem a mesma regra. Rotas `GET/POST/DELETE /api/whatsapp/automatic-replies` só para `admin`, com `recordAudit` (`whatsapp_automatic_reply_added`/`_removed`, sem o texto no log). Até 20 textos de até 1.000 caracteres.

### 2. Marca na mensagem
Coluna `whatsapp_messages.automatic BOOLEAN NOT NULL DEFAULT FALSE`. Na entrada, mensagem `phone` cujo texto normalizado está na lista é gravada com `automatic = true` e só atualiza `last_message_at`. Ao cadastrar um texto, um `UPDATE` marca as mensagens `phone` iguais (sem mexer em conversa). Remover um texto não desmarca o passado.

### 3. Quem considera a marca
Reconciliação e o 409 do envio ignoram mensagens automáticas. O DTO da mensagem ganha `automatic`; a conversa mostra "Automática". A leitura para a IA prefixa o texto com "[Mensagem automática do WhatsApp] ".

### 4. Gerar sugestão
`POST /conversations/:id/suggestion` aceita `{ manual: true }`: dispensa a exigência de "aguardando" (continua exigindo leitura pronta e mensagem do hóspede). O botão pede a reanálise e passa a buscar a sugestão com `manual: true` até ela chegar; o limite diário e a IA desligada continuam valendo.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: entrada de mensagens | Sim | Texto humano igual a um cadastrado ser tratado como automático | Só comparação exata (após espaços); gerente controla a lista |
| Backend: rotas | Sim: `/automatic-replies` (novas), `/suggestion` aceita `manual` | — | Aditivo |
| Frontend | Sim: configuração (seção nova) e conversa (etiqueta, botão) | Tela de configuração passar de 1440×900 | Lista em uma linha por texto |
| Agents | Não (só o texto da mensagem muda) | — | — |
| Banco | Sim: tabela nova e coluna com padrão falso | Nenhum dado existente muda além da etiqueta | Aditivo |
| Papéis | `admin` cadastra; recepção vê a etiqueta e usa o botão | — | — |
| Preço | Não | — | — |
| Produção | Cadastrar os 3 textos depois do deploy | — | Remover pela tela |
| Rollback | Reverter o código | Coluna e tabela ficam sem uso | Nenhum |

## Observabilidade

Cadastro e remoção vão para o histórico de acessos/alterações. Mensagem reconhecida como automática fica marcada no banco (`automatic`), então "por que essa conversa continua aguardando?" se responde com uma consulta. Sugestão recusada já loga `whatsapp_suggestion_rejected`.
