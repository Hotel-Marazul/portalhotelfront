# Verificação: add-stay-statement-pdf

Data: 2026-12-19 · Commit: 5946ff1

## Resultado
APROVADA COM RESSALVAS: todos os requisitos estão implementados e os testes passam; dois pontos ficaram sem teste automático próprio (abaixo).

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| **Extrato da estadia em PDF** | `backend/src/modules/stay-statement/stay-statement.routes.ts:15`, `statement.service.ts:76`, `statement.pdf.ts:72` | `tests/integration/stay-statement.test.ts`, `statement.pdf.test.ts` | ✅ |
| Baixar o extrato (500 / 14 / 500 / saldo 14, saldo = `balanceDue`) | `statement.service.ts:76` | `stay-statement.test.ts` "extrato em PDF: conta igual à da reserva…" | ✅ |
| Consumo cancelado fica de fora | `statement.service.ts` (consumos ativos) | mesmo teste (cancela a água de R$ 5,00, lista só a Coca de R$ 14,00) | ✅ |
| CPF completo do titular, só o nome do acompanhante | `statement.service.ts` (`formatCpf`) | mesmo teste (`holder.cpf`, sem `98765432100`) | ✅ |
| Reserva antes do check-in → 409 | `statement.service.ts:142` | "extrato: sem consumo não tem termo; antes do check-in…" | ✅ |
| **Pedido de assinatura do termo** | `stay-statement.routes.ts:30`, `signature.service.ts:133` | `stay-statement.test.ts` "assinatura pelo celular…" (409 sem consumo e fora de `EmAndamento`; evento `statement_signature_requested`) | ✅ |
| Pedido com WhatsApp desligado / sem telefone → link para o QR | `delivery.service.ts` (`sendSignatureLinkByWhatsapp`) | `stay-statement-whatsapp.test.ts` "sem telefone, WhatsApp desligado…" (`url` presente, `whatsapp.status = skipped`) | ✅ |
| Novo pedido revoga o anterior | `signature.service.ts:165` | "assinatura pelo celular…" (primeiro link → 410) | ✅ |
| **Assinatura pelo celular do hóspede** | `public-signature.routes.ts:23`/`:32`, `signature.service.ts:228`/`:246`, `frontend/src/app/assinar/[token]/page.tsx`, `frontend/middleware.ts:41` | "assinatura pelo celular…" (sem login, CPF, sem telefone/e-mail/acompanhante; IP, hash, total, evento); `frontend/tests/landing-routing.test.mjs` (página pública) | ✅ |
| Hóspede assina → recepção vê assinado | `signature.service.ts:246`, `PedirAssinaturaDialog.tsx` (polling) | integração (`state = signed`) + navegador (diálogo mostrou "Assinado") | ✅ |
| Consumo lançado depois do pedido / depois da assinatura | `signature.service.ts:46` (impressão digital) | "link deixa de valer…" (410) e "assinatura pelo celular…" (`stale`) | ✅ |
| Link reaproveitado não mostra dados | `signature.service.ts:228` | "assinatura pelo celular…" (404 sem corpo de reserva) + navegador | ✅ |
| Link vencido ou reserva fora de `EmAndamento` | `signature.service.ts:228` | "link deixa de valer…" | ✅ |
| **Termo exigido no check-out com consumo** | `backend/src/modules/reservations/reservations.routes.ts:2428`–`2437`, `reservations.schema.ts` | "check-out com consumo exige o termo…" | ✅ |
| Check-out sem o termo → 409 `CONSUMPTIONS_SIGNATURE_REQUIRED`, continua hospedada | `reservations.routes.ts:2431` | mesmo teste | ✅ |
| Hóspede não assinou → conclui, histórico e PDF | `signature.service.ts:173`, `statement.pdf.ts` (bloco "Não assinado") | mesmo teste (evento e termo `declined`); texto no PDF conferido com `pdftotext` no navegador | ⚠️ texto do PDF sem asserção automática |
| Sem consumo → conclui como antes | `reservations.routes.ts:2428` | mesmo teste (`plain`) | ✅ |
| Dividir estadia não passa pela exigência | a exigência só existe em `/transitions`; `split` e `split/handover` concluem pelo próprio caminho | `stay-split.test.ts` passa, mas sem consumo na reserva dividida | ⚠️ |
| Diálogo do termo no Hoje e nas Reservas | `frontend/src/app/dashboard/page.tsx:128`/`:255`, `ReservationDrawer.tsx`, `TermoCheckoutDialog.tsx` | `frontend/tests/extrato-data.test.mjs` + navegador (termo abriu, motivo validado, "Concluir sem assinatura" concluiu) | ✅ |
| **Extrato pelo WhatsApp** | `delivery.service.ts`, `system-sender.ts:66`, `evolution-client.ts` (`sendDocument`), `reservations.routes.ts:2460` | `stay-statement-whatsapp.test.ts` | ✅ |
| Check-out envia o extrato | `reservations.routes.ts:2460` | "check-out manda o extrato final…" (`statementDelivery = sent`, `sendMedia` com documento) | ✅ |
| Evolution fora do ar no check-out | `reservations.routes.ts:2460`, `system-sender.ts` | mesmo teste (conclui, `failed` com motivo, reenvio `sent`) | ✅ |
| Conversa aguardando resposta continua aguardando | `system-sender.ts` (`origin = 'system'`, `automatic = true`), `ingestion.service.ts` (eco herda `automatic`) | "link e extrato pelo WhatsApp entram como automáticos…" | ✅ |

## Testes executados
- `cd backend && npm run build && npm test` → passou (166 testes).
- `cd backend && npm run test:integration:db` → passou (63/63 arquivos no banco `portal_hotel_test`).
- `cd frontend && npm run lint` → passou, sem avisos.
- `cd frontend && npm run test:reservation` → passou (233 testes); `npm run test:whatsapp` → passou (21).
- `node scripts/openspec-audit.mjs add-stay-statement-pdf` → 0 falhas, 0 avisos.
- Navegador (dev local, 1440×900 e 390×844): baixar PDF (`extrato-quarto-103-2026-12-16.pdf`), pedir assinatura com QR, assinar pela página pública sem login, recepção vê "Assinado", consumo novo vira "Consumo mudou", check-out abre o termo, motivo obrigatório, "Concluir sem assinatura" conclui com aviso do envio, rótulo vira "Termo não assinado", link usado mostra "Este link não vale mais", Hoje sem rolagem.

## Ressalvas
- Texto "Não assinado: …" no PDF conferido à mão (`pdftotext`), sem asserção em teste.
- Dividir estadia com consumo não tem teste próprio; a exigência fica só em `/transitions`.
- O envio real pela Evolution foi testado com servidor falso; na máquina local a Evolution estava desconectada.
- Achados na conferência e corrigidos nesta change: o middleware do Next mandava o link do hóspede para `/login`; o CORS não expunha `Content-Disposition`; o rótulo do termo não recarregava depois do check-out.

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `GET /reservations/:id/statement.pdf` (`stay-statement.routes.ts:15`) | 404/409 com mensagem; 5xx pelo `errorHandler` (`unhandled_error`, caminho com o id da reserva) | PDF com `no-store`; nada do conteúdo no log | Leitura, sem evento | OK |
| `POST /reservations/:id/statement/signature-requests` (`stay-statement.routes.ts:30`, `signature.service.ts:133`) | 409 com motivo (não hospedada, sem consumo); falha do link no WhatsApp vira `signature_link_whatsapp_failed` | Banco guarda só o sha256 do token; o token não aparece em log | `statement_signature_requested` | OK |
| `POST /public/statement-signature/view` e `/sign` (`public-signature.routes.ts:23`, `:32`) | 404/410 "link inválido" com `details.code = link_invalid`; 400 para PNG inválido ou grande | Token no corpo, não no caminho: o morgan registra só `/api/public/statement-signature/sign` | `statement_signed` (actor `system`), IP, user-agent e hash do conteúdo na linha da assinatura | OK |
| Check-out com consumo (`reservations.routes.ts:2431`–`2437`) | 409 `CONSUMPTIONS_SIGNATURE_REQUIRED` com o total | Motivo do "não assinou" só no banco | `consumptions_signature_declined` com motivo e autor; link pendente revogado (`revoked_at`) | OK |
| Envio do extrato no check-out (`reservations.routes.ts:2461`) | `[stay-statement] extrato do check-out não enviado` com o id da reserva; o check-out não é desfeito | Sem telefone nem conteúdo | `statement_whatsapp_sent` / `statement_whatsapp_failed` com o motivo | OK |
| `sendStatementByWhatsapp` / `sendSignatureLinkByWhatsapp` (`delivery.service.ts`) | `console.error` com o id da reserva em exceção; motivo (desligado, desconectado, sem telefone, Evolution) no evento | Sem telefone, legenda ou link no log | Eventos acima | OK |
| `sendSystemMessage` (`system-sender.ts:66`) | Novo: `whatsapp_system_send` com `messageId`, tipo, motivo e status HTTP da Evolution; `whatsapp_messages.failure_reason` | Passa no `log-safety.test.ts` (arquivo do módulo WhatsApp) | Mensagem `origin = 'system'`, `automatic = true` | OK |

- Erro provocado: `cd backend && npm run test:integration:db -- stay-statement-whatsapp` (Evolution falsa devolve 500) → `{"event":"whatsapp_system_send","messageId":"f7780870-…","kind":"document","result":"failed","reason":"evolution_5xx","statusCode":500}` e evento `statement_whatsapp_failed` na reserva.
- Ressalvas: o download do PDF não gera evento (é leitura, como a ficha da reserva).
