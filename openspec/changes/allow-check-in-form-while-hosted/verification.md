# Verificação: allow-check-in-form-while-hosted

Data: 2026-12-19 · Commit: f7fbae0

## Resultado
APROVADA: o requisito e os quatro cenários estão implementados, testados e conferidos no navegador.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| **Ficha para quem já está hospedado** | `backend/src/modules/check-in-form/check-in-form.service.ts:304` (pedido), `:334` (`SIGNABLE_STATUSES`), `:373` (link); `frontend/src/components/ficha/ficha-data.ts:63` (`canAskCheckInForm`), `FichaAcoes.tsx` | `tests/integration/check-in-form.test.ts` "hospedado: quem entrou sem ficha assina depois…"; `frontend/tests/ficha-data.test.mjs` | ✅ |
| Hóspede que fez check-in antes da ficha existir | mesmo | mesmo teste (sem registro → pede, assina, `signed`, PDF assinado) + navegador (quarto 104 hospedado mostra "Pedir assinatura da ficha", o diálogo gera o QR) | ✅ |
| Hóspede que não quis assinar no check-in | `check-in-form.service.ts:245` (o PDF usa o registro resolvido mais recente) | mesmo teste (`declined` → assina → `signed`) | ✅ |
| Check-out com link em aberto | `backend/src/modules/reservations/reservations.routes.ts:2438` | mesmo teste (check-out → link 410, estado `none`) | ✅ |
| Reserva concluída → 409 | `check-in-form.service.ts:304` | mesmo teste e "pedido e PDF: …" (concluída 409) | ✅ |
| Ficha não exigida no check-out | a exigência só existe na transição para `EmAndamento` | mesmo teste (check-out sem ficha conclui) | ✅ |
| Hospedado com a ficha assinada não mostra o botão | `ficha-data.ts:63` | `ficha-data.test.mjs` + navegador (quarto 102: "Ficha assinada", sem botão) | ✅ |
| Botão do termo renomeado | `frontend/src/components/extrato/ExtratoAcoes.tsx` ("Pedir assinatura do termo") | lint e tipos | ✅ |

## Testes executados
- `cd backend && npm run build && npm test` → passou (165 testes).
- `cd backend && npm run test:integration:db` → passou (68/68 arquivos, `# fail 0`); `check-in-form.test.ts` com 7 testes.
- `cd frontend && npm run lint` → passou; `npx tsc --noEmit -p .` → sem erros; `npm run test:reservation` → passou (241).
- `openspec validate allow-check-in-form-while-hosted --strict` → válida.
- Navegador (dev local, 1440×900, perfil Recepção): reserva hospedada com "não assinou" mostra "Pedir assinatura da ficha" e o diálogo com QR, "Reenviar link pelo WhatsApp" e "Copiar link"; reserva hospedada com ficha assinada não mostra o botão.

## Ressalvas
- Nenhuma.

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `POST /reservations/:id/check-in-form/signature-requests` com reserva hospedada | 409 com o motivo (concluída, dados faltando); 5xx pelo `errorHandler` | sem mudança: só o hash do token no banco | `check_in_form_signature_requested`, como no check-in | OK |
| `POST /public/check-in-form/view` e `/sign` com reserva hospedada | 410 `link_invalid` depois do check-out | sem mudança | `check_in_form_signed` e envio pelo WhatsApp com eventos `check_in_form_whatsapp_*` | OK |
| Check-out (`reservations.routes.ts:2438`) | sem caminho de erro novo | — | o pendente fica `revoked` com `revoked_at` na mesma transação | OK |

- Erro provocado: `npm run test:integration:db -- check-in-form` → depois do check-out, `POST /public/check-in-form/view` responde 410 `{"message":"Este link não vale mais. Peça um novo link na recepção.","details":{"code":"link_invalid"}}`.
