## Purpose

Permitir que a recepção reutilize respostas do hotel por atalhos, com dados confiáveis e revisão antes de qualquer envio ao hóspede.

## ADDED Requirements

### Requirement: Gestão de modelos por papel

O sistema SHALL permitir que somente admin crie, edite e desative modelos, com atalho único, corpo em texto simples e versão para evitar perda de edição. Admin e receptionist SHALL consultar modelos ativos; requisições sem login MUST ser recusadas.

#### Scenario: Recepção tenta editar
- **WHEN** receptionist chama diretamente uma rota de escrita de modelo
- **THEN** recebe 403 e nada é alterado

#### Scenario: Edição concorrente
- **WHEN** admin grava uma versão já substituída
- **THEN** recebe 409 e a edição mais recente é preservada

#### Scenario: Atalho duplicado
- **WHEN** admin tenta cadastrar um atalho que já existe após normalização
- **THEN** recebe 409 sem criar outro modelo

### Requirement: Seleção acessível com barra

O campo de resposta SHALL oferecer busca de modelos ao digitar `/`, com seleção por teclado e toque, preservação do rascunho e estados de carregamento, vazio e erro. Selecionar MUST apenas inserir texto para revisão, sem enviar. URLs MUST NOT abrir o seletor.

#### Scenario: Enter seleciona
- **WHEN** o menu está aberto e a pessoa pressiona Enter sobre um modelo
- **THEN** o modelo é selecionado e nenhuma mensagem é enviada

#### Scenario: Preservação de texto
- **WHEN** um atalho é escolhido no meio do rascunho
- **THEN** somente o token é substituído, preservando o restante e o foco

#### Scenario: Fechar e continuar
- **WHEN** a pessoa usa Escape ou ocorre erro ao buscar modelos
- **THEN** o rascunho permanece e é possível continuar escrevendo

### Requirement: Expansão confiável e lacunas

O sistema SHALL expandir somente variáveis autorizadas, com dados atuais e reserva explicitamente selecionada quando necessária. Campos ausentes SHALL ficar destacados e MUST impedir envio enquanto pendentes, também no servidor. Templates MUST NOT executar código, fazer consultas externas ou inventar valores.

#### Scenario: Chave Pix ausente
- **WHEN** um modelo exige uma chave não publicada
- **THEN** a prévia indica a lacuna e o envio continua bloqueado até o preenchimento

#### Scenario: Reserva de outro contato
- **WHEN** a expansão recebe uma reserva não vinculada ao contato da conversa
- **THEN** é recusada sem divulgar os dados dessa reserva

#### Scenario: Nenhuma reserva selecionada
- **WHEN** um modelo usa quarto ou datas sem seleção de reserva
- **THEN** esses campos ficam pendentes, mesmo que haja reservas do contato

### Requirement: Isolamento de rascunhos e compatibilidade

O sistema SHALL manter o fluxo atual de envio humano, conexão e lacunas; resposta atrasada de expansão MUST NOT sobrescrever outro rascunho. Modelos desativados MUST NOT permitir nova expansão.

#### Scenario: Troca de conversa durante expansão
- **WHEN** a pessoa abre outra conversa antes da resposta da expansão
- **THEN** o retorno não altera o texto da conversa aberta

#### Scenario: Modelo desativado
- **WHEN** a pessoa tenta expandir um modelo desativado após a listagem
- **THEN** recebe erro seguro e mantém o rascunho
