## ADDED Requirements

### Requirement: Orçamento detalhado na sugestão

A sugestão de resposta com preço SHALL trazer, para até 2 opções (as duas mais baratas; se o hóspede citou uma categoria, ela primeiro e a mais barata de outra categoria com vaga como alternativa), a diária base (casal ou solteiro), cada adicional com a idade ou "adulto adicional", a diária total e por último o total das diárias do período, e terminar perguntando qual opção o hóspede prefere. O orçamento SHALL vir em blocos separados por linha em branco, um por opção, com o título (categoria e regime) e o total em negrito do WhatsApp e uma informação por linha (base, cada adicional, diária total, total). Se passar do limite, o corte MUST cair no fim de uma opção inteira. Com 1 ou 2 quartos livres na categoria, a sugestão MUST dizer quantos; com mais, só que há disponibilidade. Todo valor em R$ MUST ser um valor calculado pelo backend (diária base, adicional, diária total ou total); senão a sugestão é descartada. A resposta com preço SHALL ter até 450 caracteres; as demais, até 200.

#### Scenario: Casal com criança e um quarto livre
- **WHEN** o hóspede pede 3 diárias para 2 adultos e uma criança de 11 anos e só há 1 quarto Simples livre
- **THEN** a sugestão diz que há 1 quarto Simples disponível, a diária do casal, o adicional da criança de 11 anos, a diária total e o total das 3 diárias

#### Scenario: Hóspede pede uma categoria
- **WHEN** o hóspede pede "o simples" para 29 a 31/01 e há vaga em outras categorias
- **THEN** a sugestão cota o Simples e mais uma opção de outra categoria com vaga, no mesmo regime

#### Scenario: Orçamento longo demais
- **WHEN** as duas opções passam de 450 caracteres
- **THEN** a sugestão termina no total da primeira opção, sem bloco pela metade

#### Scenario: Valor fora dos fatos
- **WHEN** a sugestão do agente cita um valor em R$ que não está entre os valores calculados
- **THEN** a sugestão é descartada

#### Scenario: Resposta sem preço
- **WHEN** a sugestão não traz preço
- **THEN** ela continua com até 200 caracteres

### Requirement: Tarifa especial por período das festas e fim de semana curto

O gerente SHALL poder cadastrar numa diária especial um período das festas e um limite de diárias para fim de semana. O agente MUST cotar a diária especial quando a entrada está no período das festas (para a estadia inteira) ou, fora dele, quando a estadia tem até o limite de diárias e inclui uma noite de sexta ou sábado; nos demais casos, a tabela padrão. Sem valor da tarifa especial para a categoria e regime, MUST cotar a tabela padrão.

#### Scenario: Fim de semana antes do Natal
- **WHEN** em 15/12 o hóspede pede de 18 a 20/12 (sexta a domingo) e a tarifa "Natal e Ano Novo" tem fim de semana de até 3 diárias
- **THEN** o agente cota a tarifa "Natal e Ano Novo"

#### Scenario: Estadia longa fora das festas
- **WHEN** o hóspede pede 5 diárias em fevereiro
- **THEN** o agente cota a tabela padrão

#### Scenario: Entrada nas festas
- **WHEN** a entrada é 28/12, dentro do período das festas, com 6 diárias
- **THEN** o agente cota a tarifa especial para a estadia inteira

#### Scenario: Meio de semana curto
- **WHEN** fora das festas o hóspede pede de terça a quinta
- **THEN** o agente cota a tabela padrão
