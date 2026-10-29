## ADDED Requirements

### Requirement: Seleção de período
A Gestão SHALL mostrar os números de um período com início e fim (inclusivos), escolhido num calendário com mês e ano trocáveis e com os atalhos Este mês, Mês passado, Últimos 30 dias e Este ano. O padrão SHALL ser o mês atual, e o período SHALL ficar na URL. O início MUST NOT ser anterior ao dia 1 do mês da primeira reserva (nem ao dia 1 do mês atual, se não houver reserva antes), o fim MUST NOT passar de 12 meses à frente de hoje, e o período MUST NOT ter mais de 366 dias; a API MUST responder 400 fora disso ou com datas inválidas.

#### Scenario: Escolher uma quinzena
- **WHEN** o gerente escolhe de 1/out a 15/out de 2026 e aplica
- **THEN** a URL fica `/gestao?de=2026-10-01&ate=2026-10-15` e os números são desses 15 dias

#### Scenario: Trocar o ano
- **WHEN** o gerente troca o ano do calendário para 2025 e escolhe de 1/jan a 31/dez de 2025
- **THEN** a Gestão mostra 2025 inteiro, agrupado por mês

#### Scenario: Atalho
- **WHEN** o gerente clica em "Últimos 30 dias" no dia 29/out
- **THEN** o período vai de 30/set a 29/out

#### Scenario: Fora do limite
- **WHEN** a API recebe um período de 400 dias, ou com início depois do fim
- **THEN** responde 400 e a tela volta ao mês atual

#### Scenario: Link antigo
- **WHEN** o gerente abre `/gestao?mes=2026-09`
- **THEN** a Gestão mostra de 1/set a 30/set de 2026

### Requirement: Indicadores do período
A Gestão SHALL mostrar, para o período, receita, ocupação, diária média, RevPAR e a receber (saldo das reservas não canceladas com noite no período), com o vencido dentro dele. Se o período contém hoje, os indicadores SHALL contar só as noites até hoje, e o cabeçalho SHALL mostrar os dias passados e o fechamento previsto (realizado + já reservado do período inteiro).

#### Scenario: Período que contém hoje
- **WHEN** hoje é 27/out e o período vai de 1/out a 31/out
- **THEN** a receita é a das noites de 1 a 27/out, e o cabeçalho mostra "27 de 31 dias · fechamento previsto em …"

#### Scenario: Período passado
- **WHEN** o período vai de 1/set a 15/set e hoje é 27/out
- **THEN** não aparece fechamento previsto e toda a receita é realizado

#### Scenario: Sem noite vendida
- **WHEN** o período não tem noites vendidas
- **THEN** receita e ocupação aparecem como zero, e diária média e RevPAR não aparecem

## MODIFIED Requirements

### Requirement: Comparações
A receita, a diária média e o RevPAR SHALL comparar com o mesmo número de dias imediatamente antes do início do período, cortado no mesmo número de dias contados; quando o período é um mês inteiro, SHALL comparar com o mês anterior inteiro (com o mesmo corte). A comparação com as mesmas datas do ano anterior SHALL aparecer só quando elas têm ao menos uma noite vendida. A ocupação SHALL comparar com o ano anterior quando existir e, sem ele, com o período anterior.

#### Scenario: Período anterior
- **WHEN** o período vai de 1/out a 15/out
- **THEN** a nota da receita compara com as noites de 16/set a 30/set

#### Scenario: Mês inteiro
- **WHEN** o período é outubro inteiro
- **THEN** a nota da receita compara com setembro e diz "vs set"

#### Scenario: Sem ano anterior
- **WHEN** não há noites vendidas nas mesmas datas do ano anterior
- **THEN** o gráfico não tem a linha do ano anterior e a ocupação compara com o período anterior

#### Scenario: Com ano anterior
- **WHEN** as mesmas datas do ano anterior tiveram 64% de ocupação e o período tem 68%
- **THEN** a nota da ocupação mostra "+4 pp vs <ano anterior>" e o gráfico tem a linha do ano anterior por grupo

### Requirement: Receita por dia
A Gestão SHALL mostrar um gráfico de barras da receita das noites do período, agrupado por dia até 62 dias, por semana (blocos de 7 dias a partir do início) até 186 dias e por mês acima disso. Cada barra SHALL separar realizado de já reservado. O gráfico SHALL mostrar a referência do ano anterior por grupo (quando houver) e a meta (quando houver), e o título SHALL dizer o agrupamento.

#### Scenario: Mês atual por dia
- **WHEN** hoje é 27/out e o período é outubro
- **THEN** há 31 barras; as de 1 a 27/out são de realizado e as de 28 a 31/out são de já reservado

#### Scenario: Trimestre por semana
- **WHEN** o período vai de 1/ago a 31/out (92 dias)
- **THEN** o título é "Receita por semana" e há 14 barras, a última com 1 dia

#### Scenario: Ano por mês
- **WHEN** o período é o ano de 2026
- **THEN** o título é "Receita por mês" e há 12 barras

### Requirement: Meta de receita mensal
O gerente SHALL poder gravar, trocar e remover a meta de receita de um mês, na Gestão, quando o período é exatamente aquele mês. A meta de um dia SHALL ser a meta do seu mês ÷ dias do mês, e a de um grupo ou do período SHALL ser a soma dos seus dias. Se algum mês tocado pelo período não tem meta, a meta MUST NOT aparecer.

#### Scenario: Gravar meta
- **WHEN** o período é outubro e o gerente grava R$ 105.000
- **THEN** a legenda mostra "Meta R$ 3.387" e a linha aparece nesse valor

#### Scenario: Período que cruza meses
- **WHEN** outubro tem meta de R$ 31.000, novembro de R$ 30.000, e o período vai de 25/out a 5/nov
- **THEN** a meta do período é R$ 12.000 (7 dias × R$ 1.000 + 5 dias × R$ 1.000)

#### Scenario: Mês sem meta no período
- **WHEN** o período vai de 25/out a 5/nov e novembro não tem meta
- **THEN** o gráfico não mostra meta

#### Scenario: Edição só em mês inteiro
- **WHEN** o período é uma quinzena
- **THEN** a legenda não oferece "Definir meta"

#### Scenario: Meta inválida
- **WHEN** a meta enviada é zero, negativa ou não numérica
- **THEN** a API responde 400 e nada é gravado

### Requirement: Números por categoria
A Gestão SHALL mostrar, por categoria com quartos operacionais, o número de quartos e, para o período, a ocupação, a diária média com a diferença em reais contra o período anterior, o RevPAR e a receita, com uma barra proporcional à maior receita. "Ajustar tarifas" SHALL levar à tela Tarifas.

#### Scenario: Diária sem período anterior
- **WHEN** a categoria não teve noites vendidas no período anterior
- **THEN** a linha mostra a diária média sem a diferença

### Requirement: Exportação em CSV
O botão Exportar SHALL baixar um CSV do período escolhido, que abre no Excel em pt-BR (separador `;`, vírgula decimal, UTF-8 com BOM), com um bloco por dia (data, realizado, já reservado, quarto-noites, ocupação) e um bloco por categoria (categoria, quartos, ocupação, diária média, RevPAR, receita).

#### Scenario: Exportar uma quinzena
- **WHEN** o período vai de 1/out a 15/out de 2026 e o gerente clica em Exportar
- **THEN** baixa `gestao-2026-10-01-a-2026-10-15.csv`, com 15 linhas de dia e uma linha por categoria

## REMOVED Requirements

### Requirement: Indicadores do mês
**Reason**: Os indicadores passam a valer para qualquer período, e não só para um mês.
**Migration**: Ver "Indicadores do período"; o mês atual continua sendo o padrão.

### Requirement: Navegação de mês
**Reason**: As setas de mês dão lugar ao seletor de período com início e fim.
**Migration**: Ver "Seleção de período"; links com `?mes=` continuam abrindo o mês inteiro.
