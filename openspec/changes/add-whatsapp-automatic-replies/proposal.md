# Mensagens automáticas do WhatsApp e botão Gerar sugestão

## Why

O número do hotel é WhatsApp Business e manda sozinho uma saudação (~2 s depois da mensagem do hóspede). O portal trata toda mensagem enviada pelo celular como resposta da recepção: a conversa sai de "aguardando", a notificação some e a IA não gera sugestão. Na produção, 1.316 envios de 6/12 a 15/12 foram três textos de saudação sempre iguais; reconhecer pelo tempo não serve, porque 399 respostas humanas ("Certo", "Isso") também saíram em até 10 s. E a recepção não tem como pedir uma sugestão para conversa que já consta como respondida. Pedido de 15/12/2026.

## What Changes

- **Mensagens automáticas** (configuração do WhatsApp, só gerente): lista de textos que o WhatsApp Business envia sozinho. Mensagem enviada pelo celular com texto igual a um deles (ignorando espaços e quebras de linha) é **automática**:
  - não tira a conversa de "aguardando", não zera os não lidos e não conta como primeira resposta;
  - não conta como "alguém respondeu enquanto você escrevia";
  - aparece na conversa com a etiqueta "Automática";
  - vai para a IA marcada como automática.
- Ao cadastrar um texto, mensagens antigas iguais ganham a etiqueta; nenhuma conversa antiga muda de estado.
- **Gerar sugestão**: botão no campo de resposta, quando não há sugestão na tela, em qualquer conversa com mensagem do hóspede, inclusive já respondida. Conta no limite diário da IA.

## Capabilities

### New Capabilities

- `whatsapp-automatic-replies`: mensagens automáticas do WhatsApp Business e sugestão pedida pela recepção.

## Impact

Banco (tabela `whatsapp_automatic_replies`, coluna `whatsapp_messages.automatic`), entrada de mensagens, envio, leitura para a IA, rota de sugestão, tela de configuração e conversa do WhatsApp.

## Non-goals

- Reconhecer automática pelo tempo de envio.
- Reabrir conversas antigas.
- Mudar as respostas rápidas do portal.
