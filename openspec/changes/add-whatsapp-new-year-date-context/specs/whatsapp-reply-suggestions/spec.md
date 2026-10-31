## ADDED Requirements

### Requirement: Esclarecer a saída de uma estadia de Ano Novo

Quando as mensagens e seus timestamps indicarem que o hóspede está falando da próxima temporada de Ano Novo no padrão “31 até dia 4 ou 5”, a sugestão SHALL nomear o período completo e perguntar qual data de saída ele prefere. A sugestão MUST NOT escolher uma alternativa ambígua, confirmar a reserva ou afirmar preço/disponibilidade sem fatos operacionais correspondentes.

#### Scenario: Hóspede pergunta se sai dia 4 ou 5

- **WHEN** a mensagem foi enviada em 24/10/2026 e pergunta se a estadia é de 31 até 4 ou 5 de janeiro
- **THEN** a sugestão identifica 31/12/2026–04/01/2027 e 31/12/2026–05/01/2027 como alternativas e pergunta qual saída deve considerar
- **AND** não pede novamente as duas datas de forma genérica
- **AND** não afirma que há vaga nem informa preço

#### Scenario: Hóspede aceita a proposta de saída do hotel

- **WHEN** a sugestão é gerada depois que o hotel propõe 31/12 até 5/1 e o hóspede responde afirmativamente
- **THEN** a sugestão mantém o período 31/12/2026–05/01/2027 da leitura atualizada
- **AND** não volta a perguntar se o hóspede confirma essas datas

### Requirement: Reanalisar uma conversa aberta

A recepção MUST poder solicitar uma nova triagem e sugestão para uma conversa autenticada que aguarda resposta. A operação MUST invalidar a sugestão visível da última mensagem recebida na mesma transação que agenda a triagem. Enquanto a triagem estiver pendente ou rodando, o endpoint de sugestão MUST NOT reutilizar a leitura antiga.

#### Scenario: Reanálise substitui uma sugestão salva

- **WHEN** a recepção solicita reanálise de uma conversa aberta com uma sugestão mostrada
- **THEN** a sugestão anterior passa a superseded e a triagem é enfileirada
- **AND** a tela mostra que a análise está em andamento e exibe a nova sugestão depois da leitura atualizada
- **AND** nenhuma mensagem é enviada ao hóspede

#### Scenario: Contexto ampliado da sugestão

- **WHEN** a proposta aceita está além das últimas 20 mensagens, mas dentro das últimas 100 e do orçamento de 8.000 caracteres
- **THEN** triagem e sugestão recebem o mesmo critério de seleção cronológica do histórico
- **AND** a sugestão considera as mensagens consecutivas do hotel como partes da proposta aceita

#### Scenario: Serviço de IA ainda no contrato anterior

- **WHEN** o serviço rejeita o histórico ampliado com HTTP 422 indicando especificamente `messages` com limite de 20 itens
- **THEN** o backend repete a requisição com as últimas 20 mensagens, sem consumir uma segunda cota de uso e dentro do prazo original
- **AND** o histórico ampliado permanece dependente do reinício do serviço atualizado
