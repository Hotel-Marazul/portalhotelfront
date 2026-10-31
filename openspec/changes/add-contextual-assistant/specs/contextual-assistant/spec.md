## ADDED Requirements

### Requirement: Interface global autenticada
O portal MUST disponibilizar um balão de chat nas telas internas quando habilitado e autenticado, com histórico em memória durante navegação, controles acessíveis e estados de carregamento, erro, vazio e indisponibilidade.

#### Scenario: Navegação e diálogo
- **WHEN** a recepção abre o chat e navega ou abre um detalhe de reserva
- **THEN** o chat preserva o histórico e permanece operável por teclado sem romper a árvore de foco do diálogo

### Requirement: Contexto explícito por pergunta
Cada pergunta MUST vincular tela, filtros e seleção por uma revisão de contexto; o backend MUST validar os dados e reconstruir os fatos.

#### Scenario: Troca de seleção durante resposta
- **WHEN** uma pergunta é enviada sobre A e a pessoa seleciona B antes da resposta
- **THEN** a resposta permanece identificada como referente a A e não substitui o contexto de B

### Requirement: Consultas operacionais limitadas
O backend MUST executar somente operações de leitura permitidas, reutilizar consultas de reservas, limitar resultados e gerar fontes seguras. Agents MUST NOT acessar banco ou backend. Dados pessoais, pagamentos e credenciais MUST NOT entrar no contexto do modelo.

#### Scenario: Reserva selecionada
- **WHEN** a pessoa pede um resumo da reserva selecionada
- **THEN** o backend consulta o registro atual e devolve resposta e fonte vinculadas àquela reserva

#### Scenario: Lista e datas relativas
- **WHEN** a pessoa pergunta pelas chegadas de amanhã
- **THEN** o período é resolvido no fuso do hotel e a consulta paginada informa filtros e eventual truncamento

#### Scenario: Pedido proibido
- **WHEN** o cliente ou modelo propõe SQL, URL, mutação direta ou campo não permitido
- **THEN** a operação é recusada sem executar a proposta

### Requirement: Sessões e disponibilidade
Conversas MUST pertencer à sessão do usuário, expirar, ter limites de quantidade/duração e permitir cancelamento. A flag desligada MUST impedir chamadas ao modelo. Logs MUST conter somente metadados de diagnóstico.

#### Scenario: Conversa de outro usuário
- **WHEN** uma requisição informa a conversa de outro usuário
- **THEN** o backend recusa sem revelar seu conteúdo

#### Scenario: Cancelamento e falha
- **WHEN** a pessoa cancela ou o provedor falha
- **THEN** o backend interrompe as consultas seguintes, devolve erro seguro quando aplicável e registra a classificação da falha sem pergunta ou resposta

### Requirement: Resposta rápida com revisão humana
O assistente SHALL preparar uma prévia editável de resposta rápida mediante pedido explícito de admin. A geração MUST NOT persistir o modelo nem enviar mensagens. A gravação SHALL ocorrer somente após revisão e clique do gerente, pela rota de respostas rápidas já autenticada e autorizada.

#### Scenario: Preparar e cadastrar
- **WHEN** o gerente pede uma resposta rápida com conteúdo suficiente
- **THEN** recebe prévia com atalho, título e texto editáveis
- **AND** nada é gravado até clicar em Salvar resposta rápida

#### Scenario: Papel sem autorização
- **WHEN** receptionist pede cadastro pela IA ou chama a rota de escrita diretamente
- **THEN** o assistente orienta a solicitar um gerente e a API mantém a recusa de escrita

#### Scenario: Informações ausentes
- **WHEN** faltam valores ou políticas necessários ao modelo pedido
- **THEN** a IA solicita esclarecimento e não inventa condições comerciais


### Requirement: Leitura da conversa selecionada no WhatsApp
O assistente SHALL identificar a conversa explicitamente aberta pelo usuário e consultar no backend sua leitura estruturada atual, com fonte navegável. IDs MUST NOT ser extraídos da pergunta pelo modelo. Dados pessoais, pagamentos, valores e mensagens brutas MUST NOT ser enviados nesse contexto. Leitura ausente ou em processamento MUST ser informada, sem alegar consulta ao histórico completo ou confirmação operacional de reserva.

#### Scenario: Pergunta sobre o que foi combinado
- **WHEN** o usuário abre uma conversa e pergunta o que foi planejado
- **THEN** o backend consulta a leitura dessa conversa e a resposta informa datas, hóspedes, pedidos e pendências disponíveis
- **AND** a fonte aponta para a conversa consultada

#### Scenario: Troca de conversa
- **WHEN** o usuário seleciona outra conversa enquanto aguarda a resposta
- **THEN** a resposta anterior mantém o rótulo e a fonte da conversa original
