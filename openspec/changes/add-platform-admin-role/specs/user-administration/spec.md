## Purpose

Define os três perfis do portal (Administrador, Gerente e Recepção) e como o Administrador cria, altera, desativa e reativa usuários. A sessão de cada pessoa é sempre conferida contra o cadastro atual.

## ADDED Requirements

### Requirement: Três perfis
O sistema SHALL reconhecer os perfis `platform_admin` (Administrador), `admin` (Gerente) e `receptionist` (Recepção). Toda operação permitida ao `admin` SHALL ser permitida também ao `platform_admin`. O valor `manager` SHALL NOT ser aceito.

#### Scenario: Administrador usa o que é do Gerente
- **WHEN** um `platform_admin` chama uma rota restrita ao `admin` (Gestão, edição de tarifa, estorno, regras do WhatsApp)
- **THEN** a resposta não é 403

#### Scenario: Gerente e Recepção não administram usuários
- **WHEN** um `admin` ou um `receptionist` chama `GET /api/users`
- **THEN** a resposta é 403

#### Scenario: Menu por perfil
- **WHEN** um Gerente ou uma Recepção abre o portal
- **THEN** o menu não mostra "Usuários"
- **AND** para o Administrador o menu mostra "Usuários"

### Requirement: Cadastro de usuários pelo Administrador
O `platform_admin` SHALL poder listar os usuários (nome, e-mail, perfil, situação e último acesso) e criar um usuário com nome, e-mail, perfil e senha provisória de pelo menos 12 caracteres. SHALL poder também alterar o nome e o perfil de um usuário. O e-mail SHALL ser único sem diferenciar maiúsculas de minúsculas. Nenhuma resposta SHALL trazer hash de senha.

#### Scenario: Criar uma conta de recepção
- **WHEN** o Administrador cria um usuário com perfil `receptionist`
- **THEN** a resposta é 201
- **AND** depois de trocar a senha provisória, a pessoa entra e vê só o menu da recepção

#### Scenario: E-mail repetido
- **WHEN** o Administrador cria um usuário com um e-mail que já existe, mesmo escrito com outra caixa
- **THEN** a resposta é 409
- **AND** se o usuário existente estiver desativado, a resposta traz `code: "inactive_duplicate"` e o `id` dele

### Requirement: Desativar em vez de apagar
O `platform_admin` SHALL poder desativar e reativar usuários. O sistema SHALL NOT apagar usuários. Um usuário desativado SHALL NOT conseguir entrar e SHALL perder a sessão aberta na próxima requisição.

#### Scenario: Usuário desativado tenta entrar
- **WHEN** um usuário desativado faz login com a senha certa
- **THEN** a resposta é 401, com a mesma mensagem de credencial errada

#### Scenario: Sessão aberta cai
- **WHEN** um usuário com sessão aberta é desativado
- **THEN** a próxima requisição dele responde 401

#### Scenario: Reativar
- **WHEN** o Administrador reativa um usuário
- **THEN** ele volta a entrar com a senha que tinha

### Requirement: Nunca ficar sem Administrador
O sistema SHALL recusar com 409 quando alguém tenta desativar a si mesmo. SHALL recusar também, com 409, rebaixar ou desativar o último `platform_admin` ativo.

#### Scenario: Último Administrador tenta se rebaixar
- **WHEN** o único Administrador ativo muda o próprio perfil para `admin`
- **THEN** a resposta é 409 e ele continua `platform_admin`

#### Scenario: Dois Administradores
- **WHEN** há dois Administradores ativos e um deles rebaixa o outro para `admin`
- **THEN** a resposta é 200

#### Scenario: Desativar a si mesmo
- **WHEN** um Administrador tenta desativar a própria conta
- **THEN** a resposta é 409 e a conta continua ativa

### Requirement: Senha provisória e troca obrigatória
A senha definida pelo Administrador, ao criar um usuário ou ao redefinir a senha, SHALL ser provisória. Enquanto a senha for provisória, o backend SHALL responder 403 com `code: "password_change_required"` a toda rota autenticada, exceto a consulta da sessão, a troca de senha e o logout. Redefinir a senha SHALL encerrar as sessões abertas daquele usuário. A nova senha SHALL ter pelo menos 12 caracteres e ser diferente da atual.

#### Scenario: Primeiro login com senha provisória
- **WHEN** a pessoa entra com a senha provisória e o portal chama `GET /api/reservations`
- **THEN** a resposta é 403 com `password_change_required`
- **AND** a tela leva para a troca de senha

#### Scenario: Depois de trocar a senha
- **WHEN** a pessoa troca a senha provisória por uma nova
- **THEN** ela usa o portal normalmente
- **AND** a senha provisória deixa de funcionar

#### Scenario: Redefinição encerra a sessão
- **WHEN** o Administrador redefine a senha de quem está com sessão aberta
- **THEN** a próxima requisição dessa pessoa responde 401

### Requirement: Perfil vale na hora
Uma mudança de perfil SHALL valer a partir da próxima requisição do usuário, sem novo login.

#### Scenario: Gerente passa a Recepção
- **WHEN** o Administrador muda um `admin` com sessão aberta para `receptionist`
- **THEN** a próxima chamada dele a `/api/management/*` responde 403

### Requirement: Primeiro Administrador
Ao iniciar, se não houver nenhum `platform_admin` ativo e existir um usuário com o e-mail de `BOOTSTRAP_ADMIN_EMAIL`, o sistema SHALL promover esse usuário a `platform_admin`. Com o banco vazio, o usuário do bootstrap SHALL ser criado já como `platform_admin`. A inicialização SHALL NOT rebaixar ninguém nem alterar senhas.

#### Scenario: Banco de produção existente
- **WHEN** o sistema sobe com o gerente do bootstrap gravado como `admin` e nenhum Administrador
- **THEN** esse usuário passa a ser `platform_admin`
- **AND** os outros usuários continuam com o perfil que tinham

#### Scenario: Subir de novo
- **WHEN** o sistema sobe outra vez, com um Administrador ativo
- **THEN** nenhum perfil muda
