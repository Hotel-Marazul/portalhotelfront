## Context

A motivação está em `proposal.md`. Este é o estado do código que define a abordagem:

- `users.role` tem `CHECK (role IN ('admin', 'receptionist'))`. O JWT (HS256, 8 h) leva o papel, e `authMiddleware` confia no token sem consultar o banco. `requireRole` compara o papel exato.
- Existem cerca de 20 rotas com `requireRole("admin")`. Há também três checagens em linha no backend:
  - CPF sem máscara em `clients.routes.ts`;
  - criar reserva já `Confirmada` em `reservations.routes.ts:1071`;
  - `quick_reply_draft` no assistente.
- No frontend são cerca de 15 checagens `role === "admin"`, mais `navigation.ts` e `useCurrentUser.ts`. Este último trata qualquer papel fora de `admin`/`receptionist` como erro de sessão.
- `migrateLegacyUserRoles` (`backend/src/db/init.ts:675`) converte `manager` em `receptionist` sempre que a definição do CHECK contém "manager".
- Não existe rota de usuários: só `POST /User/login`, `POST /User/logout` e `GET /User/me`. Os usuários nascem em `bootstrapUsers` (banco vazio) e em `SEED_RECEPTIONIST_*`.
- O login já tem limite próprio (10 erros a cada 15 min) e usa um hash fictício para não revelar quais e-mails existem.
- Em produção, `trust proxy` vale 1 salto (Caddy), então `req.ip` é o IP do cliente.
- Estorno, categorias (`PUT`), regras de preço e planos tarifários já gravam dentro de transação. O `POST` de categoria usa `query()` solto.
- Os testes usam `node:test`, e os de integração usam banco próprio (`npm run test:integration:db`).

## Goals / Non-Goals

**Goals:**

- Introduzir o Administrador sem reescrever o critério de cada rota.
- Fazer desativação, troca de perfil e redefinição de senha valerem já na próxima requisição.
- Gravar o registro de auditoria junto com a mudança: ou ficam os dois, ou nenhum.
- Não exigir variável de ambiente nova.

**Non-Goals:**

- Matriz genérica de permissões ou permissão por pessoa.
- Auditar reservas comuns, mensagens do WhatsApp ou ajuste manual de preço em reserva. Este último já fica em `reservation_events`, com autor e motivo.
- Prazo de retenção e limpeza automática do histórico.
- Mudar `calculateReservationTotal` ou qualquer regra de preço. As rotas de preço só ganham o registro.

## Decisions

### 1. Valor `platform_admin`, com hierarquia em um só lugar

O banco ganha o valor `platform_admin`. `requireRole(...allowed)` deixa passar o `platform_admin` sempre que a lista contém `admin`. No backend e no frontend existe uma função única, `canManage(role)`, que vale para `admin` e `platform_admin` e substitui as checagens `role === "admin"`. Rotas exclusivas do Administrador usam `requireRole("platform_admin")`.

O novo CHECK é `('admin', 'receptionist', 'platform_admin')` e não contém "manager", então `migrateLegacyUserRoles` não dispara. Mesmo assim, o ramo legado dessa função passa a recriar o CHECK com os três valores, e a migração do CHECK novo roda depois dela. Sem isso, um banco ainda com `manager` que já tivesse uma linha `platform_admin` falharia no `ALTER`. O fixture de `user-roles.test.ts` também passa a incluir `platform_admin`.

Alternativas descartadas:

- **Renomear `admin` para `manager` (gerente) e usar `admin` para o topo.** A migração legada transformaria o gerente em recepção a cada boot, e todas as rotas mudariam de dono.
- **Acrescentar `platform_admin` em cada `requireRole`.** São cerca de 25 edições, e uma rota nova que esqueça o valor deixaria o dono de fora sem ninguém perceber.

### 2. Sessão conferida no banco a cada requisição

`users` ganha um contador inteiro, `session_version`, e o JWT passa a levar o valor dele no claim `ver`. Depois de verificar a assinatura do token, `authMiddleware` lê do banco, pelo id, os campos `role, active, must_change_password, session_version`. A autorização usa o papel do banco, não o do token. A resposta é 401 quando:

- o usuário não existe;
- o usuário está desativado;
- o `ver` do token é diferente de `session_version`.

O contador aumenta quando o usuário é desativado, quando a senha é redefinida e quando ele troca a própria senha. Na troca da própria senha, o cookie novo já sai assinado com o valor novo. O custo é uma leitura por chave primária a cada requisição, o que é aceitável para um hotel.

Alternativas descartadas:

- **Carimbo `sessions_valid_after` comparado com o `iat`.** O `iat` tem resolução de segundos. Um token emitido no mesmo segundo da redefinição sobreviveria a ela; se a comparação for estrita, o cookie novo da troca de senha é que seria recusado. Os testes de integração, que fazem login, redefinição e requisição dentro de um segundo, ficariam instáveis.
- **Token curto com refresh.** Tem mais peças, e a desativação ainda demoraria até o token vencer.
- **Lista de tokens revogados.** Também é estado no banco, e com mais regras.
- **Token sem `ver` (emitido antes desta change).** É recusado, então todo mundo entra de novo uma vez depois da subida, o mesmo que aconteceu na troca de `manager` para `receptionist`.

### 3. Senha provisória com troca obrigatória

O Administrador digita a senha provisória (mínimo de 12 caracteres, a mesma regra do bootstrap). Ao criar o usuário ou redefinir a senha, o backend:

- grava o hash;
- marca `must_change_password = true`;
- aumenta `session_version`, o que derruba as sessões abertas.

Enquanto a senha for provisória, toda rota autenticada responde 403 `{ code: "password_change_required" }`. As exceções são `GET /User/me`, `POST /api/account/password` e o logout.

`POST /api/account/password` aceita a senha atual e a nova. A nova precisa ter 12 caracteres ou mais e ser diferente da atual. Ao trocar, o backend limpa a flag, aumenta `session_version` e emite na mesma resposta um cookie novo com o `ver` atualizado. `/User/me` ganha `name` e `mustChangePassword`, de forma aditiva.

Alternativa descartada: o servidor gerar a senha e mostrá-la uma vez. Na prática a senha é passada de boca no balcão, e digitá-la é mais simples. A troca obrigatória cobre o risco.

### 4. Desativar e reativar

Desativar grava `active = false`, `deactivated_at` e `deactivated_by`, e aumenta `session_version`. Reativar limpa esses campos, e a senha continua a mesma.

Usuário desativado que tenta entrar recebe o mesmo 401 "Credenciais inválidas." de uma senha errada. No histórico, a tentativa fica registrada como falha por usuário desativado.

O e-mail é único sem diferenciar maiúsculas: a checagem é por `LOWER(email)`. Criar um usuário com o e-mail de alguém desativado devolve 409 `{ code: "inactive_duplicate", id }`, o mesmo padrão de `deactivate-instead-of-delete`.

### 5. Travas na mesma transação

Para rebaixar ou desativar alguém, a transação primeiro trava com `SELECT id FROM users WHERE role = 'platform_admin' AND active FOR UPDATE`. Se a mudança deixaria zero Administradores ativos, a resposta é 409. Desativar a si mesmo também é 409. A trava evita que dois Administradores se rebaixem um ao outro ao mesmo tempo.

### 6. Tabela `audit_events`

Colunas:

- `id`, `occurred_at`;
- `actor_user_id` (pode ser nulo) e `actor_email`, que guarda o e-mail no momento ou o e-mail digitado num login que falhou;
- `action`, `target_type`, `target_id`;
- `ip` e `user_agent` (este cortado em 200 caracteres);
- `details JSONB`.

Ações registradas:

- `login_succeeded` e `login_failed`;
- `user_created`, `user_updated`, `user_deactivated`, `user_reactivated`, `user_password_reset` e `password_changed`;
- `payment_reversed`;
- `category_price_changed`, `pricing_rule_changed` e `rate_plan_changed`.

O que `details` aceita é fixo por ação: perfil antes e depois, campo de preço antes e depois, valor do estorno. Senha, hash, token e cookie nunca entram.

- **Mudanças:** o registro entra pelo mesmo `client` da transação da mudança. O `POST` de categoria passa a usar transação.
- **Login:** o registro é melhor esforço. Se a gravação falhar, o erro vai para o log e o login segue, para uma falha da tabela não trancar todo mundo para fora.
- **Último acesso:** um login certo também atualiza `users.last_login_at`, que a lista de usuários mostra sem precisar varrer o histórico.

### 7. Rotas

Rotas em kebab-case, só para `platform_admin`:

- `GET /api/users` e `POST /api/users`;
- `PATCH /api/users/:id` (nome e perfil);
- `POST /api/users/:id/deactivate`, `/reactivate` e `/reset-password`;
- `GET /api/audit-events?action=&userId=&from=&to=&limit=&offset=`. O `limit` vai até 100, o período até 92 dias, e os mais recentes vêm primeiro.

`POST /api/account/password` vale para qualquer usuário autenticado. As respostas nunca trazem `password_hash`.

### 8. Primeiro Administrador

- **Banco vazio:** `bootstrapUsers` já cria o `BOOTSTRAP_ADMIN_EMAIL` como `platform_admin`.
- **Banco existente:** um passo novo do `initializeDatabase` roda numa transação. Se não houver nenhum `platform_admin` ativo e existir um usuário com `BOOTSTRAP_ADMIN_EMAIL`, ele é promovido.

O passo não rebaixa ninguém, não mexe em senha e não faz nada quando já existe um Administrador. Se não houver Administrador nem `BOOTSTRAP_ADMIN_EMAIL`, ele registra um aviso no log.

### 9. Frontend

- `navigation.ts` ganha o item "Usuários", com `roles: ["platform_admin"]`. `homePathFor` manda o Administrador para `/gestao`.
- `ROLE_LABELS` ganha `platform_admin: "Administrador"`, e `useCurrentUser` passa a aceitar esse papel.
- Quando `mustChangePassword` é verdadeiro, o layout leva para `/trocar-senha`.
- `/usuarios` tem duas abas, "Usuários" e "Histórico". O histórico é paginado e a tela cabe em 1440×900, seguindo a direção visual aprovada.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas e middlewares | Sim | Uma regra errada no middleware tranca todos para fora | Testes de integração dos cenários. Reverter o commit |
| Frontend | Sim | Uma checagem `role === "admin"` esquecida esconde do dono algo que ele deveria ver | Helper `canManage` único e busca por `=== "admin"` no fechamento |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: CHECK, colunas em `users`, tabela `audit_events` | Código antigo recusa token `platform_admin` (`isRole` do JWT) | Antes de reverter, rodar `UPDATE users SET role = 'admin' WHERE role = 'platform_admin'`. As colunas e a tabela são aditivas, e o código antigo as ignora |
| Papéis | Sim: novo `platform_admin` | Gerente e recepção não mudam | Igual ao banco |
| Preço (`calculateReservationTotal`, `pricing_rules`) | Não no cálculo. As rotas de preço ganham o registro | Falha ao gravar o registro desfaz a mudança de preço | Reverter o commit |
| Contrato de API | Sim, aditivo | `/User/me` ganha campos. Surgem 403 `password_change_required` e 401 para usuário desativado. Tokens sem o claim `ver` são recusados, então todos entram de novo uma vez | O frontend é publicado junto. Reverter os dois |
| Produção (Caddy, Compose, env, volume) | Não | A primeira subida promove o usuário do bootstrap | Igual ao banco |
| Rollback | Sim, com um `UPDATE` | Sem o `UPDATE`, o Administrador não entra no código antigo | Passo descrito em Migration Plan |

## Risks / Trade-offs

- [Ficar sem nenhum Administrador ativo] → trava do último Administrador, mais a promoção do bootstrap quando não houver nenhum.
- [Uma leitura extra por requisição] → leitura por chave primária. Se um dia pesar, um cache de poucos segundos não muda a spec.
- [O histórico guarda IP e e-mail digitado, que são dados pessoais] → só o Administrador lê, e nunca há senha nem token. A retenção fica em aberto.
- [Duas changes modificam o mesmo requisito de `production-security`] → arquivar `deactivate-instead-of-delete` antes desta. O delta desta já parte do texto daquela.
- [Uma rota nova com `=== "admin"` deixa o dono de fora] → `canManage` e `requireRole` são o único caminho, e a matriz de segurança roda cada rota de `admin` com `platform_admin`.
- [A recepção inteira sai pelo mesmo IP] → o limite de login não muda e continua contando só erros.

## Migration Plan

1. Publicar backend e frontend na mesma subida. O frontend antigo trata `platform_admin` como sessão inválida. Os tokens emitidos antes da subida não têm `ver`, então cada pessoa entra de novo uma vez.
2. Na primeira subida, o usuário de `BOOTSTRAP_ADMIN_EMAIL` vira Administrador. Ele entra, abre `/usuarios` e cria a conta do dono com senha provisória.
3. Rollback: `UPDATE users SET role = 'admin' WHERE role = 'platform_admin';` e depois reverter o código. `audit_events` e as colunas novas podem ficar.

## Open Questions

- Por quanto tempo guardar o histórico de login. Dá para decidir depois com um requisito novo de limpeza, sem mudar o que esta change entrega.
