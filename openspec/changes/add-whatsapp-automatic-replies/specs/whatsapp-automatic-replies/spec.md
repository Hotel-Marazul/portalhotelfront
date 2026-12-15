## ADDED Requirements

### Requirement: Mensagens automáticas não contam como resposta

O gerente SHALL manter na configuração do WhatsApp uma lista de textos de mensagens automáticas. Uma mensagem enviada pelo celular do hotel cujo texto, ignorando espaços e quebras de linha nas pontas e repetidos, for igual a um da lista MUST ser marcada como automática; ela MUST NOT tirar a conversa de "aguardando", zerar os não lidos, contar como primeira resposta nem bloquear o envio da recepção. A conversa SHALL mostrá-la com a etiqueta "Automática". Só o gerente MUST poder ver e alterar a lista.

#### Scenario: Saudação automática
- **WHEN** o hóspede manda "Oi" e o WhatsApp Business envia uma saudação cadastrada
- **THEN** a conversa continua aguardando resposta e a saudação aparece como "Automática"

#### Scenario: Resposta humana pelo celular
- **WHEN** a recepção responde "Certo" pelo celular
- **THEN** a conversa sai de "aguardando", como antes

#### Scenario: Espaços diferentes
- **WHEN** a saudação chega com uma quebra de linha a mais que o texto cadastrado
- **THEN** ela é reconhecida como automática

#### Scenario: Cadastro de texto novo
- **WHEN** o gerente cadastra um texto
- **THEN** mensagens antigas iguais ganham a etiqueta e nenhuma conversa muda de estado

#### Scenario: Recepção na configuração
- **WHEN** a recepção tenta ler ou alterar a lista
- **THEN** recebe 403

### Requirement: Sugestão pedida pela recepção

A recepção SHALL poder pedir uma sugestão em qualquer conversa com mensagem do hóspede, inclusive já respondida, pelo botão "Gerar sugestão". O pedido MUST respeitar o limite diário e a IA desligada.

#### Scenario: Conversa já respondida
- **WHEN** a recepção clica em "Gerar sugestão" numa conversa que não está aguardando
- **THEN** a IA relê a conversa e sugere uma resposta para a última mensagem do hóspede

#### Scenario: IA indisponível
- **WHEN** a IA está desligada ou no limite do dia
- **THEN** o botão mostra o motivo e nada é gerado
