# Verificação: add-whatsapp-automatic-replies

Data: 2026-12-15 · Commit: 56c4fe1

## Resultado
APROVADA COM RESSALVAS. Todos os cenários estão implementados e cobertos por teste de integração. As telas não foram abertas no navegador, e a publicação com o cadastro dos 3 textos (tarefa 5) espera o usuário.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Lista de mensagens automáticas, só gerente, com histórico | `automatic-replies.service.ts`, `whatsapp.routes.ts` (`/automatic-replies`), `AutomaticReplies.tsx` | `whatsapp-automatic-replies.test.ts` (403 para a recepção, 201, 409 duplicada, `audit_events`) | ✅ |
| Cenário: saudação automática mantém "aguardando" | `ingestion.service.ts` (`ingestOutbound`: `automatic` só atualiza `last_message_at`) | mesmo teste: aguardando, 1 não lida, sem primeira resposta; etiqueta no histórico | ✅ |
| Saudação reentregue (reenvio da Evolution ou histórico) | `ingestOutbound` lê `automatic` da mensagem já gravada | mesmo teste ingere a saudação duas vezes; sem a correção, o teste falha | ✅ |
| Cenário: resposta humana pelo celular | `ingestOutbound` (sem mudança para texto não cadastrado) | mesmo teste ("Certo" → sai de aguardando, primeira resposta marcada) | ✅ |
| Cenário: espaços diferentes | `NORMALIZE_SQL` = `btrim(regexp_replace(x, '\s+', ' ', 'g'))` | quebra de linha a mais no meio e nas pontas | ✅ |
| Cenário: cadastro de texto novo marca as antigas sem mudar o estado | `addAutomaticReply` (`UPDATE … SET automatic`) | `tagged = 1`, estado igual antes e depois | ✅ |
| Cenário: recepção na configuração | `requireRole("admin")` | 403 em GET e POST | ✅ |
| Automática não bloqueia o envio ("alguém respondeu") nem a reconciliação | `outbound.service.ts`, reconciliação em `ingestion.service.ts` (`AND NOT automatic`) | envio passa da checagem (falha só na entrega, sem Evolution no teste); reconciliação: sem teste dedicado | ⚠️ |
| Automática marcada para a IA e fora do primeiro contato | `message-context.ts` (prefixo), `queue.service.ts` (`isFirstOutbound`) | prefixo no contexto; `isFirstOutbound` verdadeiro | ✅ |
| Cenário: Gerar sugestão em conversa já respondida | `getOrCreateSuggestion(…, { manual })`, `ReplyComposer.tsx`, `WhatsappWorkspace.tsx` | `whatsapp-suggestions.test.ts` (sem `manual` → nada; com `manual` → sugestão; descartada → nova) | ✅ |
| Cenário: IA indisponível | rota `/reanalyze` (503 com o motivo), `aiAvailability` | motivo por `reason`; sem teste de tela | ⚠️ |

## Testes executados
- `cd backend && npm run build` → passou
- `cd backend && npm test` → passou (161)
- `cd backend && npm run test:integration:db` → passou (60/60 arquivos)
- `cd frontend && npm run lint` → passou
- `cd frontend && npm run test:reservation` → passou (216)
- `node scripts/openspec-audit.mjs add-whatsapp-automatic-replies` → 0 falhas, 0 avisos

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| Cadastrar/remover mensagem automática | erros de negócio voltam 404/409 com mensagem; o resto vai para o handler global | o log não tem texto; a auditoria guarda só o começo (80 caracteres) do texto do próprio hotel | `whatsapp_automatic_reply_added` / `_removed` com autor | OK |
| Marcar mensagem na entrada | a falha cai na fila do webhook (`process_error`, tentativas), como antes | sem log novo | `whatsapp_messages.automatic` mostra por que a conversa continua aguardando | OK |
| Gerar sugestão | 503 com o motivo; sugestão recusada loga `whatsapp_suggestion_rejected` | só ids e motivo | sugestão gravada em `whatsapp_reply_suggestions` | OK |

- Erro provocado: `npm run test:integration:db -- whatsapp-automatic-replies` com a correção da reentrega desligada → o teste falha (`# fail 1`), o que mostra que a regressão é detectável.
- Na produção, o detalhe do orçamento foi conferido com uma chamada real à IA, sem gravar: 331 caracteres, no formato pedido, e passou na validação de valores.

## Ressalvas
- A reconciliação que ignora a automática não tem teste próprio.
- O motivo do 503 não tem teste de tela. As telas (configuração, etiqueta e botão) não foram abertas no navegador.
- "Gerar sugestão" não refaz a sugestão quando já houve uma usada para a mesma mensagem do hóspede, para não perder a estatística de uso.
- Tarefa 5 pendente: publicar e cadastrar na produção os 3 textos, lidos das mensagens reais (com os emojis exatos) e cadastrados pelo próprio serviço.
