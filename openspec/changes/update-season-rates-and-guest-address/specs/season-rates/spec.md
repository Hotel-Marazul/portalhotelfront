## ADDED Requirements

### Requirement: Preço de solteiro por regime de alimentação

A categoria SHALL ter preço de solteiro com café e preço de solteiro com meia pensão, ambos opcionais e editáveis só pelo `admin`. Na tarifa padrão, a diária de solteiro MUST usar o preço de solteiro do regime escolhido e, se ele estiver vazio, o preço de casal do mesmo regime. A diária de casal MUST continuar igual.

#### Scenario: Solteiro no Simples com meia pensão
- **WHEN** um solteiro reserva o Simples com meia pensão, solteiro meia pensão R$ 300 e casal meia pensão R$ 500
- **THEN** a diária é R$ 300

#### Scenario: Solteiro no Standard com café
- **WHEN** um solteiro reserva o Standard com café, solteiro café R$ 258
- **THEN** a diária é R$ 258

#### Scenario: Categoria sem preço de solteiro
- **WHEN** um solteiro reserva o Luxo com meia pensão e o Luxo não tem preço de solteiro
- **THEN** a diária é a de casal com meia pensão

#### Scenario: Casal não muda
- **WHEN** um casal reserva o Simples com meia pensão, casal meia pensão R$ 500
- **THEN** a diária é R$ 500

### Requirement: Adicional por idade por regime de alimentação

Cada faixa de idade SHALL ter valor com café e valor opcional com meia pensão. Com meia pensão, o adicional MUST usar o valor de meia pensão e, se ele estiver vazio, o valor com café. A regra MUST valer na tarifa padrão e nas tarifas especiais.

#### Scenario: Criança de 4 anos com café
- **WHEN** um casal com uma criança de 4 anos fica 3 noites no Standard com café (casal R$ 430, faixa 3–5 R$ 30 com café, por diária)
- **THEN** o total é R$ 1.380

#### Scenario: Criança de 4 anos com meia pensão
- **WHEN** a mesma reserva é com meia pensão (casal R$ 530, faixa 3–5 R$ 50 com meia pensão)
- **THEN** o total é R$ 1.740

#### Scenario: Bebê não paga
- **WHEN** a reserva tem um bebê de 1 ano na faixa 0–2 com valor zero
- **THEN** o bebê não acrescenta valor

### Requirement: Tarifa de Natal e Ano Novo selecionável

O catálogo de produção SHALL ter a tarifa especial diária "Natal e Ano Novo 2026/2027", de 20/12/2026 com saída até 02/01/2027, com preço para casal e solteiro em café e meia pensão nas quatro categorias.

#### Scenario: Casal no Natal
- **WHEN** um casal reserva o Simples com meia pensão de 24/12 a 26/12 na tarifa Natal e Ano Novo (R$ 550)
- **THEN** o total é R$ 1.100

#### Scenario: Fora do período
- **WHEN** a recepção escolhe a tarifa Natal e Ano Novo para uma saída em 03/01/2027
- **THEN** a reserva é recusada com a explicação de validade, sem trocar para o preço padrão
