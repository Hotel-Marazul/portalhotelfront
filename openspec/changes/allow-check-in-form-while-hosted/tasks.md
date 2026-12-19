## 1. Ficha com o hóspede hospedado

- [x] 1.1 Pedido e assinatura com a reserva Hospedada.
  - Backend: `requestCheckInFormSignature` aceita `EmAndamento` sem o limite do dia da entrada; `lockValidRequest` aceita `Confirmada` e `EmAndamento`.
  - Frontend: `canAskCheckInForm` aceita Hospedada quando a ficha não está assinada; texto do diálogo da ficha sem "vale para o check-in"; botão do termo vira "Pedir assinatura do termo".
  - Verificar:
    - integração: hospedada sem ficha pede e assina, PDF assinado; "não assinou" no check-in e assinatura depois; check-out invalida o link; concluída dá 409;
    - `ficha-data.test.mjs` com a regra nova;
    - navegador: reserva hospedada mostra "Pedir assinatura da ficha".

## 2. Fechamento

- [ ] 2.1 `.mente/dominio`, `openspec-observe` e `openspec-verify` com `verification.md` aprovado.
