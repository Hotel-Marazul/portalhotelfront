## Purpose

Registrar quem entrou no portal e quem fez mudanças sensíveis (usuários, perfis, estornos e preços), e deixar o Administrador consultar esse histórico.

## ADDED Requirements

### Requirement: Registro de login
Cada tentativa de login SHALL gerar um registro com data, IP, navegador resumido e resultado. O registro SHALL trazer o usuário, quando ele existir, ou então o e-mail digitado. O registro SHALL NOT conter senha, hash, token ou cookie. Uma falha ao gravar o registro SHALL NOT impedir o login.

#### Scenario: Senha errada
- **WHEN** alguém erra a senha de um usuário existente
- **THEN** o histórico mostra uma falha de login para esse usuário, com data e IP

#### Scenario: Login certo
- **WHEN** um usuário entra com sucesso
- **THEN** o histórico mostra o login
- **AND** o último acesso dele aparece atualizado na lista de usuários

### Requirement: Registro de mudanças sensíveis
O sistema SHALL gerar um registro sempre que alguém:
- cria um usuário;
- altera nome ou perfil de um usuário;
- desativa ou reativa um usuário;
- redefine a senha de alguém ou troca a própria senha;
- estorna um pagamento;
- muda um preço (diária de categoria, regra de preço por hóspede ou plano tarifário).

O registro SHALL trazer quem fez, quando, o alvo e o valor de antes e de depois do que mudou. O registro SHALL ser gravado junto com a mudança: se um falhar, nenhum dos dois fica.

#### Scenario: Estorno
- **WHEN** um Gerente estorna um pagamento
- **THEN** o histórico mostra o estorno com o autor, a reserva e o valor

#### Scenario: Mudança de diária
- **WHEN** um Gerente muda a diária de casal de uma categoria
- **THEN** o histórico mostra a categoria, o valor antigo e o novo

#### Scenario: Falha ao gravar o registro
- **WHEN** a gravação do registro falha durante uma mudança de perfil
- **THEN** a resposta é erro e o perfil continua como estava

### Requirement: Consulta só pelo Administrador
A consulta ao histórico SHALL ser exclusiva do `platform_admin`. Ela SHALL ser paginada, com no máximo 100 itens por página, e filtrável por tipo, pessoa e período de até 92 dias. Os registros SHALL vir dos mais recentes para os mais antigos.

#### Scenario: Gerente tenta ver o histórico
- **WHEN** um `admin` chama `GET /api/audit-events`
- **THEN** a resposta é 403

#### Scenario: Página grande demais
- **WHEN** o Administrador pede `limit=500`
- **THEN** a resposta é 400 e nenhuma consulta é feita
