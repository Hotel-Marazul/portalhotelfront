## 1. Backend

- [x] 1.1 Funções puras em `management-metrics.ts`: validação do período, período anterior, mesmas datas do ano anterior (29/fev → 28/fev), agrupamento dia/semana/mês e meta diária por dia. Verificar: testes de unidade cobrem os limites de 62 e 186 dias, o trimestre com 14 semanas, a meta de 25/out a 5/nov e o 29/fev, e passam em `npm test`.
- [x] 1.2 `GET /api/management/period?from=&to=` no lugar de `month` (corte até hoje, comparações, grupos com realizado e já reservado, meta do período e `goalMonth`, categorias). Verificar: `tests/integration/management-metrics.test.ts` adaptado; mais de 366 dias, início depois do fim ou antes da primeira reserva dão 400; recepção dá 403.
- [x] 1.3 `GET /api/management/export?from=&to=` com o nome `gestao-AAAA-MM-DD-a-AAAA-MM-DD.csv`. Verificar: teste de integração com 15 linhas de dia numa quinzena.

## 2. Frontend

- [x] 2.1 `gestao-data.ts`: leitura de `?de=&ate=` (e do `?mes=` antigo), atalhos, rótulo do período, cabeçalho e títulos do gráfico por agrupamento. Verificar: `frontend/tests/gestao-data.test.mjs` passa em `npm run test:reservation`.
- [x] 2.2 `PeriodPicker`: botão com o período e popover com calendário (setas de mês, seletor de ano, início e fim, dias fora do limite desabilitados), atalhos, Aplicar e Esc. Verificar: no navegador, escolher 1–15/out leva a `/gestao?de=2026-10-01&ate=2026-10-15`, e trocar o ano para 2025 mostra os dias de 2025.
- [ ] 2.3 Gestão ligada à rota `period`: cabeçalho, KPIs, gráfico por grupo (barra empilhada e meta como linha ou traços), tabela e meta editável só em mês inteiro; o Exportar manda o período. Verificar: com dados simulados, um mês, um trimestre e um ano mostram 31, 14 e 12 barras, e `npm run lint` fica limpo.

## 3. Verificação

- [ ] 3.1 Conferir no navegador o mês atual, uma quinzena e um ano sem rolagem na largura de 1440, e rodar o build de produção do frontend. Registrar o que não puder ser visto.
