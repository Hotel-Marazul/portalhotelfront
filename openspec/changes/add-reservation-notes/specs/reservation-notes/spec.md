## ADDED Requirements

### Requirement: Observações da reserva

A reserva SHALL ter um campo Observações, texto livre e opcional de até 1000 caracteres, preenchido na criação (inclusive na reserva parcial) e exibido no detalhe da reserva. As observações MUST poder ser editadas em qualquer status, sem alterar preço, datas ou versão da reserva. Cada alteração MUST ser registrada no histórico da reserva com o texto anterior e o novo.

#### Scenario: Reserva criada com observação
- **WHEN** a recepção cria uma reserva com a observação "Pediu berço no quarto"
- **THEN** o detalhe da reserva mostra "Pediu berço no quarto"

#### Scenario: Reserva sem observação
- **WHEN** a recepção cria uma reserva sem observação
- **THEN** a reserva é aceita e o detalhe mostra que não há observações

#### Scenario: Editar observação de reserva concluída
- **WHEN** a recepção altera a observação de uma reserva Concluída
- **THEN** o texto novo é salvo, o total e a versão da reserva não mudam e o histórico registra o texto anterior

#### Scenario: Observação longa demais
- **WHEN** a recepção envia uma observação com mais de 1000 caracteres
- **THEN** o backend responde 400
