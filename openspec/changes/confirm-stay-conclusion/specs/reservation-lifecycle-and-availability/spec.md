## ADDED Requirements

### Requirement: Confirmação antes de concluir a hospedagem
O portal SHALL pedir confirmação sempre que alguém clicar em "Concluir hospedagem", com o nome do titular, o quarto e a data do check-out. A conclusão SHALL acontecer só depois da confirmação. Quando o dia de hoje, no fuso do hotel, for anterior ao dia do check-out, a confirmação SHALL destacar a saída antecipada com a data marcada. Quando houver saldo em aberto, a confirmação SHALL mostrar o valor na mesma janela. Com consumo sem o termo assinado, o termo SHALL vir antes da confirmação.

#### Scenario: Concluir sem saldo e sem consumo
- **WHEN** a recepção clica em "Concluir hospedagem" numa reserva paga e sem consumo
- **THEN** abre a confirmação com o nome, o quarto e o check-out, e a reserva continua hospedada até ela confirmar

#### Scenario: Voltar na confirmação
- **WHEN** a recepção fecha a confirmação com "Voltar"
- **THEN** a reserva continua hospedada e nenhum extrato é enviado

#### Scenario: Saída antecipada
- **WHEN** a recepção clica em "Concluir hospedagem" antes do dia do check-out
- **THEN** a confirmação destaca "Saída antecipada" com a data do check-out marcada

#### Scenario: Saldo em aberto
- **WHEN** a reserva tem saldo a receber e a recepção clica em "Concluir hospedagem"
- **THEN** a mesma confirmação mostra o saldo e avisa que ele continua a receber

#### Scenario: Consumo sem termo
- **WHEN** a reserva tem consumo sem o termo assinado
- **THEN** o termo aparece primeiro e, depois dele, a confirmação
