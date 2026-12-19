## ADDED Requirements

### Requirement: Pendências do check-in por pessoa
Na reserva aberta fora da edição, a aba Hóspedes SHALL listar o titular e cada acompanhante numa linha, com os dados que faltam para o check-in ou a indicação de completo. Só uma pessoa SHALL ficar aberta por vez. A recepção SHALL poder completar ali o CEP ou país do titular e a identificação de um acompanhante, salvando só aquela pessoa, sem sair da reserva.

Antes do check-in, "Iniciar hospedagem" com dado faltando SHALL abrir a primeira pessoa incompleta em vez de pedir a transição. O backend SHALL continuar sendo quem decide o check-in.

#### Scenario: Titular só com nome e telefone
- **WHEN** a recepção abre a aba Hóspedes de uma reserva confirmada cujo titular não tem CEP
- **THEN** a linha do titular mostra "falta: CEP" e, aberta, permite informar o CEP ou o país sem sair da reserva

#### Scenario: Vários acompanhantes incompletos
- **WHEN** dois acompanhantes estão sem nascimento ou documento
- **THEN** o topo da lista mostra quantos dados faltam e cada linha mostra o que falta daquela pessoa

#### Scenario: Check-in com pendência
- **WHEN** a recepção clica em "Iniciar hospedagem" com algum dado faltando
- **THEN** a aba Hóspedes abre na primeira pessoa incompleta e a reserva continua confirmada

#### Scenario: Completar só a identificação
- **WHEN** a recepção salva nascimento e documento de um acompanhante sem mudar a idade
- **THEN** o total da reserva continua o mesmo
