## ADDED Requirements

### Requirement: Termo assinado pelo WhatsApp e reenvio do link
Quando o hóspede confirmar a assinatura do termo de consumos, o sistema SHALL mandar o extrato com o termo assinado pelo WhatsApp do hotel ao telefone do cadastro, como mensagem automática. A conclusão do check-out SHALL continuar mandando o extrato final.

Falha no envio SHALL NOT desfazer a assinatura, e o histórico SHALL registrar o envio ou a falha. Todos os perfis autenticados SHALL poder reenviar pelo WhatsApp o link de assinatura pendente da reserva. O reenvio SHALL aceitar só o link do pedido pendente da própria reserva.

#### Scenario: Hóspede assina o termo
- **WHEN** o hóspede assina o termo de consumos com o WhatsApp ligado
- **THEN** o extrato com o termo assinado sai pelo WhatsApp, e no check-out sai o extrato final

#### Scenario: Reenviar o link
- **WHEN** a recepção clica em "Reenviar link pelo WhatsApp" com um pedido pendente
- **THEN** o mesmo link sai de novo como mensagem automática
