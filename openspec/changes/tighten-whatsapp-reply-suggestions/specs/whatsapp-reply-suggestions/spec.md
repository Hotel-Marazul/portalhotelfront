## ADDED Requirements

### Requirement: Sugestão curta e direta

A sugestão SHALL ter no máximo 200 caracteres no total, contando os trechos a completar. Quando o texto gerado passar desse limite, o serviço de IA SHALL cortá-lo no fim da última frase que couber. Um trecho a completar MUST NOT ser cortado ao meio. A sugestão MUST NOT repetir as datas nem a composição do grupo informadas pelo hóspede, exceto para dizer de forma curta a que período um preço se refere. O tom SHALL ser cordial e formal, sem emoji e sem assinatura.

#### Scenario: Texto do modelo acima do limite

- **WHEN** o modelo devolve uma sugestão de 320 caracteres com três frases e um trecho a completar no fim
- **THEN** a sugestão mostrada tem no máximo 200 caracteres e termina no fim de uma frase
- **AND** o trecho a completar aparece inteiro ou não aparece

#### Scenario: Hóspede pergunta se tem vaga sem dizer quantas pessoas

- **WHEN** o hóspede pergunta "Tem vaga de 20 a 22/11?" e não informou quantas pessoas
- **THEN** a sugestão pergunta quantas pessoas serão, sem repetir as datas

### Requirement: Orçamento com no máximo duas opções

Quando os fatos trouxerem preços para mais de duas combinações de categoria e regime, a sugestão SHALL mostrar no máximo duas, cada uma com o total do período, e SHALL perguntar qual o hóspede prefere. Entram as combinações que o hóspede citou; se ele não citou nenhuma, as duas de menor total. Todo valor em reais continua sujeito à regra "Só fatos verificados".

#### Scenario: Quatro categorias e dois regimes disponíveis

- **WHEN** o hóspede pede valores e os fatos trazem 4 categorias com só café e meia pensão
- **THEN** a sugestão mostra os dois menores totais e pergunta qual opção ele prefere

#### Scenario: Hóspede cita a categoria

- **WHEN** o hóspede pergunta o valor do Luxo e os fatos trazem Luxo com só café e com meia pensão
- **THEN** a sugestão mostra os dois totais do Luxo e não cita outras categorias

### Requirement: Saudação pelo nome só no início do atendimento

A sugestão SHALL começar com saudação pelo nome do hóspede ("Olá, Fulano!") somente quando o hotel ainda não tiver respondido nenhuma mensagem do histórico enviado ao serviço de IA. Quando o hotel já tiver respondido, a sugestão SHALL ir direto ao assunto.

#### Scenario: Conversa já respondida pelo hotel

- **WHEN** o histórico tem uma mensagem do hotel e o hóspede manda "E para 3 pessoas?"
- **THEN** a sugestão não começa com "Olá, Fulano!"

#### Scenario: Primeiro contato

- **WHEN** o hóspede manda a primeira mensagem e o hotel ainda não respondeu
- **THEN** a sugestão pode começar com "Olá, Fulano!"
