## Why

O dono do hotel quer saber, por temporada, quanto entrou, quanto saiu e o que ainda vence. Hoje o portal só mostra receita e saldo das reservas na Gestão, que é do Gerente. As despesas não existem no portal: os boletos ficam no papel. Na reunião de 2026-11-19 ficou decidido que o Financeiro é só do Administrador e olha só a temporada, porque o hotel abre cerca de 90 dias por ano.

## What Changes

- Tela nova **Financeiro** (`/financeiro`), só para o Administrador (`platform_admin`). O Gerente continua com a Gestão, que não muda.
- **Temporadas:** o Administrador cadastra nome, início e fim (ex.: Verão 2026/27, de 01/12/2026 a 01/03/2027). Elas não se sobrepõem, e a tela abre na temporada atual ou, fora dela, na mais recente.
- **Despesas lançadas à mão:** fornecedor, categoria, descrição, data da nota, total, vencimento e temporada. A temporada vem preenchida com a atual e pode ser trocada, então a compra de estoque feita antes de abrir conta para a temporada.
  - Categorias em lista fixa: Alimentos e bebidas, Limpeza e lavanderia, Manutenção, Pessoal, Energia/água/gás, Impostos e taxas e Outros.
  - Cada despesa tem um "pago em", marcado pelo Administrador. A tela separa a pagar, vencidas e pagas.
  - Dá para editar ou anular. A anulada sai das somas, mas fica guardada. Nada é apagado.
- **Números da temporada:**
  - recebido: pagamentos das reservas com check-in na temporada, menos os estornos, qualquer que seja a data do pagamento;
  - a receber: saldo das reservas não canceladas da temporada;
  - despesas pagas, a pagar e vencidas;
  - saldo: recebido menos despesas pagas;
  - despesas por categoria e os próximos vencimentos.
- Temporadas e despesas entram no **Histórico** (`audit_events`) com o antes e o depois, na mesma transação da mudança.

Fora do escopo:
- foto da nota, leitura pela IA, itens da nota e anexo de arquivo. Vão para a `add-expense-capture`, que preenche este mesmo formulário;
- despesas fora de temporada, parcelas, visão anual e rateio de custos fixos;
- exportação;
- apagar temporada ou despesa.

## Capabilities

### New Capabilities

- `financial-overview`: temporadas, despesas lançadas pelo Administrador e o resumo financeiro da temporada.

### Modified Capabilities

(nenhuma)

## Impact

- **Backend:**
  - `db/`: schema novo com as tabelas `seasons` e `expenses`, chamado no `init.ts`;
  - módulo novo `modules/finance`, registrado em `routes/index.ts`;
  - `modules/audit/audit.types.ts`: ações novas.
- **Frontend:**
  - tela nova `/financeiro` e `components/financeiro/`;
  - item "Financeiro" no menu, só para o Administrador;
  - rótulos das ações novas no Histórico de `/usuarios`.
- **Testes:** `tests/integration/financial-overview.test.ts`, `security-matrix.test.ts` e `frontend/tests/financeiro-data.test.mjs`.
- **Produção:** nenhuma variável nova. As tabelas novas nascem vazias.
