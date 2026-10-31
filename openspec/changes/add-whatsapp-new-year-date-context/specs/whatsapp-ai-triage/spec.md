## ADDED Requirements

### Requirement: Interpretar datas sem mês da temporada de Ano Novo

A triagem MUST usar o timestamp `sentAt` da mensagem recebida relevante, convertido para o fuso do hotel, como referência do ano quando o hóspede omitir mês e ano. Em contexto de nova hospedagem, para mensagem enviada entre outubro e dezembro com o padrão “dia 31 até dia 4/5”, a triagem SHALL reconhecer a próxima virada como entrada em 31 de dezembro do ano de `sentAt` e saída em 4 ou 5 de janeiro do ano seguinte. Datas explicitamente informadas MUST prevalecer. Quando o hóspede apresentar mais de uma saída possível, `checkIn` e `checkOut` MUST permanecer ausentes e `dates` MUST constar em `missingFields`.

#### Scenario: Mensagem enviada em outubro sobre a virada

- **WHEN** uma mensagem recebida em 24/10/2026 pergunta “do dia 31 até dia 4 pode ser? Ou é dia 5?” em uma conversa de reserva
- **THEN** a triagem reconhece as alternativas 31/12/2026–04/01/2027 e 31/12/2026–05/01/2027, mantém as datas estruturadas ausentes e registra que falta confirmar a saída

#### Scenario: Hóspede confirma a proposta do hotel

- **WHEN** o hotel pergunta “31/12 até 5/1. Pode ser?” e a mensagem recebida seguinte diz “Sim, pode ser!”
- **THEN** a triagem usa as mensagens de entrada e saída em ordem cronológica e resolve 31/12/2026–05/01/2027 a partir do pedido recebido em 24/10/2026
- **AND** não registra `dates` como campo faltante

#### Scenario: Meses explícitos

- **WHEN** a mensagem informa mês ou ano para entrada e saída
- **THEN** a triagem usa as datas informadas e não as substitui pela regra de Ano Novo

#### Scenario: Proposta fragmentada anterior às últimas 20 mensagens

- **WHEN** o hotel envia as datas e “Pode ser?” em mensagens consecutivas, o hóspede aceita e há mais de 20 mensagens posteriores sobre outros detalhes da hospedagem
- **THEN** o contexto inclui a proposta e o aceite quando estiverem entre as últimas 100 mensagens e dentro do orçamento de 8.000 caracteres
- **AND** mantém a ordem cronológica e o trecho contínuo, sem juntar mensagens separadas por trechos omitidos
- **AND** a triagem preserva o período aceito quando não houver alteração posterior das datas

#### Scenario: Menção sem contexto de hospedagem

- **WHEN** os números 31 e 4/5 aparecem sem um pedido de hospedagem
- **THEN** a triagem não aplica a inferência de Ano Novo
