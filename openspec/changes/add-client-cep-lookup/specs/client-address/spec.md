## ADDED Requirements

### Requirement: CEP preenche o endereço

O cadastro do hóspede SHALL aceitar CEP opcional. Ao informar um CEP válido, o sistema SHALL buscar e preencher rua, bairro, cidade e UF. Para fora do sistema MUST sair apenas o CEP.

#### Scenario: CEP encontrado
- **WHEN** a recepção digita 88010-001
- **THEN** rua, bairro, cidade e UF são preenchidos e o número fica para digitar

#### Scenario: Serviço fora do ar
- **WHEN** ViaCEP e BrasilAPI não respondem
- **THEN** a tela avisa e a recepção preenche à mão

### Requirement: CEP no check-in

O check-in SHALL exigir o CEP do titular, exceto quando ele mora fora do Brasil; nesse caso, o país MUST estar informado.

#### Scenario: Titular sem CEP
- **WHEN** o titular não tem CEP nem a opção "mora fora do Brasil"
- **THEN** o check-in não passa e a mensagem pede o CEP no cadastro

#### Scenario: Hóspede argentino
- **WHEN** o titular mora fora do Brasil, com país Argentina
- **THEN** o check-in passa sem CEP
