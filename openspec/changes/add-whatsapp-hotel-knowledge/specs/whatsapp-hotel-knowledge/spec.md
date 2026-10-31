## Purpose

Manter informações verificadas do hotel para atendimento e sugestões, preservando a separação entre fatos públicos, dados internos e regras operacionais.

## ADDED Requirements

### Requirement: Base persistente com acesso restrito

A Base do hotel SHALL permitir publicação, edição e desativação de fatos somente por admin, com versão, autoria e data. Receptionist SHALL consultar apenas fatos ativos públicos. Edição concorrente MUST ser recusada com 409. A interface SHALL apresentar estados de carregamento, vazio, erro e permissão sem indicadores fictícios.

#### Scenario: Fato interno
- **WHEN** receptionist consulta a base ou tenta obter conteúdo interno por identificador
- **THEN** nenhum valor interno é retornado

#### Scenario: Gravação e recarga
- **WHEN** admin publica um fato e recarrega a página
- **THEN** o valor salvo e a data continuam disponíveis

### Requirement: Fonte operacional preservada

A Base SHALL distinguir conteúdo cadastrado de informações automáticas. Preço, disponibilidade, regras financeiras e status MUST continuar derivados do backend operacional. Exemplos do protótipo MUST NOT ser persistidos como políticas reais.

#### Scenario: Base inicialmente vazia
- **WHEN** a funcionalidade é disponibilizada sem cadastro do gerente
- **THEN** fatos faltantes são indicados e nenhuma política ou chave fictícia é publicada

### Requirement: Contexto autorizado para sugestões

O sistema SHALL fornecer à IA somente fatos públicos ativos dentro de limites explícitos. Conteúdo cadastrado MUST ser tratado como dado não confiável, sem substituir instruções, autorização ou fonte operacional. Uso de resposta rápida MUST funcionar sem IA.

#### Scenario: Instrução maliciosa em fato
- **WHEN** um fato contém uma ordem de ignorar regras ou obter segredos
- **THEN** ela não concede acesso, ferramentas ou permissão e não altera os limites da sugestão

#### Scenario: Fato interno ou desativado
- **WHEN** o backend prepara contexto para uma sugestão ou expansão de modelo
- **THEN** esse conteúdo não é incluído

#### Scenario: Base indisponível
- **WHEN** não é possível carregar o contexto necessário
- **THEN** a falha é informada e nenhum conteúdo obsoleto é usado silenciosamente
