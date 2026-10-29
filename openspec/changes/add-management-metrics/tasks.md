## 1. Backend

- [x] 1.1 `db/management-goals-schema.ts` com `management_revenue_goals`, chamado no `init.ts`. Verificar: o backend sobe duas vezes seguidas sem erro e a tabela existe.
- [x] 1.2 `modules/management/` com as funções puras de rateio por noite, faixas de ocupação e fórmulas (ocupação, diária média, RevPAR). Verificar: testes de unidade `management-metrics.test.ts` (reserva que atravessa o mês, entrada e saída no mesmo dia, mês sem noites) passam em `npm test`.
- [ ] 1.3 `GET /api/management/month` (KPIs, série por dia, por categoria, mês anterior, ano anterior só com dado, meta, `firstMonth`), registrado em `routes/index.ts` com `requireRole("admin")`. Verificar: `tests/integration/management-metrics.test.ts` cobre rateio, cancelada fora, comparação sem e com ano anterior, mês fora do intervalo com 400, recepção com 403.
- [ ] 1.4 `PUT /api/management/goals/:month` com Zod (gravar, trocar, remover com `null`). Verificar: teste de integração da meta (R$ 105.000 em outubro dá meta diária 3.387,10; zero ou negativo dá 400).
- [ ] 1.5 `GET /api/management/booked-ahead` (35 dias a partir de hoje e média). Verificar: teste de integração com o primeiro dia igual a hoje e as taxas por dia.
- [ ] 1.6 `GET /api/management/attention` com os quatro alertas e os limites como constantes. Verificar: teste de integração de cada alerta aparecendo e não aparecendo (queda de R$ 15 não alerta; próximo mês com 38% e sem ano anterior alerta).
- [ ] 1.7 `GET /api/management/export` em CSV. Verificar: teste de integração com o BOM, o separador `;`, 31 linhas de dia em outubro e o nome `gestao-2026-10.csv`.

## 2. Gestão no frontend

- [ ] 2.1 `components/gestao/gestao-data.ts`: tipos das respostas, faixas do calendário, escala do gráfico, textos das comparações e limites da navegação de mês. Verificar: `frontend/tests/gestao-data.test.mjs` passa em `npm run test:reservation`.
- [ ] 2.2 Cabeçalho com o mês e as setas (mês na URL, limites), "X de Y dias · fechamento previsto" no mês atual, Exportar, barra do assistente e os cinco KPIs. Verificar: as setas param no primeiro mês e em 12 meses à frente, e cada KPI some quando falta o dado.
- [ ] 2.3 "Receita por dia" com realizado, já reservado, ano anterior e meta, e a edição da meta na legenda. Verificar: no mês atual, as barras futuras ficam claras; gravar a meta mostra a linha e a legenda; remover a meta faz a linha sumir.
- [ ] 2.4 Tabela "Por categoria" com a barra de receita e "Ajustar tarifas" para `/categoria`. Verificar: a diferença da diária some quando a categoria não tem mês anterior.
- [ ] 2.5 "Já reservado · 5 semanas" com as quatro faixas, a legenda e a média. Verificar: o calendário não muda ao trocar de mês e o primeiro dia é hoje, marcado.
- [ ] 2.6 "Merece sua atenção" com os alertas, a lista das reservas vencidas abrindo `/reservas?reserva=<id>` e o estado sem alertas. Verificar: com dados simulados, cada alerta aparece com o link certo.
- [ ] 2.7 Remover da Gestão o que a tela nova substitui (`OccupancyBars` e o uso de `revenue-summary`/`counter-summary`) e manter o redirecionamento da recepção sem chamar `/api/management/*`. Verificar: `npm run lint` limpo e, como recepção, nenhuma chamada de gestão na aba de rede.

## 3. Verificação

- [ ] 3.1 Conferir a tela contra `Gestao.dc.html` em 1440×900 (sem rolagem) e no celular (blocos empilhados), com o backend real e um mês com reservas simuladas no banco de teste. Registrar `.mente/dominio/` com "receita das noites", "já reservado" e "vencido".
