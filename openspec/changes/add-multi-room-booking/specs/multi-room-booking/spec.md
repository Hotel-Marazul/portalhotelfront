## ADDED Requirements

### Requirement: Grupo de quartos

A nova reserva SHALL permitir escolher de 2 a 10 quartos para o mesmo hóspede e o mesmo período, cada um com ocupação, alimentação, tarifa e preço próprios. O sistema MUST criar uma reserva por quarto numa única operação: todas ou nenhuma. As reservas MUST ficar ligadas no mesmo grupo e o detalhe de cada uma MUST mostrar os outros quartos e o total e o saldo do grupo. Pagamento, check-in e cancelamento SHALL continuar por reserva.

#### Scenario: Dois quartos para a mesma família
- **WHEN** a recepção cria, para Maria, de 30/12 a 04/01, o quarto 104 com 2 adultos e diária total de 900 e o quarto 106 com 2 adultos e 1 criança pela tarifa cadastrada
- **THEN** são criadas duas reservas no nome de Maria, ligadas no mesmo grupo, cada uma com o próprio total

#### Scenario: Um quarto indisponível
- **WHEN** um dos quartos escolhidos é reservado por outra pessoa antes de salvar
- **THEN** nenhuma das reservas do grupo é criada e a tela avisa qual quarto ficou indisponível

#### Scenario: Pedido repetido
- **WHEN** o mesmo pedido de grupo chega duas vezes
- **THEN** a segunda resposta devolve as mesmas reservas, sem duplicar
