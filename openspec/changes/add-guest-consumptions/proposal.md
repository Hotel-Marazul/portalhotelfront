## Why

O hotel vende bebidas ao hóspede (água e Coca-Cola), e hoje esse consumo é anotado no papel e somado à mão no check-out. O portal não tem onde lançar consumo, então o saldo da reserva não mostra o que o hóspede deve de verdade.

## What Changes

- **Itens de consumo:** uma área nova em Tarifas, onde o Gerente e o Administrador cadastram nome e preço, editam, desativam e reativam. Nada é apagado.
  - Começa com três itens: Água mineral 500 ml (R$ 5,00), Coca-Cola lata 350 ml (R$ 7,00) e Coca-Cola 600 ml (R$ 10,00).
- **Lançar consumo:** a recepção (e quem está acima) escolhe o item e a quantidade na reserva. O lançamento guarda o nome e o preço do momento, então mudar o preço depois não altera o que já foi lançado.
  - Só com a reserva **Hospedada** (`EmAndamento`) ou **Concluída**. Pendente, confirmada ou cancelada recusa.
- **Conta da reserva:** o saldo passa a ser diárias (`total_price`) + consumos − pagamentos.
  - Passam a contar os consumos: o limite de pagamento, o "a receber" e o "vencido" da Gestão e o "a receber" do Financeiro.
  - A receita, a diária média e o RevPAR da Gestão continuam só com as diárias.
- **Cancelar lançamento:** qualquer perfil cancela com motivo. O lançamento fica guardado como cancelado, com quem e quando, e sai do saldo.
- **Registro:** lançamento e cancelamento entram no histórico da reserva (`reservation_events`). Criar um item ou mudar o preço de um item entra no Histórico do Administrador (`audit_events`), com o antes e o depois.
- **Telas:**
  - aba nova **Consumos** na reserva aberta, com a lista, o total e o botão "Lançar consumo";
  - no **Hoje**, um botão "Consumo" em cada hóspede hospedado, que abre o lançamento;
  - na aba Pagamentos, o saldo separado em diárias, consumos e pago.

Fora do escopo:
- estoque (entrada, baixa e aviso de falta);
- comanda separada da reserva;
- consumo antes do check-in;
- desconto em consumo;
- categorias de item, foto e código de barras.

## Capabilities

### New Capabilities

- `guest-consumptions`: itens de consumo, lançamento e cancelamento na reserva, e o consumo na conta da reserva.

### Modified Capabilities

(nenhuma)

## Impact

- **Backend:**
  - `db/`: schema novo com `consumption_items` e `reservation_consumptions`, a view `reservation_consumption_totals` e os três itens iniciais, chamado no `init.ts`;
  - módulo novo `modules/consumptions`;
  - saldo da reserva em `reservations.routes.ts` (detalhe e limite do pagamento), `management.queries.ts` (`balances`) e `finance.service.ts` (a receber);
  - `modules/audit/audit.types.ts`: ação nova `consumption_item_changed`.
- **Frontend:** `components/reservations/ReservationDrawer.tsx` (aba Consumos e saldo separado), Hoje (`components/today/`), Tarifas (`app/categoria/page.tsx`) e `components/consumos/`.
- **Testes:** `tests/integration/guest-consumptions.test.ts`, mais `reservation-payments.test.ts`, `management-metrics.test.ts`, `financial-overview.test.ts` e `security-matrix.test.ts`.
- **Produção:** nenhuma variável nova. A primeira subida cria os três itens.
