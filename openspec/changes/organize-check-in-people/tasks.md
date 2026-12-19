## 1. Lista de pessoas na aba Hóspedes

- [x] 1.1 Pendências e lista por pessoa.
  - `acompanhantes-data.ts`: `companionMissing` e `holderMissing`, espelhando `companionCheckInProblem` e `holderCheckInProblem` do backend.
  - `CheckInPessoas.tsx`: linha por pessoa, uma aberta por vez, salvar titular (`PUT /api/client/:id`) e acompanhante (`PUT /api/reservations/:id`).
  - `ReservationDrawer.tsx`: lista fora da edição; "Iniciar hospedagem" com pendência abre a primeira pessoa; erros do check-in abrem a pessoa certa; `?aba=hospedes` abre a lista em vez da edição; o Hoje manda o erro do titular para a reserva, não para o cadastro.
  - Verificar:
    - `acompanhantes-data.test.mjs` com as pendências;
    - `npm run lint` e `npm run test:reservation`;
    - navegador: reserva confirmada com titular sem CEP e acompanhantes incompletos (conferido pelo usuário em 19/12).

## 2. Fechamento

- [ ] 2.1 `openspec-verify` com `verification.md` aprovado.
