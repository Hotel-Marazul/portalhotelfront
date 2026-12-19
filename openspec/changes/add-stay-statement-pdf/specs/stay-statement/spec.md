## ADDED Requirements

### Requirement: Extrato da estadia em PDF
Todos os perfis autenticados SHALL poder gerar o extrato em PDF de uma reserva `EmAndamento` ou `Concluída`. O extrato SHALL conter:
- o nome do hotel, o endereço e o telefone;
- o nome do hóspede principal e os nomes dos acompanhantes;
- o quarto e a categoria;
- a entrada, a saída e o número de noites;
- o valor das diárias;
- cada consumo não cancelado, com data, item, quantidade, preço unitário e valor;
- cada pagamento, com data, forma e valor;
- os totais de diárias, consumos e pago, e o saldo.

O saldo SHALL ser igual ao `balanceDue` do detalhe da reserva no mesmo momento. Consumos cancelados SHALL NOT aparecer nem entrar nos totais. O extrato SHALL NOT conter CPF, documento ou dados de responsável de acompanhantes. Uma reserva `Pendente`, `Confirmada` ou `Cancelada` SHALL recusar com 409, e uma reserva inexistente com 404.

#### Scenario: Baixar o extrato de reserva hospedada
- **WHEN** a recepção pede o extrato de uma reserva hospedada com R$ 500,00 de diárias, R$ 14,00 de consumo e R$ 500,00 pagos
- **THEN** a resposta é um PDF que mostra diárias R$ 500,00, consumos R$ 14,00, pago R$ 500,00 e saldo R$ 14,00

#### Scenario: Consumo cancelado fica de fora
- **WHEN** a reserva tem um consumo de R$ 7,00 cancelado e outro de R$ 14,00 ativo
- **THEN** o PDF lista só o de R$ 14,00 e o total de consumos é R$ 14,00

#### Scenario: Reserva antes do check-in
- **WHEN** a recepção pede o extrato de uma reserva `Confirmada`
- **THEN** a resposta é 409 e nenhum PDF é gerado

#### Scenario: Sem documentos de acompanhantes
- **WHEN** a reserva tem um acompanhante menor com CPF e responsável cadastrados
- **THEN** o PDF mostra só o nome dele

### Requirement: Enviar o extrato por e-mail
Todos os perfis autenticados SHALL poder enviar o extrato de uma reserva `EmAndamento` ou `Concluída` por e-mail, com o PDF anexado, a partir da conta configurada do hotel. O endereço SHALL vir sugerido com o e-mail do cadastro do cliente e SHALL poder ser trocado só para aquele envio, sem alterar o cadastro. Um envio aceito pelo servidor de e-mail SHALL entrar no histórico da reserva com quem enviou, o endereço e o saldo no momento. Sem a conta de e-mail configurada, o envio SHALL responder 503 com um código próprio. Se o servidor de e-mail recusar, o envio SHALL responder 502 e SHALL NOT entrar no histórico. Em nenhum desses casos o download do PDF SHALL ser afetado. Um endereço inválido SHALL responder 400.

#### Scenario: Envio para outro endereço
- **WHEN** a recepção envia o extrato para `outro@exemplo.com` numa reserva cujo cliente tem `cliente@exemplo.com`
- **THEN** o e-mail sai para `outro@exemplo.com` com o PDF anexado
- **AND** o histórico da reserva mostra "Extrato enviado por e-mail para outro@exemplo.com" com quem enviou
- **AND** o cadastro do cliente continua com `cliente@exemplo.com`

#### Scenario: E-mail não configurado
- **WHEN** a recepção tenta enviar e o backend não tem a conta de e-mail configurada
- **THEN** a resposta é 503 com o código `email_not_configured`, a tela sugere baixar o PDF e o histórico não muda

#### Scenario: Gmail recusa
- **WHEN** o servidor de e-mail recusa a autenticação ou não responde
- **THEN** a resposta é 502 com o código `email_send_failed` e nada entra no histórico

#### Scenario: Reserva cancelada
- **WHEN** alguém tenta enviar o extrato de uma reserva `Cancelada`
- **THEN** a resposta é 409 e nenhum e-mail é enviado
