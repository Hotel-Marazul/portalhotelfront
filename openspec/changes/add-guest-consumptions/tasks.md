## 1. Itens de consumo

- [x] 1.1 Cadastro dos itens.
  - Banco: `consumption_items`, com nome único sem caixa, preço maior que zero e desativação. Os três itens iniciais só entram com a tabela vazia.
  - Backend: módulo `consumptions` com `GET/POST/PUT /api/consumption-items` e `/deactivate|reactivate`. Escrita só para `admin` (e, por herança, `platform_admin`). `consumption_item_changed` em `audit_events`.
  - Frontend: botão "Itens de consumo" em Tarifas, só para quem gerencia, abrindo um `Sheet` com lista, novo, editar, desativar e reativar. O rótulo da ação nova também vai para o Histórico de `/usuarios`.
  - Verificar em `tests/integration/guest-consumptions.test.ts`: os três itens existem, a recepção recebe 403 ao escrever, a mudança de preço fica no histórico e o item desativado não volta numa nova subida. `security-matrix.test.ts` ganha as rotas.

## 2. Lançamento

- [x] 2.1 Lançar e cancelar consumo na reserva.
  - Banco: `reservation_consumptions` e a view `reservation_consumption_totals`.
  - Backend: `GET/POST /api/reservations/:id/consumptions` e `POST …/:consumptionId/cancel`, com a reserva travada, status `EmAndamento` ou `Concluída`, idempotência e `consumption_added`/`consumption_cancelled` em `reservation_events`.
  - Frontend: aba "Consumos" na reserva aberta, com a lista, o total, "Lançar consumo" e "Cancelar" com motivo.
  - Verificar: duas latas valem R$ 14,00, o preço fica congelado, a reserva confirmada recebe 409, o item desativado recebe 400, o duplo clique não duplica e o cancelado fica listado.

## 3. Conta da reserva

- [ ] 3.1 Saldo com consumo em todos os lugares.
  - `getReservationDetailsByIds` ganha `consumptionsTotal`, e `balanceDue`/`financialException` passam a usar a conta. O limite do pagamento, `balances()` da Gestão e o a receber do Financeiro também.
  - Aba Pagamentos: diárias, consumos, pago e saldo.
  - Verificar: o cenário de R$ 500,00 + R$ 14,00 aceita pagar R$ 14,00 e recusa R$ 15,00. A receita da Gestão não muda, e o a receber da Gestão e do Financeiro inclui o consumo. `reservation-payments`, `management-metrics` e `financial-overview` continuam passando.

## 4. Balcão

- [ ] 4.1 Botão "Consumo" no Hoje.
  - Na aba Hospedados do Hoje, um botão por linha abre o mesmo formulário de lançamento, sem abrir a reserva.
  - Verificar no navegador com `frontend/tests/browser/consumos.mjs`: lançar pelo Hoje e pela reserva, cancelar, conferir o saldo, a recepção sem acesso aos itens, 1440×900 sem rolar a página e o celular.

## 5. Documentação e fechamento

- [ ] 5.1 Registrar o vocabulário e a decisão.
  - `.mente/dominio/reservas-regras-negocio.md`: item de consumo, lançamento, cancelamento e conta da reserva.
  - `.mente/tecnico/arquitetura-decisoes.md`: entrada sobre a view de totais e o `total_price` intocado.
  - Verificar: `openspec validate add-guest-consumptions --strict` passa.
- [ ] 5.2 Rodar `openspec-observe` e depois `openspec-verify`, e gravar `verification.md` aprovado.
