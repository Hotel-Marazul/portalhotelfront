## 1. Perfil Administrador

- [x] 1.1 Fazer o Administrador existir e herdar tudo do Gerente.
  - Banco: `platform_admin` no CHECK de `users`, tanto no banco novo quanto no existente, sem disparar `migrateLegacyUserRoles`. O ramo legado dessa função passa a recriar o CHECK com os três valores, e a migração do CHECK novo roda depois dela.
  - Backend: o papel entra em `AuthUser` e no `isRole` do JWT. `requireRole` passa o `platform_admin` onde passa o `admin`, e as checagens em linha usam `canManage`.
  - Frontend: o papel entra em `useCurrentUser`, `navigation.ts` (com `homePathFor`) e no rótulo "Administrador". As ~15 checagens `role === "admin"` passam a usar `canManage`.
  - Bootstrap: cria o `BOOTSTRAP_ADMIN_EMAIL` como `platform_admin` com o banco vazio, e promove esse usuário quando não houver Administrador ativo.
  - Verificar: `security-matrix.test.ts` roda cada rota de `admin` com `platform_admin`. `user-roles.test.ts` cobre a promoção idempotente, garante que o CHECK novo não converte ninguém e tem `platform_admin` no fixture do banco legado. `grep -rn '=== "admin"'` volta vazio fora de `canManage`.

## 2. Sessão conferida no banco

- [x] 2.1 Colunas novas em `users`: `active`, `deactivated_at`, `deactivated_by`, `must_change_password`, `session_version` (inteiro) e `last_login_at`.
  - O JWT passa a levar o claim `ver`. `authMiddleware` lê papel e situação do banco a cada requisição e recusa token cujo `ver` seja diferente de `session_version` (token sem `ver` também é recusado).
  - O login recusa usuário desativado com a mensagem genérica.
  - Verificar em `tests/integration/user-administration.test.ts`: token de usuário desativado responde 401, e um perfil trocado no banco vale já na próxima chamada.

## 3. Registro de acessos

- [x] 3.1 Criar a tabela `audit_events` e registrar os logins.
  - O login registra certo e errado, com IP e navegador resumido, em melhor esforço, e atualiza `last_login_at`.
  - Verificar em `tests/integration/access-history.test.ts`: senha errada e login certo geram registro sem senha nem token, e uma falha ao gravar o registro não impede o login.

## 4. Usuários

- [ ] 4.1 Rotas `GET/POST /api/users`, `PATCH /api/users/:id` e `POST /api/users/:id/deactivate|reactivate`, só para `platform_admin`.
  - As travas (último Administrador e desativar a si mesmo) rodam numa transação com `FOR UPDATE`, e o registro do histórico entra na mesma transação.
  - Verificar: os cenários de cadastro, e-mail repetido, desativação e travas da spec `user-administration` passam em `user-administration.test.ts`.
- [ ] 4.2 Senha provisória.
  - Backend: `POST /api/users/:id/reset-password`, o bloqueio `password_change_required` e `POST /api/account/password`, que emite um cookie novo.
  - `/User/me` passa a trazer `name` e `mustChangePassword`.
  - Frontend: tela `/trocar-senha`, para onde o layout leva quando a senha é provisória.
  - Verificar: os cenários de senha provisória da spec passam, e no navegador o primeiro login cai na troca de senha.
- [ ] 4.3 Tela `/usuarios`, aba Usuários.
  - Mostra a lista com perfil, situação e último acesso. Ações: novo usuário, editar nome e perfil, desativar, reativar e redefinir senha. As mensagens de 409 aparecem para quem está usando.
  - O item "Usuários" aparece no menu só para o Administrador.
  - Verificar no navegador com as três contas, em 1440×900 sem rolagem e no celular.

## 5. Histórico na tela

- [ ] 5.1 `GET /api/audit-events`, só para `platform_admin`, paginado (até 100 por página) e filtrável por tipo, pessoa e período (até 92 dias). Aba Histórico em `/usuarios`.
  - Verificar em `access-history.test.ts`: Gerente recebe 403 e `limit=500` recebe 400. No navegador, filtros e paginação funcionam.
- [ ] 5.2 O estorno e as mudanças de preço gravam no histórico na mesma transação. Mudanças de preço cobertas: diárias da categoria, regras de preço e planos tarifários.
  - O `POST` de categoria passa a usar transação.
  - Verificar: o estorno e a mudança de diária aparecem com o antes e o depois, e uma falha ao gravar o registro desfaz a mudança. `reservation-payments.test.ts` e `seasonal-tariffs.test.ts` continuam passando.

## 6. Documentação e fechamento

- [ ] 6.1 Registrar o vocabulário e a decisão.
  - `.mente/dominio/reservas-regras-negocio.md`: os três perfis e o que cada um vê.
  - `.mente/tecnico/arquitetura-decisoes.md`: entrada sobre `platform_admin`, a sessão conferida no banco, o histórico e o `UPDATE` de rollback.
  - Verificar: `openspec validate add-platform-admin-role --strict` passa.
- [ ] 6.2 Rodar `openspec-observe` e depois `openspec-verify`, e gravar `verification.md` aprovado.
  - Antes de arquivar, `deactivate-instead-of-delete` já precisa estar arquivada, porque as duas mexem no mesmo requisito de `production-security`.
