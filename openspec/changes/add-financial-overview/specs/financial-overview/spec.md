## Purpose

Mostrar ao Administrador, por temporada, o dinheiro que entrou das reservas, as despesas do hotel e o que ainda vence, com despesas lançadas à mão e nunca apagadas.

## ADDED Requirements

### Requirement: Financeiro só do Administrador
O Financeiro, as temporadas e as despesas SHALL ser exclusivos do `platform_admin`. Para o `admin` e o `receptionist`, as rotas SHALL responder 403 e o menu SHALL NOT mostrar o item "Financeiro".

#### Scenario: Gerente tenta abrir o Financeiro
- **WHEN** um `admin` chama `GET /api/finance/summary` ou `POST /api/expenses`
- **THEN** a resposta é 403 e nada é gravado

#### Scenario: Menu
- **WHEN** um Gerente ou uma Recepção abre o portal
- **THEN** o menu não mostra "Financeiro"
- **AND** para o Administrador o menu mostra "Financeiro"

### Requirement: Temporadas
O Administrador SHALL poder cadastrar e editar temporadas com nome, início e fim, em que o fim é exclusivo. Duas temporadas SHALL NOT se sobrepor, e o nome SHALL ser único sem diferenciar maiúsculas de minúsculas. Sem temporada escolhida, o resumo SHALL usar a temporada que contém o dia de hoje no fuso do hotel ou, se nenhuma contiver, a mais recente que já começou e, por último, a próxima.

#### Scenario: Temporada sobreposta
- **WHEN** existe "Verão 2026/27" de 2026-12-01 a 2027-03-01 e o Administrador cadastra outra de 2027-02-15 a 2027-04-01
- **THEN** a resposta é 409 com o nome da temporada que já ocupa o período

#### Scenario: Temporadas encostadas
- **WHEN** existe uma temporada até 2027-03-01 e o Administrador cadastra outra que começa em 2027-03-01
- **THEN** a resposta é 201

### Requirement: Despesas
O Administrador SHALL poder lançar uma despesa com fornecedor, categoria da lista fixa, descrição, data da nota, total maior que zero, vencimento e temporada. SHALL poder editar esses campos e marcar ou desmarcar a data de pagamento. Uma edição com versão desatualizada SHALL responder 409. O sistema SHALL NOT apagar despesas: corrigir é editar, e desistir é anular com motivo. A despesa anulada SHALL sair de todas as somas e continuar listada como anulada, sem poder ser editada.

#### Scenario: Despesa lançada
- **WHEN** o Administrador lança uma despesa de R$ 500,00 na categoria Manutenção, com vencimento amanhã
- **THEN** a resposta é 201
- **AND** ela aparece em "a pagar" e soma R$ 500,00 em Manutenção

#### Scenario: Despesa vencida
- **WHEN** o vencimento de uma despesa sem pagamento já passou
- **THEN** ela aparece em "vencidas" e não em "a pagar"

#### Scenario: Despesa paga
- **WHEN** o Administrador marca a data de pagamento de uma despesa
- **THEN** ela sai de "a pagar" ou "vencidas" e entra em despesas pagas e no saldo

#### Scenario: Despesa anulada
- **WHEN** o Administrador anula uma despesa informando o motivo
- **THEN** ela sai de todas as somas e continua na lista como anulada
- **AND** uma edição dela depois disso responde 409

#### Scenario: Edição concorrente
- **WHEN** o Administrador salva uma despesa com uma versão que outro já alterou
- **THEN** a resposta é 409 e a alteração do outro continua

#### Scenario: Categoria fora da lista
- **WHEN** a despesa chega com uma categoria que não está na lista fixa
- **THEN** a resposta é 400

### Requirement: Resumo da temporada
O resumo SHALL trazer, para a temporada escolhida:
- recebido: soma dos pagamentos, com os estornos descontados, das reservas com check-in na temporada, qualquer que seja a data do pagamento, inclusive de reservas canceladas;
- a receber: soma, por reserva não cancelada da temporada, do total menos o pago, nunca abaixo de zero;
- despesas pagas, a pagar e vencidas, contando só as não anuladas;
- saldo: recebido menos despesas pagas;
- o total das despesas não anuladas por categoria;
- os próximos vencimentos ainda sem pagamento, os vencidos primeiro.

#### Scenario: Sinal antes da temporada
- **WHEN** um pagamento de R$ 300,00 foi lançado em outubro para uma reserva com check-in em janeiro, dentro do Verão
- **THEN** o recebido do Verão inclui os R$ 300,00

#### Scenario: Estorno
- **WHEN** um pagamento de R$ 100,00 de uma reserva da temporada recebe um estorno de R$ 40,00
- **THEN** o recebido conta R$ 60,00 desse pagamento

#### Scenario: Reserva fora da temporada
- **WHEN** uma reserva tem check-in fora das datas da temporada
- **THEN** seus pagamentos e seu saldo não entram no resumo dessa temporada

#### Scenario: Saldo
- **WHEN** o recebido é R$ 10.000,00 e as despesas pagas somam R$ 3.500,00
- **THEN** o saldo é R$ 6.500,00

### Requirement: Histórico das despesas e temporadas
Cadastro e edição de temporada, e lançamento, edição, pagamento e anulação de despesa SHALL gerar um registro no histórico de acessos e mudanças, com quem fez, quando, o alvo e o antes e o depois do que mudou. O registro SHALL ser gravado na mesma transação da mudança.

#### Scenario: Anulação no histórico
- **WHEN** o Administrador anula uma despesa
- **THEN** o histórico mostra quem anulou, o fornecedor, o total e o motivo

#### Scenario: Falha ao gravar o registro
- **WHEN** a gravação do registro falha ao lançar ou editar uma despesa
- **THEN** a resposta é erro e a despesa continua como estava
