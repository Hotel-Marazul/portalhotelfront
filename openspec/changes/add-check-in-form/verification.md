# Verificação: add-check-in-form

Data: 2026-12-19 · Commit: c166644

## Resultado
APROVADA COM RESSALVAS: todos os requisitos estão implementados e os testes passam; o texto "Não assinado" no PDF e a divisão de estadia ficaram sem asserção automática própria (abaixo).

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| **Ficha de entrada** | `backend/src/modules/check-in-form/check-in-form.service.ts:170` (`buildContent`), `:245` (`loadCheckInFormForPdf`), `check-in-form.pdf.ts:20`, `check-in-form.routes.ts:21` | `tests/integration/check-in-form.test.ts` "assinatura: a página não mostra documento…" (CPF completo do titular, sem CPF/documento dos acompanhantes, vínculo do menor, regras, diárias, LGPD) | ✅ |
| Baixar a ficha assinada depois de mudar as regras | `check-in-form.service.ts:245` (retrato `content` da assinatura) | "o PDF da ficha assinada mantém a regra apagada depois" | ✅ |
| Ficha antes do dia da entrada → 409 | `check-in-form.service.ts:221`, `:248` | "pedido e PDF: só no dia da entrada…" | ✅ |
| PDF para todos os perfis em Confirmada no dia, EmAndamento e Concluída; 401 sem login, 404 inexistente | `check-in-form.routes.ts:21` | mesmo teste (receptionist e admin, hospedada) | ✅ |
| **Pedido de assinatura da ficha** | `check-in-form.service.ts:292`, `check-in-form.routes.ts:35` | "assinatura: …" (evento `check_in_form_signature_requested`, regras no retrato) | ✅ |
| Pedido com dados incompletos → 409 com a mesma mensagem do check-in | `backend/src/modules/reservations/check-in-data.ts` (`checkInDataProblem`), `check-in-form.service.ts:308` | "pedido e PDF: …" (compara as duas mensagens) | ✅ |
| Pedido antes do dia → 409 | `check-in-form.service.ts:306` | mesmo teste | ✅ |
| Novo pedido revoga o anterior | `check-in-form.service.ts:331` | "link vencido, trocado…" (primeiro link → 410) | ✅ |
| Link pelo WhatsApp quando possível, QR sempre | `check-in-form.routes.ts:41`, `stay-statement/delivery.service.ts` (`sendSignatureLinkByWhatsapp`) | `check-in-form-whatsapp.test.ts` "reenvio do link…" + navegador (QR e "Link não enviado… sem telefone") | ✅ |
| **Assinatura da ficha pelo celular do titular** | `check-in-form.routes.ts:88`/`:97`, `check-in-form.service.ts:354`/`:381`, `frontend/src/app/ficha/[token]/page.tsx`, `frontend/middleware.ts` | "assinatura: …" (sem login, retrato, `content_hash`, user-agent, evento `check_in_form_signed` com actor `system`); `frontend/tests/landing-routing.test.mjs` (página pública) | ✅ |
| Titular assina → recepção vê assinada | `check-in-form.service.ts:268` | "assinatura: …" (`state = signed`) + navegador ("Ficha assinada" no drawer) | ✅ |
| Recepção corrige o CPF depois da assinatura → pede de novo e check-in 409 | `check-in-form.service.ts:150` (impressão digital) | "link vencido…" (`stale`, link 410, PDF em branco) e "check-in: ficha assinada… CPF corrigido depois volta a exigir" | ✅ |
| Pagamento depois da assinatura → continua assinada | `check-in-form.service.ts:150` (sem pagamentos) | "link vencido…" (`signed`, PDF com o pago da hora) | ✅ |
| Link usado, vencido, trocado, reserva fora de Confirmada → mesma resposta sem dado | `check-in-form.service.ts:354` | "assinatura: …" e "link vencido…" (`assertLinkInvalid` em todos) | ✅ |
| **Ficha exigida no check-in** | `backend/src/modules/reservations/reservations.routes.ts:2390`–`2404`, `reservations.schema.ts` (`checkInFormWaiver`) | "check-in: sem ficha 409…" | ✅ |
| Check-in sem ficha → 409 `CHECK_IN_FORM_REQUIRED`, continua confirmada | `reservations.routes.ts:2399` | mesmo teste | ✅ |
| Titular não quis assinar → hospedada, histórico e PDF | `check-in-form.service.ts:339`, `check-in-form.pdf.ts` (bloco "Não assinado") | mesmo teste (evento com motivo e autor, `term.reason`); texto do PDF conferido com `pdftotext` | ⚠️ texto do PDF sem asserção automática |
| Check-in com a ficha assinada → hospedada e link pendente revogado | `reservations.routes.ts:2404` | "check-in: ficha assinada conclui e revoga o link pendente…" | ✅ |
| Divisão de estadia não passa pela exigência | a exigência só existe em `/transitions`; a divisão cria as partes já hospedadas por outro caminho | `stay-split.test.ts` passa sem ficha | ⚠️ sem teste que cite a ficha |
| Diálogo da ficha no Hoje e nas Reservas | `frontend/src/app/dashboard/page.tsx:265`, `ReservationDrawer.tsx`, `TermoCheckoutDialog.tsx` (`kind`) | `frontend/tests/ficha-data.test.mjs` + navegador (409 abre o diálogo, motivo curto recusado, "Fazer check-in sem assinatura" conclui) | ✅ |
| **Regras do hotel** | `backend/src/modules/hotel-rules/hotel-rules.routes.ts:17`/`:21`, `hotel-rules.service.ts`, `backend/src/db/hotel-settings-schema.ts:4` | `tests/integration/hotel-rules.test.ts` (três iniciais, todos leem, 1–30, 3–300, auditoria antes/depois) | ✅ |
| Recepção tenta editar → 403 | `hotel-rules.routes.ts:21` (`requireRole("admin")`) | "regras do hotel: só gerente e administrador editam…" | ✅ |
| Gerente muda uma regra → novos pedidos com o texto novo, histórico registra | `check-in-form.service.ts:292` (`rules_snapshot`), `hotel-rules.service.ts:27` | "o PDF da ficha assinada mantém a regra apagada depois" (novo pedido com as regras novas) + teste de auditoria | ✅ |
| **Ficha assinada pelo WhatsApp** | `check-in-form.delivery.ts:11`, `signatures/delivery.ts:12`, `check-in-form.routes.ts:108` | `check-in-form-whatsapp.test.ts` | ✅ |
| Titular assina com WhatsApp ligado → PDF automático | mesmo | "assinar a ficha manda o PDF assinado como mensagem automática" (`origin = system`, `automatic = true`, evento `sent`, reenvio `sent`) | ✅ |
| Falha não desfaz a assinatura | `signatures/delivery.ts:12` | "Evolution fora do ar não desfaz a assinatura da ficha" | ✅ |
| Reenvio de link de outra reserva → 409, nada enviado | `signatures/delivery.ts:31` | "reenvio do link: …" (cruzado, lixo, domínio trocado, link do termo na rota da ficha) | ✅ |
| **Termo assinado pelo WhatsApp e reenvio do link** (stay-statement) | `stay-statement/public-signature.routes.ts:46`, `signatures/delivery.ts:31`, `stay-statement.routes.ts` (`/statement/signature-link/whatsapp`) | `check-in-form-whatsapp.test.ts` | ✅ |
| Hóspede assina o termo → extrato assinado, e no check-out o final | `public-signature.routes.ts:46`; check-out sem mudança | "assinar o termo de consumos manda o extrato assinado"; `stay-statement-whatsapp.test.ts` "check-out manda o extrato final…" | ✅ |
| Reenviar o link → mesmo link como mensagem automática | `signatures/delivery.ts:49` | "reenvio do link: …" (texto com o link do servidor) | ✅ |

## Testes executados
- `cd backend && npm run build && npm test` → passou (166 testes).
- `cd backend && npm run test:integration:db` → passou (66/66 arquivos com `# fail 0`, banco `portal_hotel_test`).
- `cd frontend && npm run lint` → passou, sem avisos; `npx tsc --noEmit -p .` → sem erros.
- `cd frontend && npm run test:reservation` → passou (241 testes).
- `openspec validate add-check-in-form --strict` → válida; `node scripts/openspec-audit.mjs add-check-in-form` → 0 falhas, 0 avisos.
- `pdftotext` nos PDFs locais: ficha assinada mostra "Assinado pelo celular do hóspede em 19/12/2026 às 17:10"; ficha recusada mostra "Não assinado: hóspede preferiu não assinar".
- `docker run caddy caddy validate` no `docker/caddy/Caddyfile` → Valid configuration (`/ficha*` vai para o portal).
- Navegador (dev local, 1440×900 e 390 px): pedir assinatura com QR, `/ficha/<token>` sem login e sem documento de acompanhante, assinar, drawer mostra "Ficha assinada", check-in conclui, PDF baixa; no Hoje, check-in sem ficha abre o diálogo, motivo curto recusado, "Fazer check-in sem assinatura" conclui; Tarifas mostra "Regras do hotel" para o gerente.

## Ressalvas
- Texto "Não assinado: …" no PDF conferido com `pdftotext`, sem asserção em teste (o motivo é testado em `term.reason`).
- Divisão de estadia: a exigência fica só em `/transitions`; `stay-split.test.ts` passa, mas não cita a ficha.
- O envio real pela Evolution foi testado com servidor falso; o fluxo do extrato (mesmo remetente) foi confirmado pelo usuário em produção.
- O pedido revogado não gera evento próprio na reserva (fica `revoked` com `revoked_at`), como no termo de consumos.

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `GET/PUT /hotel-rules` (`hotel-rules.routes.ts:17`, `:21`) | 400 com a regra que falhou (mínimo, máximo, quantidade); 403 para a recepção; 5xx pelo `errorHandler` (`unhandled_error`) | Só o texto das regras do hotel | `audit_events` `hotel_rules_changed` com autor, antes e depois (`hotel-rules.service.ts:27`) | OK |
| `GET /reservations/:id/check-in-form.pdf` (`check-in-form.routes.ts:21`) | 404/409 com mensagem ("A ficha de entrada fica disponível a partir do dia da entrada."); 5xx com o caminho e o id da reserva | PDF com `no-store`; nada do conteúdo no log | Leitura, sem evento | OK |
| `POST /reservations/:id/check-in-form/signature-requests` (`check-in-form.routes.ts:35`, `check-in-form.service.ts:292`) | 409 com o motivo (fora do dia, não confirmada, mesma mensagem do check-in para dado faltando); falha do link no WhatsApp vira `check_in_form_link_whatsapp_failed` | Banco guarda só o sha256 do token; o token não aparece em log | `check_in_form_signature_requested`; pedido anterior fica `revoked` com `revoked_at` | OK |
| `POST /reservations/:id/check-in-form/signature-link/whatsapp` e `/statement/signature-link/whatsapp` (`signatures/delivery.ts:31`) | 409 "não é o pedido de assinatura em aberto" para link trocado, usado ou vencido | O endereço enviado é refeito no servidor; o texto recebido não vai para log | `*_link_whatsapp_sent` / `_failed` com o motivo | OK |
| `POST /public/check-in-form/view` e `/sign` (`check-in-form.routes.ts:88`, `:97`) | 410 `link_invalid` para link usado, vencido, trocado ou com dado mudado; 400 para PNG inválido; limite de 30/min | Token no corpo, não no caminho: o log de acesso mostra só `/api/public/check-in-form/sign` | `check_in_form_signed` (actor `system`); IP, user-agent, `content_hash` e retrato na linha da assinatura | OK |
| Check-in (`reservations.routes.ts:2399`–`2404`) | 409 `CHECK_IN_FORM_REQUIRED` com a mensagem para a recepção; 400 para motivo curto | Motivo só no banco | `check_in_form_declined` com motivo e autor, na mesma transação do check-in; pendente revogado | OK |
| Ficha assinada pelo WhatsApp em segundo plano (`signatures/delivery.ts:12`) | `signed_document_send` com tipo, id da reserva e motivo quando a geração ou o envio lança; evento `*_whatsapp_failed` | Sem telefone, legenda ou PDF no log | `check_in_form_whatsapp_sent` / `_failed`; a assinatura não é desfeita | OK |
| `sendCheckInFormByWhatsapp` (`check-in-form.delivery.ts:11`) | `[check-in-form] envio da ficha falhou` com o id da reserva; motivo (desligado, desconectado, sem telefone, Evolution) no evento | Sem telefone nem conteúdo | Eventos acima | OK |
| `sendSystemMessage` (`whatsapp/system-sender.ts:108`) | `whatsapp_system_send` com `messageId`, tipo, motivo e status HTTP da Evolution | Passa no `log-safety.test.ts` | Mensagem `origin = 'system'`, `automatic = true` | OK |

- Erro provocado: `cd backend && npm run test:integration:db -- check-in-form-whatsapp` (Evolution falsa devolvendo 500 na assinatura da ficha) → `{"event":"whatsapp_system_send","messageId":"d5f8cd11-…","kind":"document","result":"failed","reason":"evolution_5xx","statusCode":500}`, evento `check_in_form_whatsapp_failed` na reserva e ficha continua `signed`.
- Ressalvas: o pedido revogado não gera evento próprio na reserva; fica na linha da assinatura (`status = 'revoked'`, `revoked_at`), como no termo de consumos.
