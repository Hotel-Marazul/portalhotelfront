## ADDED Requirements

### Requirement: Leitura das decisões atuais de reserva
O sistema SHALL exibir escolhas explícitas vigentes do cliente e os dados
recebidos para reserva, preservando a decisão humana sobre o quarto.

#### Scenario: Cadastro com o nome da reserva
- **WHEN** a recepção abre Cadastrar hóspede pela conversa
- **THEN** o formulário usa o nome informado para a reserva e o telefone do contato
- **AND** sem nome da reserva o campo fica vazio, sem usar o nome do WhatsApp
- **AND** o polling não sobrescreve as edições no formulário aberto
- **AND** o cadastro só é salvo após o envio do formulário pela recepção

#### Scenario: Categoria e alimentação escolhidas
- **WHEN** o cliente pede Super Luxo com café da manhã
- **THEN** a leitura mostra essa categoria e alimentação
- **AND** as cotações exibidas ficam limitadas a essas escolhas

#### Scenario: Alteração da escolha
- **WHEN** o cliente substitui explicitamente Super Luxo por Luxo
- **THEN** a nova leitura usa Luxo e deixa de tratar Super Luxo como definido

#### Scenario: Escolha ainda indefinida
- **WHEN** o hotel oferece categorias ou o cliente compara duas opções
- **THEN** nenhuma categoria é apresentada como escolhida sem aceite claro

#### Scenario: Identificação recebida
- **WHEN** a conversa informa nome da reserva, cidade e CPF rotulado
- **THEN** o painel destaca nome, cidade e CPF mascarado
- **AND** o CPF é validado localmente sem envio ao modelo
- **AND** nenhum cadastro ou vínculo é criado automaticamente

#### Scenario: Categoria sem disponibilidade
- **WHEN** a categoria escolhida não tem quartos livres no período
- **THEN** a leitura informa zero quartos livres nessa categoria
- **AND** não substitui silenciosamente a escolha por outra categoria
