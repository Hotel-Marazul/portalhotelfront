## 1. Regras do hotel

- [x] 1.1 Regras editáveis pelo gerente.
  - Banco: `hotel_settings` com as três regras iniciais; ação `hotel_rules_changed` no `audit_events`.
  - Backend: `GET /api/hotel-rules` (todos) e `PUT` (`admin`, `platform_admin`), com auditoria na mesma transação.
  - Frontend: botão "Regras do hotel" em Tarifas, painel com uma regra por campo; rótulo da ação no Histórico do Administrador.
  - Verificar: `tests/integration/hotel-rules.test.ts` (regras iniciais, gerente grava e audita, recepção 403, validação); `security-matrix.test.ts` com a rota.

## 2. Ficha de entrada

- [x] 2.1 Ficha, assinatura pelo celular e PDF.
  - Backend:
    - `modules/signatures/common.ts` com as peças comuns e `modules/stay-statement/pdf-common.ts` com cabeçalho, rodapé e `toWinAnsi`, sem mudar o comportamento do extrato;
    - `checkInDataProblem` usada pela transição e pelo pedido;
    - `check_in_form_signatures`;
    - `modules/check-in-form`: dados, impressão, PDF (retrato quando assinada), pedido, estado e PDF;
    - rotas públicas `POST /api/public/check-in-form/view|sign`, com limitador.
  - Frontend:
    - `app/ficha/[token]`, pública no middleware, no `RootShell` e com `noindex`;
    - diálogo de assinatura em componente para os dois documentos;
    - ações da ficha na reserva ("Pedir assinatura da ficha", "Baixar ficha", estado).
  - Verificar em `tests/integration/check-in-form.test.ts`:
    - pedido fora do dia ou com dado faltando dá 409;
    - a página não mostra documento de acompanhante;
    - assinar grava o retrato e o evento;
    - link usado, vencido, trocado ou com CPF corrigido dá 410;
    - pagamento depois não derruba;
    - o PDF da ficha assinada mantém a regra apagada depois;
    - `stay-statement.test.ts` continua passando.

## 3. Check-in

- [x] 3.1 Ficha exigida no check-in.
  - Backend: em `/transitions` para `EmAndamento`, 409 `CHECK_IN_FORM_REQUIRED` ou `declined` com `checkInFormWaiver`; o link pendente é revogado na conclusão.
  - Frontend: o check-in no Hoje e nas Reservas abre o diálogo da ficha (pedir assinatura ou "Hóspede não assinou" com motivo); o 409 abre o mesmo diálogo.
  - Verificar:
    - integração: sem ficha 409 e a reserva continua confirmada, motivo curto 400, não assinou conclui e aparece no PDF, assinada conclui e revoga o link;
    - os testes de check-in existentes passam com a ficha resolvida;
    - teste do frontend para as regras puras do diálogo.

## 4. WhatsApp

- [ ] 4.1 PDF assinado na hora e reenvio do link.
  - Backend:
    - a ficha e o termo de consumos mandam o PDF assinado depois do COMMIT da assinatura, sem segurar a resposta;
    - `POST …/check-in-form/whatsapp` (reenviar ficha);
    - `POST …/check-in-form/signature-link/whatsapp` e `…/statement/signature-link/whatsapp`, aceitando só o link pendente da reserva;
    - eventos de envio e falha.
  - Frontend: "Reenviar link pelo WhatsApp" no diálogo das duas assinaturas; "Enviar ficha pelo WhatsApp" na reserva.
  - Verificar em `tests/integration/check-in-form-whatsapp.test.ts`, com a Evolution falsa:
    - assinar a ficha manda o documento como automático;
    - assinar o termo manda o extrato assinado;
    - reenvio do link certo sai, e o de outra reserva dá 409;
    - Evolution fora do ar não desfaz a assinatura.

## 5. Produção e conferência

- [ ] 5.1 Configuração, navegador e registros.
  - `/ficha*` no `@portal` do Caddy e no `robots`.
  - No navegador:
    - regras em Tarifas;
    - pedir a ficha no dia da entrada;
    - assinar a 390 px;
    - check-in com a ficha e com "não assinou";
    - baixar a ficha;
    - 1440×900 sem rolar.
  - `.mente/dominio/reservas-regras-negocio.md`: **ficha de entrada** e **regras do hotel**.
  - `.mente/tecnico/arquitetura-decisoes.md`: entrada da decisão.
  - Verificar: `openspec validate add-check-in-form --strict`.

## 6. Fechamento

- [ ] 6.1 Rodar `openspec-observe` e depois `openspec-verify`, e gravar `verification.md` aprovado.
