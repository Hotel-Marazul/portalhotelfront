## 1. Temporadas

- [x] 1.1 Cadastrar temporadas e abrir a tela Financeiro.
  - Banco: tabela `seasons` com fim exclusivo, `EXCLUDE USING gist` contra sobreposição e nome único sem diferenciar caixa.
  - Backend: módulo `finance` com `GET/POST /api/seasons` e `PATCH /api/seasons/:id`, só para `platform_admin`. O conflito responde 409 com o nome da temporada, inclusive o `23P01` de uma corrida. `season_created` e `season_updated` no histórico, na mesma transação.
  - Frontend: item "Financeiro" no menu só para o Administrador, `/financeiro` com o seletor de temporada e o `Sheet` para cadastrar e editar. Os outros perfis voltam para a tela inicial.
  - Verificar em `tests/integration/financial-overview.test.ts`: sobreposta dá 409, encostada dá 201, Gerente recebe 403. `security-matrix.test.ts` ganha as rotas. `navigation-roles.test.mjs` cobre o menu.

## 2. Recebido da temporada

- [x] 2.1 `GET /api/finance/summary` com recebido e a receber, e a faixa de números da tela.
  - Sem `seasonId`, usa a temporada que contém hoje, depois a mais recente que já começou e, por último, a próxima.
  - Verificar: o sinal de outubro entra no Verão, o estorno desconta, a reserva fora da temporada não entra, a cancelada conta o que ficou pago e não conta saldo a receber.

## 3. Despesas

- [x] 3.1 Lançar e editar despesa.
  - Banco: tabela `expenses` com categoria em lista fixa, `amount > 0`, `version` e os campos de anulação.
  - Backend: `GET /api/expenses` com filtro de situação, `POST /api/expenses` e `PATCH /api/expenses/:id` com controle de versão. `expense_created` e `expense_updated` no histórico, só com os campos que mudaram.
  - Frontend: lista de despesas com filtros e o `Sheet` "Nova despesa"/"Editar", com a temporada atual já preenchida.
  - Verificar: lançada aparece em a pagar, categoria fora da lista dá 400, versão velha dá 409, falha no histórico desfaz.
- [x] 3.2 Pagar e anular.
  - `paidOn` na edição. `POST /api/expenses/:id/void` com motivo grava `expense_voided`, e uma despesa anulada não pode mais ser editada (409).
  - Frontend: ação "Marcar como paga" com a data, "Anular" com motivo num diálogo, e a situação de cada linha (a pagar, vencida, paga, anulada).
  - Verificar: vencida sai de a pagar, paga entra em despesas pagas, anulada sai das somas e editar depois dá 409.
- [ ] 3.3 Despesas no resumo.
  - Despesas pagas, a pagar, vencidas, saldo, por categoria e próximos vencimentos em `GET /api/finance/summary`, e as colunas da direita na tela.
  - Rótulos das ações novas na aba Histórico de `/usuarios`.
  - Verificar: o saldo do cenário (R$ 10.000,00 − R$ 3.500,00) dá R$ 6.500,00, e a anulada não entra. No navegador, 1440×900 sem rolar a página e no celular, com `frontend/tests/browser/financeiro.mjs`.

## 4. Documentação e fechamento

- [ ] 4.1 Registrar o vocabulário e a decisão.
  - `.mente/dominio/reservas-regras-negocio.md`: temporada, recebido da temporada, a receber, despesa, situações e anulação.
  - `.mente/tecnico/arquitetura-decisoes.md`: entrada sobre as tabelas, a sobreposição pelo banco e o recebido pelo check-in.
  - Verificar: `openspec validate add-financial-overview --strict` passa.
- [ ] 4.2 Rodar `openspec-observe` e depois `openspec-verify`, e gravar `verification.md` aprovado.
