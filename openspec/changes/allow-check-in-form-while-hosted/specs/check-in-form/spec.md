## ADDED Requirements

### Requirement: Ficha para quem já está hospedado
Todos os perfis autenticados SHALL poder pedir a assinatura da ficha numa reserva `EmAndamento`, em qualquer dia da estadia, com os mesmos dados completos exigidos no check-in. O link SHALL seguir as regras do pedido feito no check-in e SHALL deixar de valer quando a reserva sair de `EmAndamento`. A ficha assinada com o hóspede hospedado SHALL ser a que o PDF mostra, e SHALL ser enviada pelo WhatsApp como no check-in.

A reserva `Concluída` SHALL NOT aceitar pedido de assinatura (409). A ficha SHALL NOT ser exigida no check-out.

#### Scenario: Hóspede que fez check-in antes da ficha existir
- **WHEN** a recepção pede a assinatura da ficha de uma reserva hospedada sem ficha e o titular assina
- **THEN** a ficha fica assinada e o PDF mostra a assinatura

#### Scenario: Hóspede que não quis assinar no check-in
- **WHEN** o check-in foi feito com "Titular não assinou" e depois o titular assina pelo link
- **THEN** o PDF mostra a ficha assinada no lugar de "Não assinado"

#### Scenario: Check-out com link em aberto
- **WHEN** a recepção conclui o check-out com um link da ficha pendente
- **THEN** o link deixa de valer

#### Scenario: Reserva concluída
- **WHEN** a recepção pede a assinatura da ficha de uma reserva concluída
- **THEN** a resposta é 409
