## Purpose

Lançar na reserva o que o hóspede consumiu, com os itens e preços mantidos pela gerência, e fazer a conta da reserva incluir esse consumo.

## ADDED Requirements

### Requirement: Itens de consumo
O `admin` e o `platform_admin` SHALL poder cadastrar itens de consumo com nome e preço maior que zero, alterar o nome e o preço, e desativar e reativar itens. O nome SHALL ser único sem diferenciar maiúsculas de minúsculas. Itens SHALL NOT ser apagados. A recepção SHALL ver só os itens ativos e SHALL NOT cadastrar nem alterar itens. Criar um item e mudar o preço SHALL gerar um registro no histórico de acessos e mudanças, com o antes e o depois. Sem nenhum item cadastrado, a inicialização SHALL criar Água mineral 500 ml a R$ 5,00, Coca-Cola lata 350 ml a R$ 7,00 e Coca-Cola 600 ml a R$ 10,00.

#### Scenario: Itens iniciais
- **WHEN** o sistema sobe com a tabela de itens vazia
- **THEN** existem os três itens com os preços combinados
- **AND** se o Gerente desativar um deles, a subida seguinte não o recria

#### Scenario: Recepção tenta mudar preço
- **WHEN** um `receptionist` chama `PUT /api/consumption-items/:id`
- **THEN** a resposta é 403 e o preço não muda

#### Scenario: Mudança de preço
- **WHEN** o Gerente muda o preço da Coca-Cola lata de R$ 7,00 para R$ 8,00
- **THEN** o histórico mostra o item, o preço antigo e o novo

### Requirement: Lançar consumo na reserva
Todos os perfis SHALL poder lançar consumo numa reserva `EmAndamento` ou `Concluída`, escolhendo um item ativo e uma quantidade de 1 a 99. O lançamento SHALL guardar o nome e o preço do item naquele momento e o valor (preço × quantidade). Uma reserva `Pendente`, `Confirmada` ou `Cancelada` SHALL recusar o lançamento com 409. Um lançamento repetido com a mesma chave de idempotência SHALL NOT duplicar. O lançamento SHALL entrar no histórico da reserva.

#### Scenario: Duas latas
- **WHEN** a recepção lança 2 Coca-Cola lata a R$ 7,00 numa reserva hospedada
- **THEN** a resposta é 201, o lançamento vale R$ 14,00 e o saldo da reserva sobe R$ 14,00

#### Scenario: Preço congelado
- **WHEN** o preço da lata muda de R$ 7,00 para R$ 8,00 depois de um lançamento
- **THEN** o lançamento antigo continua em R$ 7,00 e o próximo sai a R$ 8,00

#### Scenario: Reserva antes do check-in
- **WHEN** a recepção tenta lançar consumo numa reserva `Confirmada`
- **THEN** a resposta é 409 e nada é lançado

#### Scenario: Item desativado
- **WHEN** um item é desativado
- **THEN** ele some da lista de lançamento, um lançamento com ele responde 400 e os lançamentos antigos continuam

#### Scenario: Duplo clique
- **WHEN** o mesmo lançamento chega duas vezes com a mesma chave de idempotência
- **THEN** só um lançamento existe

### Requirement: Cancelar lançamento
Todos os perfis SHALL poder cancelar um lançamento informando o motivo. O lançamento cancelado SHALL sair do saldo e continuar listado, com quem cancelou, quando e o motivo. Cancelar de novo SHALL responder 409. O cancelamento SHALL entrar no histórico da reserva.

#### Scenario: Cancelamento
- **WHEN** a recepção cancela um lançamento de R$ 14,00 com o motivo "lançado no quarto errado"
- **THEN** o saldo da reserva cai R$ 14,00 e o lançamento aparece cancelado com o motivo

### Requirement: Consumo na conta da reserva
A conta da reserva SHALL ser as diárias (`total_price`) mais os consumos não cancelados. O saldo da reserva, o limite do pagamento, o "a receber" e o "vencido" da Gestão e o "a receber" do Financeiro SHALL usar a conta. A receita, a diária média e o RevPAR da Gestão SHALL continuar só com as diárias. O `total_price` SHALL NOT mudar com consumo.

#### Scenario: Pagamento do consumo
- **WHEN** uma reserva de R$ 500,00 em diárias tem R$ 14,00 de consumo e já foram pagos R$ 500,00
- **THEN** o saldo é R$ 14,00
- **AND** um pagamento de R$ 14,00 é aceito e um de R$ 15,00 responde 409

#### Scenario: Gestão
- **WHEN** o Gerente abre a Gestão do mês dessa reserva
- **THEN** a receita conta R$ 500,00 e o "a receber" conta o consumo em aberto
