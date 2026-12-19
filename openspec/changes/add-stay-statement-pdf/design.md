## Context

A motivação está em `proposal.md`. Este é o estado do código que define a abordagem:

- A conta da reserva já existe. `getReservationDetailsByIds` (`modules/reservations/reservations.routes.ts`) devolve `totalPrice`, `consumptionsTotal`, `totalPaid` e `balanceDue`. Os consumos ficam em `reservation_consumptions`, com nome e preço congelados e `cancelled_at`.
- O check-out é `POST /reservations/:id/transitions` com `targetStatus: "Concluída"`. A rota trava a reserva com `FOR UPDATE`, aceita `idempotencyKey` e grava `status_transition` em `reservation_events`. A divisão de estadia (`/split/handover`) também grava `Concluída`, só que direto.
- Todas as rotas de `/api` passam por `authMiddleware`. O webhook do WhatsApp é montado antes dele. O `express.json` global aceita até 100 kb. O morgan registra o caminho da requisição.
- O WhatsApp sai por `EvolutionClient.sendText` (Evolution 2.3.8). O envio pelo portal (`outbound.service.sendMessage`) zera `awaiting_since`, `unread_count` e `first_response_at`, e trata toda origem `portal_*` como reenviável por texto.
  - A ingestão casa o eco do envio (`fromMe`) pelo id do provedor ou, na falta dele, por uma mensagem pendente com o mesmo corpo nos últimos 2 minutos.
  - `automatic = true` faz a mensagem entrar na conversa sem tirá-la de "aguardando".
- O frontend decide em `RootShell` o que roda sem o `AppShell`. O interceptor do axios manda para `/login` em qualquer 401.
- O Caddy entrega tudo de `app.{$DOMAIN}` ao frontend, menos `/api` e `/health`. No domínio raiz, só redireciona caminhos do portal listados.

## Goals / Non-Goals

**Goals:**

- Um único cálculo de conta: o PDF, a página do hóspede e a tela mostram o mesmo `balanceDue`.
- O hóspede só consegue assinar exatamente o que está no PDF.
- O check-out nunca trava por causa do WhatsApp.

**Non-Goals:**

- Guardar o PDF gerado. Ele é refeito a cada pedido; o que fica guardado é a assinatura e o hash do que foi conferido.
- Fila de reenvio automático do WhatsApp.

## Decisions

### 1. Dados e PDF

`statement.service.ts` monta um `StatementData`:
- hotel;
- titular com CPF;
- nomes dos acompanhantes;
- quarto e categoria;
- datas e noites;
- diárias, consumos ativos e pagamentos;
- totais vindos de `getReservationDetailsByIds`;
- o estado do termo.

O `StatementData` alimenta o PDF, a página pública e o hash.

- O PDF é desenhado com `pdfkit` (versão fixa) e Helvetica, a partir do protótipo aprovado pelo usuário: A4, uma página, logo, tabelas, quadro de totais e termo justificado.
  - Helvetica só cobre WinAnsi. Um saneador troca o caractere que falta pela letra base (NFD) ou por `?`, e o sinal de menos vira hífen.
- O logo fica em `backend/assets/logo-marazul.png`, recortado e reduzido. O caminho é resolvido por `import.meta.url`, que funciona em `src/` e em `dist/`. O `Dockerfile` copia `assets/`.
- Estado do termo no PDF:
  - assinado: imagem da assinatura, nome, CPF, data e "Assinado pelo celular do hóspede";
  - não assinado: "Não assinado: <motivo>";
  - sem nada: linha em branco para assinar no papel.

  Sem consumo, o PDF não tem o termo.

Alternativa descartada: HTML com Chromium. Aumenta a imagem em cerca de 300 MB, e o protótipo em pdfkit já foi aprovado.

### 2. Assinatura: tabela `stay_statement_signatures`

Colunas:
- `id`, `reservation_id`;
- `token_hash` (sha256 do token; o token em si não é guardado), único;
- `status` (`pending`, `signed`, `declined`, `revoked`), `expires_at`;
- `consumptions_fingerprint` (sha256 dos ids e valores dos consumos ativos, ordenados), `consumptions_total`;
- `signature_png BYTEA`, `content_hash`, `signed_at`, `signer_ip`, `signer_user_agent`;
- `decline_reason`, `requested_by`, `created_at`, `revoked_at`.

Regras:
- **Pedir assinatura** (`POST /api/reservations/:id/statement/signature-requests`): exige reserva `EmAndamento` com consumo ativo.
  - Revoga o pedido `pending` anterior e cria um token de 32 bytes em base64url, que vence em 24 h.
  - Devolve `{ url, expiresAt, whatsapp }`. O `url` é `APP_PUBLIC_URL/assinar/<token>`. O token só aparece nessa resposta; para mostrar o QR de novo, a recepção pede um link novo.
- **Ver e assinar** (rotas públicas `POST /api/public/statement-signature/view` e `/sign`, com o token no corpo): o token vai no corpo, nunca no caminho, para não aparecer nos logs do morgan.
  - Numa transação, o pedido é travado com `FOR UPDATE` e a resposta é 410 (`link_invalid`, a mesma mensagem para todos os casos) quando:
    - o pedido não é `pending`;
    - já venceu;
    - a reserva não está `EmAndamento`;
    - a impressão dos consumos mudou.
  - Token desconhecido: 404 com a mesma mensagem.
  - A assinatura chega como PNG em base64. O backend confere a assinatura de bytes do PNG e o tamanho, até 60 KB decodificados. O canvas é exportado em 600×200 com fundo branco, então cabe no limite de 100 kb do JSON.
  - O `content_hash` é o sha256 do `StatementData` canônico, calculado no momento da assinatura.
- **Assinatura válida** é a `signed` cuja impressão é igual à dos consumos de agora. Lançar ou cancelar consumo depois invalida a assinatura sem mexer em `launches.service`. Pagamentos não entram na impressão, porque o hóspede paga depois de assinar.
- **Recepção acompanhando:** `GET /api/reservations/:id/statement/signature` devolve o estado atual (`none`, `pending`, `signed`, `declined`, `stale`). A tela consulta a cada 3 s enquanto o diálogo está aberto.

Alternativa descartada: guardar o token para mostrar o QR de novo. Ter só o hash protege se o banco vazar, e pedir um link novo custa um clique.

### 3. Check-out com consumo

Em `/transitions`, quando o destino é `Concluída` e há consumo ativo, a rota exige uma das duas condições, ainda com a reserva travada:
- uma assinatura válida;
- `consumptionsSignatureWaiver: { reason }` no corpo (de 3 a 300 caracteres). Ele grava uma linha `declined` com a impressão de agora e o evento `consumptions_signature_declined`.

Sem nenhuma das duas, a resposta é 409 `CONSUMPTIONS_SIGNATURE_REQUIRED`. As chamadas existentes (Hoje, Reservas e Dashboard) tratam esse código abrindo o diálogo do termo, que oferece "Pedir assinatura" e "Hóspede não assinou".

- Quando o check-out conclui, os pedidos `pending` daquela reserva viram `revoked`.
- O `/split/handover` não passa por essa regra: a estadia continua em outro quarto.
- O replay idempotente devolve o que já foi feito e não reenvia nada.

### 4. Mensagens do sistema no WhatsApp

`system-sender.ts` envia texto (o link) e documento (o PDF) ao telefone do cliente, sem passar por `sendMessage`:
1. Acha ou cria o contato: primeiro por `client_id`, depois por `phone_e164`, e por último um novo com `remote_jid = <dígitos>@s.whatsapp.net`. Depois acha ou cria a conversa e o episódio (com `ensureConversation`/`ensureEpisode` exportados da ingestão).
2. Insere a mensagem `sending` com `origin = 'system'` (valor novo na CHECK) e `automatic = true`. O `body` é exatamente o texto ou a legenda que a Evolution vai ecoar.
3. Chama a Evolution:
   - `sendText` para o link;
   - `sendDocument` para o PDF, com `POST /message/sendMedia/{instance}` e `{ number, mediatype: "document", mimetype: "application/pdf", media: <base64>, fileName, caption }`.
4. Marca a mensagem como `sent` com o id do provedor, ou `failed` com o motivo.

A ingestão passa a herdar `automatic` da mensagem pendente que casa com o eco. Assim, o eco que chega antes do passo 4 também não tira a conversa de "aguardando". `retryMessage` só reenvia `portal_*`, então mensagens `system` ficam fora.

Sem `WHATSAPP_ENABLED`, sem Evolution configurada ou sem `fone_e164`, o envio volta `skipped` com o motivo e nenhuma chamada é feita.

### 5. Envio do extrato

`POST /api/reservations/:id/statement/whatsapp` funciona em reserva `EmAndamento` ou `Concluída` e devolve `{ status: "sent" | "skipped" | "failed", reason? }`, sempre com 200.

No check-out, o mesmo envio roda depois do `COMMIT`, e o resultado vai em `statementDelivery` na resposta da transição. Cada tentativa grava `statement_whatsapp_sent` ou `statement_whatsapp_failed` em `reservation_events`.

### 6. Página pública

`app/assinar/[token]/page.tsx` é um client component que lê o token com `useParams`. O `RootShell` deixa `/assinar/` fora do `AppShell`, e a página usa `fetch` próprio em vez do axios compartilhado, então nunca é mandada ao login.

Estados da página:
- carregando;
- conferir e assinar;
- assinado ("você recebe o extrato final no WhatsApp quando a recepção concluir o check-out");
- link inválido.

O visual segue o protótipo aprovado. O termo fica justificado e o resto alinhado à esquerda.

### 7. Configuração

- `APP_PUBLIC_URL` é opcional. Sem ela, vale a primeira origem de `CORS_ORIGINS`. No Compose de produção: `https://app.${DOMAIN}`.
- Limitador `/api/public/*` de 30 por minuto por IP.
- No Caddy, `/assinar*` entra no `@portal` do domínio raiz.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas e serviços | Sim: módulo `stay-statement`, rotas autenticadas e públicas, `/transitions` | O PDF mostrar um saldo diferente da tela | Os totais vêm de `getReservationDetailsByIds`, e um teste compara. Reverter os commits |
| Frontend | Sim: página pública, três botões na reserva, diálogo do termo nas três telas de check-out | Uma tela de check-out sem tratar o 409 deixa o check-out "sem resposta" | Um utilitário compartilhado trata o código, com teste nas três chamadas |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: `stay_statement_signatures` e a CHECK de `whatsapp_messages.origin` com `system` | A migração da CHECK em tabela grande | `DROP/ADD CONSTRAINT ... NOT VALID` seguido de `VALIDATE`. A tabela nova pode ficar vazia se a change for revertida |
| Papéis | Recepção, Gerente e Administrador iguais. O hóspede entra sem login, só com o token | O link encaminhado expõe nome, CPF e consumos | O link é de uso único, vale 24 h, cai no check-out e em qualquer mudança de consumo, e o banco guarda só o hash do token. Decisão do usuário: CPF completo |
| Preço (`calculateReservationTotal`, `pricing_rules`) | Não. Só lê os totais | — | — |
| Contrato de API já consumido | Sim: `/transitions` pode responder 409 `CONSUMPTIONS_SIGNATURE_REQUIRED` e aceita `consumptionsSignatureWaiver` | Um cliente antigo não sabe concluir uma reserva com consumo | As três chamadas do frontend são atualizadas no mesmo commit. O agents não faz check-out |
| WhatsApp | Sim: origem `system`, `sendDocument` e a herança de `automatic` na ingestão | O eco duplicar a mensagem ou tirar a conversa de "aguardando" | Mensagem pendente com o corpo exato do eco. Teste com a Evolution falsa |
| Produção | Sim: `APP_PUBLIC_URL`, Caddy e `assets/` no Dockerfile | A imagem sem o logo derruba o PDF | Sem o arquivo, o PDF sai sem logo, e um teste cobre esse caso. Reverter os commits |
| Rollback | Reverter os commits. A tabela nova e o valor `system` na CHECK podem ficar | — | — |

## Risks / Trade-offs

- [Link encaminhado a terceiros] → Uso único, 24 h, revogado no check-out e em mudança de consumo. O CPF completo é escolha do usuário.
- [Assinatura eletrônica simples tem menos peso que uma com certificado] → Junto dela ficam IP, aparelho, data e hora, total e hash do conteúdo. É suficiente entre as partes (Lei 14.063/2020 e MP 2.200-2, art. 10 §2º).
- [WhatsApp desligado em produção] → O QR code funciona sozinho, e o PDF continua disponível para baixar.
- [Nome com caractere fora do WinAnsi] → O saneador troca o caractere, e um teste cobre esse caso.
- [Hóspede assina e a recepção lança consumo depois] → A assinatura vira `stale` e o check-out pede de novo.

## Migration Plan

1. Fazer o deploy. `initializeDatabase` cria a tabela e troca a CHECK.
2. Conferir `APP_PUBLIC_URL` no `.env` de produção (o padrão do Compose já resolve) e se a Evolution está conectada.
3. Teste em produção: lançar um consumo numa reserva de teste, pedir a assinatura, assinar pelo celular, concluir o check-out e receber o PDF.

Rollback: reverter os commits. Não há dado a migrar de volta.
