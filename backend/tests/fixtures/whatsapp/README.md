# Fixtures da Evolution

Sondagem da instância de teste `Marazul` com a imagem `evoapicloud/evolution-api:v2.3.7`.
Os JSON desta pasta são cópias anonimizadas: números, nomes, textos, ids, URLs e
valores de mídia foram substituídos por valores fictícios. O payload bruto ficou
somente em `/tmp/whatsapp-evolution-capture` e não entra no Git.

## Webhook

- Endpoint temporário usado: túnel Quick Tunnel do `cloudflared`.
- Segredo: header customizado `x-webhook-secret`; o valor não é registrado neste
  arquivo. A Evolution aceitou o header na configuração da instância.
- Eventos configurados na Evolution: `MESSAGES_UPSERT`, `MESSAGES_UPDATE` e
  `CONNECTION_UPDATE`.
- Nomes recebidos no payload: `messages.upsert`, `messages.update` e
  `connection.update`.
- `webhook_by_events`: `false`.
- `webhook_base64`: `false`.

## Campos observados

| Dado | Caminho observado |
|---|---|
| evento | `event` |
| instância | `instance` |
| id da mensagem | `data.key.id` |
| remetente do hotel | `data.fromMe` e `data.key.fromMe` |
| nome enviado pelo WhatsApp | `data.pushName` |
| instante | `data.messageTimestamp` (Unix, segundos) |
| JID do contato | `data.key.remoteJid` |
| texto simples | `data.message.conversation` |
| legenda de imagem | `data.message.imageMessage.caption` |
| áudio | `data.message.audioMessage` (sem download/base64) |
| reação | `data.message.reactionMessage.text` e `data.message.reactionMessage.key.id` |
| status | `data.status` |
| estado da conexão | `data.state` |

No texto recebido houve também `data.message.messageContextInfo`. Mensagens de
mídia não trouxeram conteúdo base64 com a configuração usada.

## Valores observados

- `messages.upsert`: `SERVER_ACK` e `DELIVERY_ACK` em `data.status`.
- `messages.update`: `DELIVERY_ACK` e `READ` em `data.status`.
- `connection.update`: `connecting`, `close` e `open` em `data.state`.
- Foram capturados textos de entrada e saída, imagem com legenda, áudio e reação.

## Fixtures

- `messages-upsert-inbound-text.json`
- `messages-upsert-outbound-text.json`
- `messages-upsert-image-caption.json`
- `messages-upsert-audio.json`
- `messages-upsert-inbound-reaction.json`
- `messages-upsert-outbound-reaction.json`
- `messages-update-delivery.json`
- `messages-update-read.json`
- `connection-update-connecting.json`
- `connection-update-close.json`
- `connection-update-open.json`

## Envio de texto pela API

Contrato da versão `v2.3.7`, confirmado por envios reais feitos pela recepção no
portal (`evolution-client.ts`), com valores fictícios:

```http
POST /message/sendText/Marazul
apikey: <EVOLUTION_API_KEY>
Content-Type: application/json
```

```json
{
  "number": "5511000000000",
  "options": { "delay": 1200, "presence": "composing" },
  "text": "mensagem fictícia"
}
```

`number` aceita só os dígitos do telefone ou o JID completo (contatos `@lid`).
A resposta traz o id da mensagem em `key.id`, que o portal grava como
`provider_message_id` e usa para casar as atualizações de status seguintes.
Três envios pelo portal (dois manuais, um com sugestão editada) foram aceitos e
gravados com esse id.

## Latência

Foram usados 10 `messages.upsert` de entrada com `messageTimestamp` e o instante
de recebimento gravado pelo capturador:

- mediana: **0,722 s**;
- máximo: **1,038 s**;
- mínimo: **0,193 s**.

## Grupos

O hotel atende só conversas individuais; grupos estão fora do escopo e não
haverá captura real. O parser ignora qualquer JID `@g.us` (motivo `group`),
coberto por `evolution-parser.test.ts` com um JID fictício.
