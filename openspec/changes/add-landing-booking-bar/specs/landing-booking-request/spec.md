## ADDED Requirements

### Requirement: Pedido de estadia pela barra de datas
A landing SHALL oferecer, na abertura, uma barra com entrada, saída, adultos e crianças, e SHALL pedir a idade de cada criança. Criança é quem tem até 11 anos; quem tem 12 ou mais conta como adulto, como na tarifa da temporada. Ao enviar, a barra SHALL abrir `https://wa.me/5551982180262` com uma mensagem que traz as duas datas no formato dd/mm/aaaa, o número de noites, os adultos e as crianças com as idades.

#### Scenario: Família com uma criança
- **WHEN** o visitante escolhe entrada 10/01/2027, saída 15/01/2027, 2 adultos e 1 criança de 4 anos, e envia
- **THEN** o WhatsApp abre com "10/01/2027", "15/01/2027", "5 noites", "2 adultos" e "1 criança (4 anos)"

#### Scenario: Idades oferecidas
- **WHEN** o visitante escolhe a idade de uma criança
- **THEN** as opções vão de "Menos de 1 ano" a "11 anos", e o campo de adultos indica "12 anos ou mais"

#### Scenario: Criança sem idade
- **WHEN** o visitante adiciona uma criança e não escolhe a idade
- **THEN** a barra não envia e indica o campo de idade que falta

### Requirement: Datas válidas
A barra SHALL aceitar qualquer data a partir de hoje e SHALL exigir que a saída seja depois da entrada. A barra MUST NOT restringir as datas à temporada cadastrada.

#### Scenario: Saída antes da entrada
- **WHEN** a saída é igual ou anterior à entrada
- **THEN** a barra não envia e mostra o motivo junto às datas

#### Scenario: Data fora da temporada
- **WHEN** o visitante escolhe datas em julho
- **THEN** a barra envia normalmente

#### Scenario: Data passada
- **WHEN** o visitante abre o calendário
- **THEN** os dias anteriores a hoje não podem ser escolhidos

### Requirement: Grupo maior que um quarto
Quando o total de pessoas passar de 4, a mensagem SHALL avisar que o grupo pode precisar de mais de um quarto. A barra MUST NOT impedir o envio por causa da lotação.

#### Scenario: Seis pessoas
- **WHEN** o visitante envia com 4 adultos e 2 crianças
- **THEN** a mensagem diz que são 6 pessoas e que pode ser preciso mais de um quarto

### Requirement: Acomodação leva o pedido
O botão de consulta de cada acomodação SHALL incluir o nome da acomodação e, quando a barra tiver datas válidas, as datas e os hóspedes escolhidos.

#### Scenario: Datas escolhidas antes
- **WHEN** o visitante já escolheu datas e hóspedes válidos e toca em "Consultar o Luxo"
- **THEN** a mensagem traz "Luxo", as datas e os hóspedes

#### Scenario: Nada escolhido
- **WHEN** o visitante não preencheu a barra e toca em "Consultar o Luxo"
- **THEN** a mensagem é a mesma de antes desta change, com o nome da acomodação
