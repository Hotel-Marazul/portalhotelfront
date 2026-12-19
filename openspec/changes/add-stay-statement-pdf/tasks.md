## 1. Extrato em PDF

- [x] 1.1 Baixar o extrato.
  - Backend:
    - `pdfkit` com versão fixa e `@types/pdfkit`;
    - `backend/assets/logo-marazul.png`, que o `Dockerfile` copia;
    - em `modules/stay-statement`, `statement.service.ts` (`StatementData` a partir de `getReservationDetailsByIds`, consumos ativos, pagamentos, nomes dos acompanhantes e CPF do titular) e `statement.pdf.ts` (layout do protótipo, termo justificado, saneador WinAnsi);
    - rota `GET /api/reservations/:id/statement.pdf`, com 404, 409 e `no-store`.
  - Frontend: botão "Baixar PDF" na reserva aberta, desabilitado fora de Hospedada ou Concluída.
  - Verificar:
    - `statement.pdf.test.ts`: um nome com caractere fora do WinAnsi gera o PDF, e sem o logo o PDF também sai;
    - `tests/integration/stay-statement.test.ts`: a rota devolve o PDF e os dados do extrato (a mesma fonte do PDF) têm os totais do cenário R$ 500,00 + R$ 14,00, não tem o consumo cancelado, tem o CPF completo do titular e não tem o CPF do acompanhante, e a reserva confirmada recebe 409;
    - `security-matrix.test.ts` ganha a rota.

## 2. Assinatura pelo celular

- [x] 2.1 Link, página pública e QR code (sem WhatsApp).
  - Banco: `stay_statement_signatures`.
  - Backend:
    - pedido (`POST …/statement/signature-requests`), que revoga o pendente anterior;
    - estado (`GET …/statement/signature`);
    - rotas públicas `POST /api/public/statement-signature/view|sign`, com o token no corpo, montadas antes do `authMiddleware` e com limitador de 30 por minuto;
    - validação do PNG e impressão dos consumos;
    - eventos `statement_signature_requested` e `statement_signed`;
    - `APP_PUBLIC_URL` em `env.ts`;
    - o PDF passa a mostrar a assinatura válida.
  - Frontend:
    - `app/assinar/[token]` fora do `AppShell`, com `fetch` próprio e canvas exportado em 600×200;
    - "Pedir assinatura" na reserva hospedada com consumo, abrindo um diálogo com o QR code (`qrcode.react`) e o estado atualizado a cada 3 s.
  - Verificar em `stay-statement.test.ts`:
    - assinar com o link válido;
    - link reaproveitado, vencido, revogado, com consumo lançado depois ou com a reserva fora de Hospedada responde 410 sem dados;
    - token errado responde 404;
    - PNG inválido responde 400;
    - a rota pública não exige login;
    - a assinatura fica `stale` depois de um consumo novo.

  `security-matrix` lista as rotas públicas.

## 3. WhatsApp do sistema

- [x] 3.1 Link e extrato pelo WhatsApp.
  - Banco: `system` na CHECK de `whatsapp_messages.origin`.
  - Backend:
    - `EvolutionClient.sendDocument`;
    - `system-sender.ts` (contato por cliente ou telefone, mensagem `sending` automática com o corpo do eco);
    - a ingestão herda `automatic` da pendente;
    - `POST …/statement/whatsapp`;
    - o pedido de assinatura manda o link quando o WhatsApp está ligado;
    - eventos `statement_whatsapp_sent` e `statement_whatsapp_failed`.
  - Frontend:
    - botão "Enviar pelo WhatsApp";
    - aviso de envio ou falha;
    - `system` no tipo da origem.
  - Verificar em `stay-statement-whatsapp.test.ts`, com uma Evolution falsa:
    - o documento sai com o PDF em base64;
    - o eco não duplica a mensagem nem tira a conversa de "aguardando";
    - cliente sem telefone e WhatsApp desligado voltam `skipped`;
    - a Evolution com 500 volta `failed` com o evento gravado.

  `whatsapp-outbound` e `whatsapp-ingestion` continuam passando.

## 4. Check-out com o termo

- [x] 4.1 Exigir o termo e enviar o extrato no check-out.
  - Backend:
    - em `/transitions` para `Concluída` com consumo ativo, exigir assinatura válida ou `consumptionsSignatureWaiver`, ou responder 409 `CONSUMPTIONS_SIGNATURE_REQUIRED`;
    - revogar os pendentes;
    - enviar o extrato depois do `COMMIT`, com `statementDelivery` na resposta;
    - nada disso no replay nem no `/split/handover`.
  - Frontend: diálogo do termo (pedir assinatura ou marcar "não assinou" com motivo) aberto pelo 409 no Hoje, nas Reservas e no Dashboard, com o aviso do envio do extrato depois de concluir.
  - Verificar:
    - em `stay-statement.test.ts`: 409 sem o termo, conclusão com assinatura válida, conclusão com motivo (PDF com "Não assinado"), assinatura `stale` volta ao 409, reserva sem consumo conclui como antes e o envio com falha não impede a conclusão;
    - `reservation-transition`, `reservation-lifecycle`, `guest-consumptions` e `stay-split` continuam passando.

## 5. Produção, navegador e documentação

- [x] 5.1 Configuração e conferência.
  - `APP_PUBLIC_URL: https://app.${DOMAIN}` no `docker-compose.prod.yaml`, `/assinar*` no `@portal` do Caddy e a variável no `.env.example`.
  - No navegador:
    - baixar o PDF;
    - pedir a assinatura e assinar pelo QR code num celular de 390 px;
    - a recepção vê "Assinado";
    - check-out com consumo abre o termo;
    - "não assinou" conclui;
    - 1440×900 sem rolar.
  - `.mente/tecnico/arquitetura-decisoes.md`: entrada "Extrato da estadia e termo de consumos". `.mente/dominio/reservas-regras-negocio.md`: os termos **extrato da estadia** e **termo de reconhecimento de consumos**.
  - Verificar: `openspec validate add-stay-statement-pdf --strict`.

## 6. Fechamento

- [ ] 6.1 Rodar `openspec-observe` e depois `openspec-verify`, e gravar `verification.md` aprovado.
  - Do observe: falha de envio do sistema na Evolution vira log `whatsapp_system_send` com o status HTTP. Do verify: teste do extrato enviado no check-out e da Evolution fora do ar na conclusão.
