## Context

A motivação está em `proposal.md`. Este é o estado do código que define a abordagem:

- A conta da reserva já existe. `getReservationDetailsByIds` em `modules/reservations/reservations.routes.ts` devolve:
  - `totalPrice` (diárias);
  - `consumptionsTotal` (pela view `reservation_consumption_totals`);
  - `totalPaid` e `balanceDue`.

  O extrato reaproveita esses números e não recalcula nada.
- Os consumos estão em `reservation_consumptions`, com nome e preço congelados no lançamento e `cancelled_at`. A lista sai de `listLaunches` em `modules/consumptions/launches.service.ts`.
- Os pagamentos estão em `reservation_payments`. Os acompanhantes estão em `reservation_guests` (nome, idade e, para menores, dados do ECA, que não entram no PDF).
- `clients.email` é `NOT NULL`, então sempre há um endereço para sugerir.
- O backend não envia e-mail nem gera PDF hoje. `config/env.ts` valida as variáveis com zod.
- `reservation_events` é append-only, com `action` livre. A aba Histórico já lê dali.
- O frontend fala com o backend por `apiClient` (axios com cookie de sessão).

## Goals / Non-Goals

**Goals:**

- O saldo do PDF é sempre o mesmo número da aba Pagamentos, porque vem da mesma função.
- O PDF é gerado no backend e o mesmo arquivo serve para baixar e para anexar.
- Sem SMTP configurado, o resto do sistema sobe e funciona.

**Non-Goals:**

- Fila de e-mails, nova tentativa automática ou rastrear se o e-mail foi aberto.
- Guardar o PDF gerado. Ele é refeito a cada pedido, a partir dos dados do momento.

## Decisions

### 1. PDF com `pdfkit` no backend

`pdfkit` desenha o PDF em Node puro, sem navegador. As fontes padrão (Helvetica) cobrem os acentos do português, o que mantém a imagem Docker igual.

- Layout A4 em retrato:
  - cabeçalho com Hotel Marazul, Avenida Aimoré, 250, Curumim, Capão da Canoa, RS, e (51) 9 8218-0262, guardados numa constante do módulo;
  - bloco da estadia;
  - tabela de consumos;
  - tabela de pagamentos;
  - quadro de totais;
  - rodapé com a data e hora em que foi gerado, no fuso `HOTEL_TIMEZONE`.
- Os parágrafos de texto corrido saem com `align: "justify"`, como pede a regra da organização. As colunas de valores ficam alinhadas à direita.
- Tabela grande quebra para outra página, repetindo o cabeçalho da tabela.

Alternativas descartadas:
- Puppeteer ou Chromium com HTML: imagem cerca de 300 MB maior e mais um processo pesado na VPS.
- Gerar no navegador (`jsPDF`): o anexo do e-mail precisaria subir do navegador para o backend, e haveria duas fontes da verdade.

### 2. Envio com `nodemailer` por SMTP do Gmail

- A configuração vem de `SMTP_HOST` (`smtp.gmail.com`), `SMTP_PORT` (`465`, TLS direto), `SMTP_USER` (`marazulhotel@gmail.com`), `SMTP_PASSWORD` (senha de app do Google, 16 caracteres) e `SMTP_FROM` (`"Hotel Marazul <marazulhotel@gmail.com>"`).
- Todas são opcionais em `env.ts`. O envio fica habilitado só quando as quatro primeiras existem.
- O transporte é criado uma vez, com timeout de 15 s.
- Assunto: "Extrato da sua estadia — Hotel Marazul". O corpo tem um parágrafo curto em texto e HTML simples (nome do hóspede, quarto, datas e saldo). O anexo se chama `extrato-<quarto>-<entrada>.pdf`.
- O `replyTo` é o próprio `SMTP_FROM`, então a resposta do hóspede chega na caixa do hotel.

Alternativa descartada: Resend ou outro serviço transacional. Seria mais um fornecedor e exigiria verificar o domínio, sem ganho para o volume do hotel (algumas dezenas de envios por dia, bem abaixo do limite de cerca de 500 por dia do Gmail).

### 3. Rotas

- `GET /api/reservations/:id/statement.pdf`, para todos os perfis autenticados.
  - 404 se a reserva não existe e 409 se o status não for `EmAndamento` nem `Concluída`.
  - Devolve `application/pdf` com `Content-Disposition: attachment` e `Cache-Control: no-store`.
- `POST /api/reservations/:id/statement/email`, com `{ to }` validado como e-mail, para todos os perfis.
  - A ordem das verificações é: reserva e status (404/409), depois SMTP configurado (503, `code: "email_not_configured"`).
  - Em seguida gera o PDF e envia. Se o Gmail recusar ou não responder: 502 com `code: "email_send_failed"`, e nada vai para o histórico.
  - Se o envio der certo, grava `statement_emailed` em `reservation_events`, com `next_state = { to, balanceDue }` e o usuário como ator, e responde 200 `{ sentTo }`.
  - O endereço do cadastro do cliente não muda.
- Rate limit dedicado no envio: 10 por minuto por usuário, para um clique repetido não virar spam a partir da conta do hotel.

### 4. Tela

Na reserva aberta, no cabeçalho de ações, ficam "Baixar PDF" e "Enviar por e-mail". Com status fora de `EmAndamento` ou `Concluída`, os dois aparecem desabilitados, com a dica "Disponível depois do check-in".

- **Baixar:** `apiClient.get(..., { responseType: "blob" })` e download pelo `URL.createObjectURL`, com o nome do arquivo vindo do cabeçalho.
- **Enviar:** um `Dialog` com o campo e-mail preenchido com o do cliente e o botão "Enviar". Ao terminar, um toast "Extrato enviado para …". O erro 503 mostra "O envio de e-mail ainda não foi configurado. Use Baixar PDF." e o 502 mostra "O Gmail não aceitou o envio. Tente de novo."
- **Histórico:** rótulo "Extrato enviado por e-mail para …".

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas e serviços | Sim, módulo novo `stay-statement` e duas rotas | Extrato com número diferente do saldo da tela | Reverter o commit. O saldo vem de `getReservationDetailsByIds` e um teste compara o PDF com o detalhe |
| Frontend | Sim, dois botões e um diálogo na reserva | Cabeçalho da reserva apertado no celular | Reverter o commit. Botões só com ícone abaixo de 640 px |
| Agents (FastAPI) | Não | — | — |
| Banco | Não. Só uma ação nova em `reservation_events`, que já aceita texto livre | — | Os eventos ficam no histórico, o que é inofensivo |
| Papéis | `receptionist`, `admin` e `platform_admin` iguais | Recepção mandando para o endereço errado | Endereço visível no diálogo e gravado no histórico |
| Preço (`calculateReservationTotal`, `pricing_rules`) | Não. Só lê o saldo já calculado | — | — |
| Contrato de API já consumido | Não. Só rotas novas | — | — |
| Produção | Sim: variáveis `SMTP_*` no Compose e no `.env`, e saída para `smtp.gmail.com:465` | Senha de app vazada. Hostinger bloquear a porta SMTP | Tirar as variáveis desliga o envio (503) sem quebrar nada. A senha fica só no `.env` da VPS e é revogável na conta Google. Se a 465 estiver bloqueada, usar a 587 (STARTTLS) |
| Rollback | Reverter os commits. Não há dado a migrar de volta | — | — |

## Risks / Trade-offs

- [Dados pessoais saindo por e-mail] → Só nomes dos acompanhantes, sem CPF nem dados do ECA. Envio só para o endereço digitado, visível e registrado. O log do backend registra a reserva e o resultado, nunca o PDF.
- [Gmail marcar como spam ou limitar] → O volume é baixo. O remetente é a própria conta autenticada, que o Gmail assina com DKIM. O `replyTo` é o hotel.
- [Senha de app trocada ou revogada] → O envio responde 502 com mensagem clara, e baixar continua funcionando.
- [PDF refeito a cada pedido mostra o estado atual, não o do envio] → É o esperado para conferência. O histórico guarda o saldo no momento do envio.

## Migration Plan

1. Na conta Google `marazulhotel@gmail.com`, ativar a verificação em duas etapas e gerar uma senha de app chamada "Portal".
2. No `.env` da VPS, preencher `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=marazulhotel@gmail.com`, `SMTP_PASSWORD=<senha de app>` e `SMTP_FROM="Hotel Marazul <marazulhotel@gmail.com>"`.
3. Fazer o deploy normal. Mandar um extrato para um e-mail da equipe e conferir.

Rollback: reverter os commits ou apagar as variáveis. Não há migração de banco.
