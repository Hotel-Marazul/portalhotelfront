## 1. CPF completo

- [ ] 1.1 Backend e frontend sem máscara.
  - Backend: `clients.routes.ts` (lista, detalhe, criação, edição), `clients.search.ts` (parcial para todos), `reservations.routes.ts` (titular e acompanhantes), `whatsapp/queue.service.ts` (`cpf` no lugar de `maskedCpf`).
  - Frontend: `asListedGuest` sem máscara; `formatCPF` no resumo da reserva, no seletor de cliente, na barra de comando e no painel do WhatsApp.
  - Verificar:
    - integração: recepção recebe o CPF inteiro no detalhe, na lista, na reserva e no acompanhante; recepção acha por parte do CPF;
    - `clients.search.test.ts`, `hospedes-data.test.mjs` e os testes que conferiam a máscara atualizados;
    - navegador: "Ver ficha" na reserva mostra o CPF completo como recepção.

## 2. Fechamento

- [ ] 2.1 Registro em `.mente/tecnico/arquitetura-decisoes.md` e `.mente/dominio`, `openspec-observe` e `openspec-verify` com `verification.md` aprovado.
