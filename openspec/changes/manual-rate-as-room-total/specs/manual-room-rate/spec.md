## ADDED Requirements

### Requirement: Diária manual é o total do quarto

A diária manual SHALL ser o valor por noite do quarto para todos os hóspedes da reserva, sem somar adicionais por idade. Com tarifa especial diária, a diária manual MUST ser aceita e substituir o valor da tarifa. Com pacote, o valor manual MUST ser o total do pacote para o grupo, mantidas as datas fixas e o mínimo de noites. O motivo do ajuste MUST continuar obrigatório.

#### Scenario: Família com tarifa especial e valor da folha
- **WHEN** a recepção escolhe a tarifa "Natal e Ano Novo", 2 adultos e 2 crianças (4 e 8 anos), 3 noites, e digita 900 de diária total com motivo
- **THEN** o total da reserva é 2700 e nenhum adicional por idade é somado

#### Scenario: Reserva sem tarifa especial
- **WHEN** a recepção digita 600 de diária total para 3 adultos, 2 noites, com motivo
- **THEN** o total é 1200

#### Scenario: Pacote com valor manual
- **WHEN** a recepção escolhe um pacote nas datas dele e digita 5000 com motivo
- **THEN** o total da reserva é 5000

#### Scenario: Sem motivo
- **WHEN** a recepção digita a diária total sem motivo
- **THEN** a reserva não é criada e o motivo é pedido
