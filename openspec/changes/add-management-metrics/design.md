## Context

A Gestão (`app/gestao/page.tsx`) usa `revenue-summary` e `counter-summary.taxaOcupacaoMes`. A `revenue-summary` soma o `total_price` inteiro no mês do check-in. A ocupação já é calculada em quarto-noites civis no fuso do hotel (`HOTEL_TIMEZONE`): uma noite conta quando `check_in::date <= dia < check_out::date`, só para reservas que bloqueiam o quarto (`BLOCKING_RESERVATION_STATUSES`) e quartos fora de manutenção.

Dados que já existem e servem: `reservations.discount_amount` e `price_source = 'manual'` (descontos), `categories.rate_valid_from/rate_valid_until` (tarifa sazonal), `reservation_payments` com reversões (saldo). Dados que não existem: meta e qualquer reserva de 2025 no banco atual.

## Goals / Non-Goals

**Goals:**
- Uma única definição de "receita do período" para a Gestão inteira: por noite.
- Rotas pequenas e separadas por bloco da tela, para um bloco com erro não derrubar os outros.

**Non-Goals:**
- Mudar `revenue-summary`, `counter-summary` ou o `/dashboard`.
- Materializar métricas em tabela ou cache no banco. O hotel tem 28 quartos e o cálculo é feito na hora.

## Decisions

### Receita por noite
Cada noite da reserva recebe `total_price ÷ noites civis`. A reserva de 30/out a 2/nov tem 3 noites: 2/3 do total vão para outubro e 1/3 para novembro. Reserva sem noite civil (entrada e saída no mesmo dia) conta inteira no dia da entrada, como uma noite. Canceladas ficam fora. Noite com data até hoje é **realizado**; depois de hoje é **já reservado**.

Alternativa descartada: o mês do check-in, como na `revenue-summary`. Isso cria picos nos dias de chegada e distorce a diária média e o RevPAR.

### Fórmulas
| Número | Conta |
|---|---|
| Ocupação | quarto-noites vendidas ÷ (quartos operacionais × dias do mês) |
| Diária média | receita ÷ quarto-noites vendidas |
| RevPAR | receita ÷ (quartos operacionais × dias do mês) |
| A receber | soma do saldo (`total_price` − pagamentos líquidos de reversão) das reservas não canceladas com alguma noite no mês |
| Vencido | parte do saldo de reservas não canceladas cujo check-out já passou |

No mês atual, todos os indicadores (inclusive por categoria) param em hoje: as contas usam os dias 1 a hoje, e o mês anterior e o ano anterior são cortados no mesmo dia. O fechamento previsto é a receita do mês inteiro. Meses passados e futuros contam inteiros. Decisão do usuário em 2026-10-29: o KPI mostra o "até agora", como no canvas.

"Quartos operacionais" usa o estado atual (ativos e fora de manutenção), igual ao `counter-summary`. Por categoria, as mesmas contas, só com os quartos da categoria.

### Comparações
- Mês anterior: sempre que tiver ao menos uma noite vendida. A nota do KPI ("+8,4% vs set") e o delta da diária por categoria vêm daí.
- Ano anterior: só quando o mesmo mês do ano passado tem ao menos uma noite vendida. Sem isso, a resposta traz `previousYear: null` e a tela não mostra a linha nem a nota. A ocupação compara com o ano anterior quando ele existe e, sem ele, com o mês anterior.

### Rotas
Todas com `requireRole("admin")`, em `modules/management/management.routes.ts`, com o padrão kebab-case:

| Rota | Entrega |
|---|---|
| `GET /api/management/month?month=YYYY-MM` | KPIs, série por dia (realizado, já reservado, ano anterior), por categoria, meta, `firstMonth` e se é o mês atual (dias passados e fechamento previsto) |
| `GET /api/management/booked-ahead` | 35 dias a partir de hoje, com a ocupação reservada de cada dia e a média |
| `GET /api/management/attention` | os alertas que valem agora, já na ordem do canvas |
| `PUT /api/management/goals/:month` | grava ou remove (`amount: null`) a meta do mês |
| `GET /api/management/export?month=YYYY-MM` | CSV |

`month` fora do intervalo (antes de `firstMonth` ou além de 12 meses à frente) responde 400. Os SQL ficam em `management.queries.ts`. As contas de rateio e de faixa ficam em funções puras testadas por unidade.

### Meta
Tabela `management_revenue_goals (month DATE PRIMARY KEY, amount NUMERIC(12,2) CHECK (amount > 0), updated_by UUID, updated_at TIMESTAMPTZ)`. `month` é sempre o dia 1. A meta diária é `amount ÷ dias do mês`, calculada na resposta e arredondada a reais na tela. A gravação é de uma linha só, sem transação de várias tabelas.

### Alertas
| Alerta | Quando aparece | Valor | Leva a |
|---|---|---|---|
| Próximo mês fraco | ocupação já reservada do próximo mês abaixo da do mesmo mês do ano anterior (fechado); sem ano anterior, abaixo de 50% | diferença em pp, ou a ocupação | `/categoria` |
| Saldo vencido | existe vencido | soma, número de reservas e check-out mais antigo | lista das reservas no próprio painel, cada uma para `/reservas?reserva=<id>` |
| Diária de categoria caiu | diária média do mês atual de uma categoria ao menos R$ 20 abaixo da do mês anterior; mostra a maior queda | queda em reais e quantas reservas da categoria no mês têm desconto ou preço manual | `/categoria` |
| Tarifa sazonal chegando | `rate_valid_from` de uma categoria ativa nos próximos 60 dias; mostra a mais próxima | percentual de quarto-noites já vendidas entre `rate_valid_from` e `rate_valid_until` (ou 30 dias, sem fim) | `/categoria` |

Os limites (R$ 20, 60 dias, 50%) ficam como constantes no módulo.

### CSV
Separador `;`, BOM UTF-8 e valores com vírgula decimal, para abrir direto no Excel em pt-BR. Primeiro vem um bloco por dia (data, realizado, já reservado, quarto-noites, ocupação), depois uma linha vazia e um bloco por categoria (categoria, quartos, ocupação, diária média, RevPAR, receita). O nome do arquivo é `gestao-AAAA-MM.csv`.

### Tela
- O mês vai na URL (`/gestao?mes=2026-10`). Sem parâmetro, vale o mês atual. As setas ficam no lugar do seletor do canvas.
- Cada bloco carrega e falha sozinho, com o mesmo `indicatorState` do Hoje. Indicador sem dado não aparece como zero.
- O gráfico e o calendário seguem os tokens e as quatro cores teal do canvas. O layout cabe em 1440×900 sem rolar. No celular, os blocos empilham.
- A meta é editada clicando em "Meta" na legenda do gráfico (ou em "Definir meta", quando não há), num campo em linha.

## Risks / Trade-offs

- [Quartos operacionais pelo estado atual distorcem meses passados se um quarto entrou ou saiu de manutenção] → Mesma regra do `counter-summary`, para os números baterem entre as telas. Histórico de manutenção fica para depois.
- [Rateio por noite difere da `revenue-summary`, e os totais do mês podem não bater com o `/dashboard`] → A Gestão diz "receita das noites do mês" no título do KPI. O `/dashboard` continua dizendo "entrada no mês".
- [Cálculo na hora fica lento com muito histórico] → O mês consulta só as reservas que cruzam o intervalo. Com 28 quartos, o volume é pequeno. Se crescer, índice em `(check_in_date, check_out_date)`.

## Migration Plan

O schema é aditivo (`CREATE TABLE IF NOT EXISTS`) e roda no `init.ts` como os outros. Para reverter, basta tirar as rotas e a tela antiga volta a funcionar. A tabela de metas pode ficar no banco sem efeito.
