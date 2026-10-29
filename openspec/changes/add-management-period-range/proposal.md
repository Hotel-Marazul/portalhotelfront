## Why

O gerente quer olhar a Gestão por qualquer intervalo (uma quinzena, o verão, o ano), e não só mês a mês com setas. Ele pediu um seletor de datas com início e fim, e ano trocável.

## What Changes

- O seletor de mês com setas dá lugar a um seletor de período: o botão com o período abre um calendário de início e fim, com mês e ano trocáveis e os atalhos Este mês, Mês passado, Últimos 30 dias e Este ano. O período vai na URL (`/gestao?de=AAAA-MM-DD&ate=AAAA-MM-DD`). O padrão é o mês atual.
- **BREAKING (interno):** `GET /api/management/month?month=` vira `GET /api/management/period?from=&to=`, e `export` passa a receber `from`/`to`. Só a Gestão usa essas rotas.
- O período vai do dia 1 do mês da primeira reserva até 12 meses à frente de hoje, com no máximo 366 dias.
- O gráfico agrupa sozinho: por dia até 62 dias, por semana até 186 dias, e por mês acima disso.
- Receita, diária média e RevPAR comparam com o mesmo número de dias imediatamente antes. A ocupação e a linha do gráfico comparam com as mesmas datas do ano anterior, quando houver dado.
- A meta continua mensal. A do período é a soma da meta diária de cada dia e só aparece quando todos os meses do período têm meta. Só dá para editar a meta quando o período é um mês inteiro.
- "Já reservado · 5 semanas" e "Merece sua atenção" não mudam.

## Capabilities

### New Capabilities

(nenhuma)

### Modified Capabilities

- `management-metrics`: os números passam a ser de um período escolhido, e não mais de um mês. Muda a navegação, as comparações, o gráfico, a meta, a tabela por categoria e a exportação.

## Impact

- **Depende de** `add-management-metrics`, que precisa ser arquivada antes desta, porque o delta modifica os requisitos que ela cria.
- **Backend:** `modules/management/` (rota `period` no lugar de `month`, agrupamento, período anterior, mesmas datas do ano anterior, meta proporcional, CSV por período). A tabela `management_revenue_goals` não muda.
- **Frontend:** `app/gestao/page.tsx`, `components/gestao/` (seletor de período novo, cabeçalho, gráfico por grupo, meta).
- **Testes:** `tests/integration/management-metrics.test.ts`, `src/modules/management/management-metrics.test.ts` e `frontend/tests/gestao-data.test.mjs`.
