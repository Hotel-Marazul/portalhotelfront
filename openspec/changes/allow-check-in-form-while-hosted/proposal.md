## Why

Quem fez check-in antes da ficha de entrada existir (deploy de 19/12/2026) ficou sem ficha assinada. Hoje, com o hóspede já hospedado, a recepção só consegue baixar a ficha em branco para assinar no papel. O mesmo vale para quem não quis assinar no check-in e depois aceita.

## What Changes

- **Pedir a assinatura da ficha com o hóspede hospedado.** Na reserva Hospedada, em qualquer dia da estadia, "Pedir assinatura da ficha" aparece enquanto a ficha não estiver assinada (nenhum registro, "não assinou" ou dados que mudaram).
  - Mesmo fluxo do check-in: QR code, link pelo WhatsApp (24 h, uso único), PDF assinado enviado sozinho.
  - Exige os mesmos dados completos do check-in (CEP ou país do titular, documentos dos acompanhantes).
  - O link deixa de valer quando a reserva é concluída ou cancelada, além dos casos de hoje.
- **No drawer da reserva**, o botão do termo de consumos passa a se chamar "Pedir assinatura do termo", para não confundir com "Pedir assinatura da ficha".
- **Continua igual:** a ficha não trava o check-out; o "não assinou" registrado no check-in continua no histórico; reserva Concluída não pede assinatura.

## Capabilities

### Modified Capabilities

- `check-in-form` (ainda na change `add-check-in-form`, não arquivada): entra como requisito novo, "Ficha para quem já está hospedado".

## Impact

- **Backend:** `check-in-form.service.ts` (`requestCheckInFormSignature` e `lockValidRequest` aceitam `EmAndamento`).
- **Frontend:** `canAskCheckInForm` aceita Hospedada sem ficha assinada; texto do diálogo; rótulo do botão do termo.
- **Banco, Agents, produção:** não mudam.
