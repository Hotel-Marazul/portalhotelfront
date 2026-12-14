## ADDED Requirements

### Requirement: Colchão extra

A reserva SHALL aceitar até 2 pessoas acima da capacidade do quarto. Cada pessoa além da tarifa do quarto MUST ser cobrada como hóspede adicional pela regra de idade. A nova reserva MUST indicar quantos colchões o quarto escolhido precisa. A consulta de disponibilidade da IA do WhatsApp MUST continuar respeitando a capacidade do quarto.

#### Scenario: Cinco pessoas em quarto para quatro
- **WHEN** a recepção monta uma reserva de 5 pessoas
- **THEN** os quartos para 4 aparecem na lista com "+1 colchão" e a reserva é criada, com o quinto hóspede cobrado como adicional

#### Scenario: Acima do limite
- **WHEN** a recepção tenta reservar 7 pessoas num quarto para 4
- **THEN** o quarto não aparece na lista e o backend responde 400

#### Scenario: IA do WhatsApp
- **WHEN** a IA consulta disponibilidade para 5 pessoas
- **THEN** quartos para 4 não entram na resposta
