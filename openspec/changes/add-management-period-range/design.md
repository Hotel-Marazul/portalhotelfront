## Context

`add-management-metrics` entregou a Gestão por mês. As contas já são feitas por dia civil: `nightTotalsByDay(stays, from, toExclusive)` reparte a receita pelas noites, e os indicadores do mês atual param em hoje. Esta change troca "mês" por "período `[from, to]`" e reaproveita essas funções.

## Goals / Non-Goals

**Goals:**
- Uma única rota de período que cubra o mês, a quinzena e o ano com as mesmas contas.
- Manter o desenho do canvas: um gráfico de barras, cinco KPIs, a tabela por categoria, sem rolagem em 1440×900.

**Non-Goals:**
- Meta por período livre (continua mensal).
- Mudar "Já reservado · 5 semanas" e "Merece sua atenção".
- Biblioteca de calendário de terceiros.

## Decisions

### Rota
`GET /api/management/period?from=AAAA-MM-DD&to=AAAA-MM-DD`, com `to` inclusivo, como o gerente escolhe no calendário. A rota responde 400 quando:
- alguma data é inválida;
- `from` é maior que `to`;
- `from` é anterior ao dia 1 do mês da primeira reserva;
- `to` passa de 12 meses à frente de hoje;
- o período tem mais de 366 dias.

Os dois parâmetros são opcionais: sem eles, vale o mês atual. A rota `month` sai, porque só a Gestão a usava. `export` recebe os mesmos parâmetros e responde `gestao-AAAA-MM-DD-a-AAAA-MM-DD.csv`.

### Corte até hoje
Se o período contém hoje, os indicadores usam `[from, hoje]`. O fechamento previsto é o período inteiro. As comparações usam o mesmo número de dias contados. Período no passado conta inteiro. Período todo no futuro conta inteiro, como já reservado.

### Comparações
- **Período anterior:** os `n` dias logo antes de `from` (n = dias do período), cortados no mesmo número de dias que o atual.
- **Ano anterior:** as mesmas datas um ano antes; 29/fev vira 28/fev. Existe só se houver alguma noite vendida nelas.
- A ocupação compara com o ano anterior quando existe e, sem ele, com o período anterior, como antes.

### Agrupamento do gráfico
| Dias no período | Grupo | Rótulo |
|---|---|---|
| até 62 | dia | número do dia |
| 63 a 186 | semana: blocos de 7 dias a partir de `from` (o último pode ser menor) | "6 out" |
| 187 a 366 | mês civil cortado no período | "out" |

Cada grupo traz `realized` (noites até hoje), `booked` (noites depois de hoje), `previousYear` e `goal`. A barra empilha realizado e já reservado, para a semana que contém hoje aparecer certa. A escala usa o maior total entre os grupos.

### Meta
- A meta diária de um dia é a meta do mês dele ÷ dias do mês.
- A meta de um grupo é a soma dos seus dias, e a do período é a soma de todos.
- Se algum mês tocado pelo período não tem meta, `goal` vem `null` e nenhuma linha aparece.
- Quando todos os grupos têm a mesma meta (dia a dia dentro de um mês, por exemplo), o gráfico mostra uma linha. Quando variam, mostra um traço por grupo.
- A edição continua em `PUT /goals/:month` e só aparece quando o período é exatamente um mês civil. A resposta traz `goalMonth` nesse caso.

### Seletor de período
Componente próprio, `PeriodPicker`, sem dependência nova. O botão mostra "1 out – 31 out 2026" e abre um popover com:
- um calendário de um mês, com setas de mês e um `<select>` de ano entre o ano da primeira reserva e o ano de hoje + 1;
- o primeiro clique marca o início, o segundo o fim, e um clique antes do início recomeça;
- os atalhos Este mês, Mês passado, Últimos 30 dias e Este ano;
- os dias fora do limite desabilitados;
- "Aplicar", que leva a `/gestao?de=&ate=`, e Esc, que fecha.

O `?mes=` antigo continua aceito na URL e vira o mês inteiro, para não quebrar links.

## Risks / Trade-offs

- [Ano inteiro na hora: 366 dias × reservas] → O volume é pequeno, com 28 quartos. A consulta já filtra pelas reservas que cruzam o intervalo.
- [Semana a partir de `from` em vez de segunda-feira] → Com blocos de 7 dias, a comparação com o período anterior é direta. O rótulo mostra a data de início para não confundir.
- [Arquivo de rotas e teste mudam de contrato] → É o mesmo commit, com o frontend atualizado logo em seguida.

## Migration Plan

Nada no banco. A rota `month` some junto com o frontend que a usa. O `?mes=` antigo é convertido.
