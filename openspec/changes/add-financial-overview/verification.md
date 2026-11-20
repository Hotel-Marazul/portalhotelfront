# Verificação: add-financial-overview

Data: 2026-11-19 · Commit: 5c36bd6

## Resultado
APROVADA COM RESSALVAS. Todos os cenários estão implementados, cobertos por testes que passaram e conferidos no navegador. As ressalvas são de observabilidade e de escopo, não de comportamento.

## Requisitos

| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Financeiro só do Administrador: Gerente tenta abrir | `backend/src/modules/finance/finance.routes.ts` (`requireRole("platform_admin")` em todas) | `financial-overview.test.ts:45`, `:109`, `:144` e `:193` (403 para `admin` e `receptionist`), `security-matrix.test.ts` (todas as rotas novas com Recepção e Gerente = 403) | ✅ |
| Financeiro só do Administrador: menu | `frontend/src/config/navigation.ts` (`roles: ["platform_admin"]`), `frontend/src/app/financeiro/page.tsx` (redireciona os outros) | `frontend/tests/navigation-roles.test.mjs`, `frontend/tests/browser/financeiro.mjs` (Gerente sem o item e mandado para a Gestão) | ✅ |
| Temporadas: sobreposta | `backend/src/db/finance-schema.ts` (`EXCLUDE USING gist`), `backend/src/modules/finance/seasons.service.ts` (`assertFree` e `translateConstraint`) | `financial-overview.test.ts:45` (409 com o nome, e duas gravações simultâneas: uma passa) | ✅ |
| Temporadas: encostadas | idem, com fim exclusivo | `financial-overview.test.ts:45` (201) | ✅ |
| Temporadas: nome único sem caixa e temporada padrão | índice `LOWER(name)`, `defaultSeason` em `seasons.service.ts` | `financial-overview.test.ts:45`, `src/modules/finance/seasons.service.test.ts` | ✅ |
| Despesas: lançada | `backend/src/modules/finance/expenses.service.ts` (`createExpense`) | `financial-overview.test.ts:144` (201, aparece em a pagar), `:226` (soma na categoria), `financeiro.mjs` | ✅ |
| Despesas: vencida | `expenseStatus` e filtros com "hoje" no fuso do hotel | `financial-overview.test.ts:193`, `financeiro.mjs` | ✅ |
| Despesas: paga | `updateExpense` (`paid_on`) | `financial-overview.test.ts:193` e `:226`, `financeiro.mjs` ("Marcar como paga") | ✅ |
| Despesas: anulada | `voidExpense` | `financial-overview.test.ts:193` (sai das somas, edição depois = 409) e `:226`, `financeiro.mjs` | ✅ |
| Despesas: edição concorrente | `version` em `updateExpense` | `financial-overview.test.ts:144` (409 e a alteração do outro continua) | ✅ |
| Despesas: categoria fora da lista | `expenses.schema.ts` e CHECK no banco | `financial-overview.test.ts:144` (400) | ✅ |
| Resumo: sinal antes da temporada | `reservationTotals` em `backend/src/modules/finance/finance.service.ts` | `financial-overview.test.ts:109` | ✅ |
| Resumo: estorno | idem (estorno negativo somado) | `financial-overview.test.ts:109` | ✅ |
| Resumo: reserva fora da temporada | idem (`[início, fim)` no fuso do hotel) | `financial-overview.test.ts:109` (check-in em 01/03 e em 30/11 ficam fora) | ✅ |
| Resumo: saldo | `financeSummary` (centavos) | `financial-overview.test.ts:226` (R$ 6.500,00), `financeiro.mjs` (tela mostra R$ 6.500,00) | ✅ |
| Histórico: anulação | `recordAudit` em `voidExpense` | `financial-overview.test.ts:193`, `financeiro.mjs` (aba Histórico filtrada por "Despesa anulada") | ✅ |
| Histórico: falha ao gravar o registro | `recordAudit` no mesmo `client` | `financial-overview.test.ts:144` (lançar e editar com falha: nada gravado) | ✅ |

## Testes executados
- `cd backend && npm run build` → passou.
- `cd backend && npm test` → passou (125 testes).
- `cd backend && npm run test:integration:db` → passou (47/47 arquivos no banco `portal_hotel_test`).
- `cd frontend && npm run lint` → passou.
- `cd frontend && npm run test:reservation` → passou (170 testes).
- Navegador (Chrome headless, backend na porta 5099 com o banco descartável `portal_hotel_e2e`, frontend em `next start` na 3399): `node tests/browser/financeiro.mjs` → passou em 1440×900 sem rolar a página e em 390 px sem rolagem horizontal.
- `node scripts/openspec-audit.mjs add-financial-overview` → 0 falhas, 0 avisos.

## Ressalvas
- A tela de categorias e o seletor de período não existem, por decisão: as categorias são fixas e o período é a temporada.
- O roteiro de navegador não roda no CI, porque precisa do backend, do frontend e do banco descartável no ar.
- Foto da nota, leitura pela IA, itens e anexos ficam para a `add-expense-capture`.

## Observabilidade
Resultado: OK COM RESSALVAS

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| Temporadas: criar e editar (`backend/src/modules/finance/finance.routes.ts:21` e `:25`) | 409 com o nome da temporada que atrapalha. Erro inesperado vira `unhandled_error` com método e caminho (o id na edição) | Sem dado pessoal | `season_created` e `season_updated` com autor, antes e depois | OK |
| Resumo (`finance.routes.ts:34`) | 404 para temporada inexistente, 400 para id inválido. Erro do banco vira `unhandled_error` | Só valores agregados | — (leitura) | OK |
| Despesas: listar, lançar, editar (`finance.routes.ts:38`, `:43` e `:47`) | 400 com o campo inválido, 409 para versão velha ou despesa anulada. Erro inesperado vira `unhandled_error`, e a transação é desfeita | O errorHandler não loga o corpo | `expense_created` e `expense_updated` (só o que mudou) na mesma transação | OK |
| Anular (`finance.routes.ts:56`) | 409 se já anulada. Erro inesperado vira `unhandled_error` com o id no caminho | Motivo só no Histórico, que só o Administrador lê | `expense_voided` com fornecedor, total e motivo | OK |

- Erro provocado: `cd backend && npx tsx tests/integration/run.ts financial-overview` → `{"event":"unhandled_error","method":"POST","path":"/api/expenses","name":"error","message":"falha simulada do histórico",…}` e `{"event":"unhandled_error","method":"PATCH","path":"/api/expenses/d6f1e6d5-…",…}`. As respostas foram 500, e nem a despesa nova nem a edição ficaram.
- Ressalvas:
  - No `POST /api/expenses` com erro inesperado, o log traz método e caminho, mas não a temporada nem o fornecedor, porque o errorHandler não loga corpo, de propósito. O horário cruza com o Histórico, que não terá registro, porque a transação foi desfeita.
  - Os 409 de negócio (temporada sobreposta, versão velha, despesa anulada) não são logados. A pessoa vê a mensagem, e nada muda no banco.
