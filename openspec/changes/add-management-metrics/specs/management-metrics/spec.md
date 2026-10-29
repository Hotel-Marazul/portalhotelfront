## Purpose

Dar ao gerente (`admin`) os números de gestão do hotel por mês: receita das noites, ocupação, diária média, RevPAR, a receber, números por categoria, ocupação já reservada, meta, alertas e exportação, todos na tela Gestão.

## ADDED Requirements

### Requirement: Receita das noites do mês
A Gestão SHALL atribuir a receita de cada reserva não cancelada às suas noites civis no fuso do hotel, com `total_price ÷ noites` por noite. Uma reserva sem noite civil SHALL contar inteira no dia da entrada. Noites até hoje SHALL contar como realizado e noites depois de hoje como já reservado.

#### Scenario: Reserva que atravessa o mês
- **WHEN** uma reserva confirmada de R$ 900 vai de 30/out a 2/nov
- **THEN** outubro recebe R$ 600 (30 e 31/out) e novembro recebe R$ 300 (1/nov)

#### Scenario: Cancelada não entra
- **WHEN** uma reserva com noites em outubro é cancelada
- **THEN** a receita, as quarto-noites e o a receber de outubro não incluem essa reserva

#### Scenario: Realizado e já reservado
- **WHEN** hoje é 27/out e há noites vendidas nos dias 26 e 28/out
- **THEN** a noite de 26/out aparece como realizado e a de 28/out como já reservado

### Requirement: Indicadores do mês
A Gestão SHALL mostrar, para o mês escolhido, receita, ocupação (quarto-noites vendidas ÷ quartos operacionais × dias), diária média (receita ÷ quarto-noites vendidas), RevPAR (receita ÷ quartos operacionais × dias) e a receber (saldo das reservas não canceladas com noite no mês), com o vencido dentro dele. No mês atual, os indicadores SHALL contar só as noites até hoje e comparar com os meses anteriores até o mesmo dia; o cabeçalho SHALL mostrar os dias passados e o fechamento previsto (realizado + já reservado).

#### Scenario: Diária média e RevPAR
- **WHEN** o mês tem 30 dias, 10 quartos operacionais, 150 quarto-noites vendidas e R$ 60.000 de receita
- **THEN** a ocupação é 50%, a diária média é R$ 400 e o RevPAR é R$ 200

#### Scenario: Mês atual até hoje
- **WHEN** hoje é 27/out, há R$ 96.400 em noites de 1 a 27/out e R$ 15.400 em noites de 28 a 31/out
- **THEN** a receita mostra R$ 96.400, comparada com as noites de 1 a 27/set, e o cabeçalho mostra "27 de 31 dias · fechamento previsto em R$ 111,8 mil"

#### Scenario: Mês passado
- **WHEN** o gerente abre um mês já encerrado
- **THEN** não aparece "fechamento previsto" e toda a receita é realizado

#### Scenario: Mês sem nenhuma noite vendida
- **WHEN** o mês escolhido não tem noites vendidas
- **THEN** receita e ocupação aparecem como zero, e diária média e RevPAR não aparecem

### Requirement: Comparações
A receita, a diária média e o RevPAR SHALL comparar com o mês anterior. A comparação com o mesmo mês do ano anterior SHALL aparecer só quando esse mês tem ao menos uma noite vendida. A ocupação SHALL comparar com o ano anterior quando existir e, sem ele, com o mês anterior.

#### Scenario: Sem ano anterior
- **WHEN** não há noites vendidas em outubro do ano anterior
- **THEN** o gráfico não tem a linha do ano anterior e a ocupação compara com setembro

#### Scenario: Com ano anterior
- **WHEN** outubro do ano anterior teve 64% de ocupação e este outubro tem 68%
- **THEN** a nota da ocupação mostra "+4 pp vs <ano anterior>" e o gráfico tem a linha do ano anterior por dia

### Requirement: Receita por dia
A Gestão SHALL mostrar um gráfico com uma barra por dia do mês, separando realizado de já reservado, mais a linha do ano anterior (quando houver) e a linha da meta diária (quando houver).

#### Scenario: Barras do mês atual
- **WHEN** hoje é 27/out
- **THEN** as barras de 1 a 27/out são de realizado e as de 28 a 31/out são de já reservado

### Requirement: Meta de receita mensal
O gerente SHALL poder gravar, trocar e remover a meta de receita de um mês na Gestão. A meta diária SHALL ser a meta mensal ÷ dias do mês. Sem meta, a linha da meta MUST NOT aparecer.

#### Scenario: Gravar meta
- **WHEN** o gerente grava R$ 105.000 para outubro
- **THEN** a legenda mostra "Meta R$ 3.387" e a linha aparece nesse valor

#### Scenario: Sem meta
- **WHEN** novembro não tem meta
- **THEN** o gráfico de novembro não tem linha de meta e a legenda mostra "Definir meta"

#### Scenario: Meta inválida
- **WHEN** a meta enviada é zero, negativa ou não numérica
- **THEN** a API responde 400 e nada é gravado

### Requirement: Números por categoria
A Gestão SHALL mostrar, por categoria com quartos operacionais, o número de quartos, a ocupação, a diária média com a diferença em reais contra o mês anterior, o RevPAR e a receita, com uma barra proporcional à maior receita. "Ajustar tarifas" SHALL levar à tela Tarifas.

#### Scenario: Diária sem mês anterior
- **WHEN** a categoria não teve noites vendidas no mês anterior
- **THEN** a linha mostra a diária média sem a diferença

### Requirement: Já reservado nas próximas 5 semanas
A Gestão SHALL mostrar os 35 dias a partir de hoje, cada um com a ocupação já reservada e uma de quatro faixas (abaixo de 50%, de 50% a 64%, de 65% a 80%, acima de 80%), mais a média do período. Esse bloco MUST NOT mudar com o mês escolhido.

#### Scenario: Faixas
- **WHEN** um dia tem 82% e outro tem 48% reservados
- **THEN** o primeiro fica na faixa mais escura e o segundo na mais clara

#### Scenario: Navegar de mês
- **WHEN** o gerente vai para o mês anterior
- **THEN** o calendário continua começando hoje

### Requirement: Merece sua atenção
A Gestão SHALL mostrar, na ordem abaixo, só os alertas cuja condição vale agora:
1. **Próximo mês fraco:** a ocupação já reservada do próximo mês está abaixo da do mesmo mês do ano anterior ou, sem ano anterior, abaixo de 50%. Leva a Tarifas.
2. **Saldo vencido:** soma do saldo de reservas não canceladas com check-out já passado, com o número de reservas e o check-out mais antigo. Mostra as reservas, cada uma abrindo a reserva.
3. **Diária de categoria caiu:** a categoria com a maior queda de diária média do mês atual contra o mês anterior, quando a queda é de pelo menos R$ 20, com quantas reservas dela no mês têm desconto ou preço manual.
4. **Tarifa sazonal chegando:** a tarifa de categoria ativa mais próxima com início nos próximos 60 dias, com o percentual de quarto-noites já vendidas no seu período.

Sem nenhum alerta, o bloco SHALL dizer que não há nada fora do normal. Nenhum alerta MUST mostrar etiqueta de IA.

#### Scenario: Próximo mês abaixo de 50%
- **WHEN** novembro tem 38% de ocupação reservada e não há novembro do ano anterior
- **THEN** aparece "Novembro abaixo de 50%" com 38%, com link para Tarifas

#### Scenario: Próximo mês abaixo do ano anterior
- **WHEN** novembro tem 40% reservados e novembro do ano anterior fechou em 52%
- **THEN** aparece "Novembro 12 pp abaixo de <ano anterior>" com "−12 pp"

#### Scenario: Saldo vencido
- **WHEN** uma reserva confirmada tem R$ 800 de saldo e o check-out foi ontem
- **THEN** o alerta inclui R$ 800, conta essa reserva e lista um link para ela

#### Scenario: Queda pequena não alerta
- **WHEN** a diária do Luxo caiu R$ 15 contra o mês anterior
- **THEN** o alerta de diária não aparece para o Luxo

#### Scenario: Tarifa sazonal
- **WHEN** uma categoria ativa tem `rate_valid_from` daqui a 47 dias
- **THEN** aparece "Tarifa sazonal começa <data>", com o nome do catálogo de tarifas quando houver e o percentual de noites já vendidas das categorias dessa tarifa

### Requirement: Navegação de mês
A Gestão SHALL abrir no mês atual e permitir ir para trás até o mês da primeira reserva e para frente até 12 meses depois do atual. O mês escolhido SHALL ficar na URL. A API MUST responder 400 para um mês fora desse intervalo ou mal formado.

#### Scenario: Limite para frente
- **WHEN** o gerente está 12 meses à frente do mês atual
- **THEN** a seta para frente fica desabilitada

#### Scenario: Mês pela URL
- **WHEN** o gerente abre `/gestao?mes=2026-09`
- **THEN** a tela mostra setembro de 2026

### Requirement: Exportação em CSV
O botão Exportar SHALL baixar um CSV do mês escolhido, que abre no Excel em pt-BR (separador `;`, vírgula decimal, UTF-8 com BOM), com um bloco por dia (data, realizado, já reservado, quarto-noites, ocupação) e um bloco por categoria (categoria, quartos, ocupação, diária média, RevPAR, receita).

#### Scenario: Exportar outubro
- **WHEN** o gerente está em outubro de 2026 e clica em Exportar
- **THEN** baixa `gestao-2026-10.csv`, com 31 linhas de dia e uma linha por categoria

### Requirement: Acesso só do gerente
Todas as rotas de gestão MUST responder 403 para quem não é `admin` e 401 sem sessão. A recepção MUST ser levada ao Hoje ao abrir `/gestao`, sem chamar nenhuma rota de gestão.

#### Scenario: Recepção
- **WHEN** um `receptionist` chama `GET /api/management/month`
- **THEN** a resposta é 403

#### Scenario: Recepção abre a tela
- **WHEN** um `receptionist` abre `/gestao`
- **THEN** vai para o Hoje e nenhuma rota `/api/management/*` é chamada

### Requirement: Tela sem rolagem
A Gestão SHALL caber em 1440×900 sem rolar a página e sem rolagem horizontal. No celular, os blocos SHALL empilhar.

#### Scenario: Desktop
- **WHEN** a Gestão é aberta em 1440×900 com quatro categorias e quatro alertas
- **THEN** a página não rola
