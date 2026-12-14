## ADDED Requirements

### Requirement: Disponibilidade pelo assistente
O assistente SHALL responder quais quartos estão livres numa noite ou período, agrupados por categoria, usando a mesma regra de ocupação da Nova reserva, e SHALL oferecer o atalho "Nova reserva" em cada quarto livre.

#### Scenario: Uma noite
- **WHEN** a recepção pergunta "quais quartos tenho disponíveis para 5 de janeiro"
- **THEN** a resposta lista os quartos livres na noite de 05/01 para 06/01, agrupados por categoria, cada um com "Nova reserva"

#### Scenario: Ocupado ou em manutenção não aparece
- **WHEN** um quarto tem reserva Pendente, Confirmada ou Hospedada nessas datas, ou está em manutenção
- **THEN** ele não aparece como livre

#### Scenario: Período sem quarto livre do começo ao fim
- **WHEN** nenhum quarto serve no período todo
- **THEN** o assistente diz isso e mostra os quartos livres em parte das noites, com as noites livres

#### Scenario: Atalho
- **WHEN** a recepção clica "Nova reserva" num quarto do cartão
- **THEN** o modal de nova reserva abre com esse quarto e as datas preenchidos, e nada é gravado até ela salvar

### Requirement: Movimento do dia e busca
O assistente SHALL responder entradas, saídas e hospedados de uma data e SHALL buscar reservas pelo nome do titular, sem mostrar CPF, telefone ou e-mail.

#### Scenario: Movimento
- **WHEN** a recepção pergunta "quem chega amanhã?"
- **THEN** a resposta traz as entradas de amanhã com quarto e pessoas, como na tela Hoje

#### Scenario: Busca
- **WHEN** a recepção pergunta "quando é a reserva da Maria Souza?"
- **THEN** o cartão mostra datas, quarto, status, saldo a pagar e observações da reserva encontrada

### Requirement: Somente leitura e sem preço
O assistente MUST NOT gravar nada nem informar valores de diária ou cotação no texto.

#### Scenario: Pedido de preço
- **WHEN** a recepção pede o preço de um quarto
- **THEN** o assistente diz que não cota e indica a Nova reserva

### Requirement: Autorização das ferramentas
As consultas do agente SHALL exigir a chave do serviço agents e um token de 2 minutos, só de leitura, ligado a uma pergunta em andamento.

#### Scenario: Token vencido ou pergunta encerrada
- **WHEN** o agente chama uma consulta com token vencido, de pergunta já encerrada, com escopo errado ou sem a chave
- **THEN** o backend responde 401 e não devolve dados

#### Scenario: Token das ferramentas como sessão
- **WHEN** alguém usa o token das ferramentas numa rota comum da API
- **THEN** o backend responde 401

### Requirement: Falha da IA
O balão SHALL mostrar uma mensagem de erro quando a IA não responder, sem gravar nada.

#### Scenario: IA fora do ar
- **WHEN** o serviço agents ou a OpenAI falha
- **THEN** o balão mostra "Não foi possível consultar o assistente agora." e a pergunta volta para o campo
