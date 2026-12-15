## ADDED Requirements

### Requirement: Estadia do grupo explicada no Resumo

O Resumo de uma reserva com outras no mesmo nome SHALL mostrar cada reserva com datas, diárias, pessoas e a composição do valor. As partes de uma estadia dividida MUST aparecer abaixo da reserva de onde saíram, com a data da divisão e para onde foram as pessoas. A reserva aberta MUST estar destacada. O quadro SHALL mostrar total, pago e saldo da estadia.

#### Scenario: Estadia dividida
- **WHEN** o quarto 123 (26 → 29/12, 4 pessoas) é dividido em 27/12, 2 pessoas ficando no 123 e 2 indo para o 131
- **THEN** o Resumo mostra o 123 de 26 → 27/12 com 4 pessoas e, recuados abaixo, o 123 e o 131 de 27 → 29/12 com 2 pessoas cada e a frase "Em 27/12 a estadia foi dividida: 2 pessoas ficam no 123 e 2 vão para o 131"

#### Scenario: Reserva com consumos
- **WHEN** uma reserva do grupo tem consumos lançados
- **THEN** a linha dela mostra os consumos somados ao valor

### Requirement: Preço da reserva por diária

O Resumo SHALL mostrar a diária base, cada adicional com idade e regra, o valor por diária, as datas com o dia da semana e o total. Quando a conta por hóspede não bater com o total gravado (regra alterada depois, preço manual ou antigo), o Resumo MUST mostrar só a soma dos adicionais.

#### Scenario: Adicionais por hóspede
- **WHEN** a reserva tem casal R$ 450,00 e dois adultos de 18 anos a R$ 120,00
- **THEN** o Resumo mostra cada adulto com R$ 120,00, "R$ 690,00 por diária" e a data com o dia da semana

#### Scenario: Regra alterada depois da reserva
- **WHEN** o preço da regra de idade mudou depois da gravação
- **THEN** o Resumo mostra só o total dos adicionais gravado

#### Scenario: Hóspede sem regra
- **WHEN** um acompanhante pago não tem regra de idade (reserva antiga)
- **THEN** o detalhe abre normalmente, com a soma dos adicionais
