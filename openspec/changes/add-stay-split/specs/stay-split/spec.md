## ADDED Requirements

### Requirement: Dividir estadia

A recepção e o gerente SHALL poder dividir uma reserva Pendente, Confirmada ou Hospedada a partir de uma data estritamente entre a entrada e a saída. Quem muda (titular e/ou acompanhantes) SHALL ir para outro quarto ou sair do hotel. O sistema MUST, numa única operação (tudo ou nada):
- encurtar a reserva original até a data, com todos os hóspedes, mantendo número, pagamentos e histórico;
- criar uma reserva para quem fica no quarto, da data até a saída original;
- criar uma reserva para quem muda de quarto, nas mesmas datas, quando houver quarto de destino.

O lado sem o titular original MUST ter como titular um dos próprios hóspedes. Cada reserva MUST ser precificada pelo cálculo de sempre, com a tarifa, a versão e a alimentação da original, sem exigir de novo o mínimo de noites. As reservas MUST ficar no mesmo grupo. Reserva de pacote MUST NOT ser dividida.

#### Scenario: Casal muda de quarto
- **WHEN** a recepção divide a reserva do quarto 101, de 26 a 29/12, com 4 adultos, em 27/12, mandando o casal 2 para o quarto 104
- **THEN** a original fica de 26 a 27/12 com 4 adultos (tarifa de casal + 2 adultos adicionais), uma reserva nova fica no 101 de 27 a 29/12 com o casal 1 (tarifa de casal), outra no 104 de 27 a 29/12 com o casal 2 (tarifa de casal, titular um deles), e as três ficam no mesmo grupo

#### Scenario: Quarto de destino ocupado
- **WHEN** o quarto de destino tem reserva no período
- **THEN** nada é gravado e a tela avisa que o quarto está ocupado

#### Scenario: Parte dos hóspedes sai do hotel
- **WHEN** a recepção divide em 27/12 escolhendo "Sai do hotel" para o casal 2
- **THEN** ficam duas reservas: a original de 26 a 27/12 com 4 adultos e a do casal 1 no mesmo quarto de 27 a 29/12

#### Scenario: Diária manual
- **WHEN** a original tem diária manual
- **THEN** cada parte vem com a mesma diária manual, que a recepção pode trocar, com motivo

#### Scenario: Pacote
- **WHEN** a reserva é de pacote
- **THEN** a divisão é recusada

#### Scenario: Pedido repetido
- **WHEN** o mesmo pedido de divisão chega duas vezes
- **THEN** a segunda resposta devolve as mesmas reservas, sem duplicar

### Requirement: Divisão com hóspede na casa

Na reserva Hospedada dividida com data até hoje, a original MUST ficar Concluída e as partes MUST nascer Hospedadas, sem pedir check-in. Com data futura, as partes MUST nascer Confirmadas e, no dia, a ação "Fazer a troca" MUST concluir a original e pôr as partes como Hospedadas numa única operação, sem pedir de novo os dados de check-in.

#### Scenario: Divisão no dia
- **WHEN** a recepção divide hoje uma reserva Hospedada com data de hoje
- **THEN** a original fica Concluída e as partes ficam Hospedadas

#### Scenario: Troca no dia marcado
- **WHEN** chega a data de uma divisão feita antes e a recepção clica em "Fazer a troca"
- **THEN** a original fica Concluída e as partes ficam Hospedadas

### Requirement: Troca não é chegada nem saída

O painel do dia MUST NOT contar as partes de uma divisão como chegada, nem a original dividida como saída.

#### Scenario: Painel no dia da troca
- **WHEN** a recepção abre o painel em 27/12
- **THEN** as partes não aparecem nas chegadas e a original aparece nas saídas com a ação "Fazer a troca"
