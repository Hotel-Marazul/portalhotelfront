## ADDED Requirements

### Requirement: Extrato da estadia em PDF
Todos os perfis autenticados SHALL poder baixar o extrato em PDF de uma reserva `EmAndamento` ou `Concluída`. O extrato SHALL conter:
- o nome, o endereço e o telefone do hotel;
- o nome e o CPF completo do titular (quando cadastrado) e os nomes dos acompanhantes;
- o quarto, a categoria, a entrada, a saída e as noites;
- o valor das diárias;
- cada consumo não cancelado, com data, item, quantidade, preço unitário e valor;
- cada pagamento, com data, etapa, forma e valor;
- os totais de diárias, consumos e pago, e o saldo.

O saldo SHALL ser igual ao `balanceDue` do detalhe da reserva no mesmo momento. Consumos cancelados SHALL NOT aparecer nem entrar nos totais. O extrato SHALL NOT conter CPF, documento ou dados de responsável dos acompanhantes. Com consumo, o extrato SHALL trazer o termo de reconhecimento de consumos, com a assinatura válida, a marcação de não assinado com o motivo, ou uma linha em branco para assinar. Uma reserva `Pendente`, `Confirmada` ou `Cancelada` SHALL recusar com 409.

#### Scenario: Baixar o extrato
- **WHEN** a recepção baixa o extrato de uma reserva hospedada com R$ 500,00 de diárias, R$ 14,00 de consumo e R$ 500,00 pagos
- **THEN** o PDF mostra diárias R$ 500,00, consumos R$ 14,00, pago R$ 500,00 e saldo R$ 14,00

#### Scenario: Consumo cancelado fica de fora
- **WHEN** a reserva tem um consumo de R$ 7,00 cancelado e outro de R$ 14,00 ativo
- **THEN** o PDF lista só o de R$ 14,00

#### Scenario: CPF do titular e dos acompanhantes
- **WHEN** o titular tem o CPF 123.456.789-09 e um acompanhante menor tem CPF cadastrado
- **THEN** o PDF mostra 123.456.789-09 completo para o titular e só o nome do acompanhante

#### Scenario: Reserva antes do check-in
- **WHEN** a recepção pede o extrato de uma reserva `Confirmada`
- **THEN** a resposta é 409

### Requirement: Pedido de assinatura do termo
Todos os perfis autenticados SHALL poder pedir a assinatura do termo de consumos numa reserva `EmAndamento` com consumo ativo. O pedido SHALL gerar um link de uso único, que vale 24 horas, e SHALL revogar o pedido pendente anterior da mesma reserva. O link SHALL ser devolvido para a recepção mostrar como QR code e SHALL ser enviado pelo WhatsApp do hotel ao telefone do cadastro, quando o WhatsApp estiver ligado e o cliente tiver telefone. Sem WhatsApp, o pedido SHALL funcionar só com o QR code. O pedido SHALL entrar no histórico da reserva. Reserva sem consumo ativo ou fora de `EmAndamento` SHALL responder 409.

#### Scenario: Pedido com WhatsApp desligado
- **WHEN** a recepção pede a assinatura com o WhatsApp desligado
- **THEN** a resposta traz o link para o QR code e informa que o WhatsApp não foi usado

#### Scenario: Novo pedido revoga o anterior
- **WHEN** a recepção pede a assinatura duas vezes
- **THEN** só o segundo link abre a página

### Requirement: Assinatura pelo celular do hóspede
Quem tiver um link válido SHALL poder, sem login, ver o titular com o CPF completo, o quarto, as datas, os consumos ativos, a conta e o texto do termo, e assinar com o dedo. A assinatura SHALL ser guardada com a data e hora, o IP, o aparelho, o total dos consumos e o hash do conteúdo conferido, e SHALL entrar no histórico da reserva. O link SHALL deixar de valer depois de usado, depois de 24 horas, quando a reserva sair de `EmAndamento`, quando um consumo for lançado ou cancelado depois do pedido, ou quando outro pedido for feito. Todos esses casos SHALL responder com a mesma mensagem de link inválido. A página SHALL NOT mostrar telefone, e-mail nem dados dos acompanhantes.

#### Scenario: Hóspede assina
- **WHEN** o hóspede abre um link válido, assina e confirma
- **THEN** a assinatura fica guardada e a recepção vê a reserva como assinada

#### Scenario: Consumo lançado depois do pedido
- **WHEN** a recepção lança um consumo depois de pedir a assinatura
- **THEN** o link responde como inválido e uma assinatura já feita deixa de valer para o check-out

#### Scenario: Link reaproveitado
- **WHEN** alguém abre de novo um link já assinado
- **THEN** a página mostra que o link não vale mais e nenhum dado da reserva

### Requirement: Termo exigido no check-out com consumo
Concluir uma reserva com consumo ativo SHALL exigir uma assinatura válida ou a marcação de que o hóspede não assinou, com motivo de 3 a 300 caracteres. Sem nenhuma das duas, a conclusão SHALL responder 409 com o código `CONSUMPTIONS_SIGNATURE_REQUIRED`. A marcação SHALL entrar no histórico da reserva e no PDF. Reserva sem consumo ativo SHALL concluir como antes. A conclusão feita pela troca de quarto (dividir estadia) SHALL NOT passar por essa exigência.

#### Scenario: Check-out sem o termo
- **WHEN** a recepção conclui uma reserva com R$ 14,00 de consumo sem assinatura
- **THEN** a resposta é 409 `CONSUMPTIONS_SIGNATURE_REQUIRED` e a reserva continua hospedada

#### Scenario: Hóspede não assinou
- **WHEN** a recepção conclui com o motivo "hóspede saiu antes da recepção abrir"
- **THEN** a reserva é concluída e o PDF mostra "Não assinado: hóspede saiu antes da recepção abrir"

#### Scenario: Sem consumo
- **WHEN** a recepção conclui uma reserva sem consumo
- **THEN** a reserva é concluída sem pedir assinatura

### Requirement: Extrato pelo WhatsApp
Ao concluir o check-out, o sistema SHALL enviar o extrato final em PDF pelo WhatsApp do hotel ao telefone do cadastro. Todos os perfis autenticados SHALL poder reenviar o extrato de uma reserva `EmAndamento` ou `Concluída`. Falha, WhatsApp desligado ou cliente sem telefone SHALL NOT impedir a conclusão: a resposta SHALL informar o resultado do envio e o histórico SHALL registrar o envio ou a falha. O link e o extrato SHALL entrar na conversa do hóspede como mensagens automáticas, sem tirar a conversa de "aguardando" e sem contar como resposta da recepção.

#### Scenario: Check-out envia o extrato
- **WHEN** a recepção conclui uma reserva assinada com o WhatsApp ligado
- **THEN** o hóspede recebe o PDF e a resposta informa o envio

#### Scenario: Evolution fora do ar
- **WHEN** a Evolution não responde no check-out
- **THEN** a reserva é concluída, a resposta informa a falha e o reenvio pelo botão funciona depois

#### Scenario: Conversa aguardando resposta
- **WHEN** o hóspede tem uma pergunta sem resposta e o sistema manda o link de assinatura
- **THEN** a conversa continua aguardando resposta da recepção
