# Verificação: add-platform-admin-role

Data: 2026-11-19 · Commit: 660e91a

## Resultado
APROVADA COM RESSALVAS. Todos os cenários estão implementados, cobertos por testes que passaram e conferidos no navegador. As ressalvas são de observabilidade e de arquivamento, não de comportamento.

## Requisitos

### user-administration

| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Três perfis: Administrador usa o que é do Gerente | `backend/src/middlewares/require-role.ts:5`, `backend/src/types/auth.ts:16` | `security-matrix.test.ts` (cada rota de admin com `platform_admin` ≠ 403), `reservation-payments.test.ts` (estorno real do Administrador) | ✅ |
| Três perfis: Gerente e Recepção não administram usuários | `backend/src/modules/users/users.routes.ts:28`, `backend/src/modules/audit/audit.routes.ts:65` | `security-matrix.test.ts` (`platformAdminOnlyRoutes` com Gerente e Recepção = 403), `user-administration.test.ts:126` | ✅ |
| Três perfis: menu por perfil | `frontend/src/config/navigation.ts:36` | `frontend/tests/navigation-roles.test.mjs`, `frontend/tests/browser/usuarios-tela.mjs` (três contas) | ✅ |
| Três perfis: `manager` não é aceito | `backend/src/types/auth.ts`, CHECK em `backend/src/db/init.ts` | `user-roles.test.ts:94`, `src/utils/jwt.test.ts`, `user-administration.test.ts:126` (POST com `manager` = 400) | ✅ |
| Cadastro: criar conta de recepção | `backend/src/modules/users/users.service.ts:79` | `user-administration.test.ts:126` (201), `frontend/tests/browser/usuarios-senha-provisoria.mjs` (troca a senha e vê só o menu da recepção) | ✅ |
| Cadastro: e-mail repetido, inclusive com outra caixa, e `inactive_duplicate` | `users.service.ts:79`, índice `LOWER(email)` em `backend/src/db/user-administration-schema.ts` | `user-administration.test.ts:126`, `usuarios-tela.mjs` (aviso dentro do painel com "Reativar conta") | ✅ |
| Cadastro: nenhuma resposta traz hash | `users.service.ts` (`toPublicUser`) | `user-administration.test.ts:126` | ✅ |
| Desativar: usuário desativado tenta entrar | `backend/src/modules/auth/auth.service.ts:36` | `user-administration.test.ts:13` (mesmo corpo de senha errada), `access-history.test.ts:88` | ✅ |
| Desativar: sessão aberta cai | `backend/src/middlewares/auth.middleware.ts:92`, `users.service.ts:141` | `user-administration.test.ts:13` e `:126` | ✅ |
| Desativar: reativar entra com a senha que tinha | `users.service.ts:160` | `user-administration.test.ts:126` | ✅ |
| Nunca sem Administrador: último Administrador tenta se rebaixar | `users.service.ts:122` | `user-administration.test.ts:199`, `usuarios-tela.mjs` (mensagem do 409 na tela) | ✅ |
| Nunca sem Administrador: dois Administradores | `users.service.ts:63` (trava `FOR UPDATE`) | `user-administration.test.ts:199`, incluindo os dois se rebaixando ao mesmo tempo | ✅ |
| Nunca sem Administrador: desativar a si mesmo | `users.service.ts:142` | `user-administration.test.ts:199` | ✅ |
| Senha provisória: primeiro login | `auth.middleware.ts:100`, `frontend/src/services/api.ts:49`, `frontend/src/components/layout/AppShell.tsx` | `user-administration.test.ts:254` (403 `password_change_required`), `usuarios-senha-provisoria.mjs` (cai em `/trocar-senha` e não sai dela) | ✅ |
| Senha provisória: depois de trocar | `users.service.ts:200`, `frontend/src/app/trocar-senha/page.tsx` | `user-administration.test.ts:254` (cookie novo funciona, provisória deixa de valer), `usuarios-senha-provisoria.mjs` | ✅ |
| Senha provisória: redefinição encerra a sessão | `users.service.ts:177` | `user-administration.test.ts:254` | ✅ |
| Perfil vale na hora: Gerente passa a Recepção | `auth.middleware.ts` (papel lido do banco) | `user-administration.test.ts:189` (`/management/*` = 403), `:13` | ✅ |
| Primeiro Administrador: banco de produção existente | `backend/src/db/init.ts:721` | `user-roles.test.ts:58` | ✅ |
| Primeiro Administrador: subir de novo | `init.ts:721` | `user-roles.test.ts:58` (segunda subida não muda nada) | ✅ |

### access-history

| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Registro de login: senha errada | `auth.service.ts:36`, `backend/src/modules/audit/audit.service.ts` (`recordLoginAttempt`) | `access-history.test.ts:47` | ✅ |
| Registro de login: login certo e último acesso | idem, `last_login_at` | `access-history.test.ts:47`, `usuarios-tela.mjs` (coluna Último acesso) | ✅ |
| Registro de login: sem senha, hash, token ou cookie, e falha não impede o login | `audit.service.ts` | `access-history.test.ts:47` e `:99` | ✅ |
| Mudanças sensíveis: estorno | `reservations.routes.ts:793` | `reservation-payments.test.ts` | ✅ |
| Mudanças sensíveis: mudança de diária | `categories.routes.ts:157` e `:257` | `price-audit.test.ts:58` | ✅ |
| Mudanças sensíveis: regra de preço e plano tarifário | `pricing-rules.routes.ts:116` e `:207`, `rate-plans.routes.ts:57` | `price-audit.test.ts:92` e `:108` | ✅ |
| Mudanças sensíveis: usuários e senhas | `users.service.ts` | `user-administration.test.ts:126` e `:254` | ✅ |
| Mudanças sensíveis: falha ao gravar o registro desfaz a mudança | `recordAudit` no mesmo `client` | `user-administration.test.ts:235` (perfil), `price-audit.test.ts:58` (diária e criação), `reservation-payments.test.ts` (estorno) | ✅ |
| Consulta: Gerente tenta ver o histórico | `audit.routes.ts:65` | `access-history.test.ts:114`, `security-matrix.test.ts` | ✅ |
| Consulta: página grande demais | `audit.routes.ts` (`auditEventsQuerySchema`, validado antes do handler) | `access-history.test.ts:114` (`limit=500`, período acima de 92 dias, datas invertidas, ação desconhecida = 400) | ✅ |
| Consulta: mais recentes primeiro, paginação e filtros | `audit.routes.ts` | `access-history.test.ts:114`, `frontend/tests/browser/usuarios-historico.mjs` | ✅ |

### production-security (MODIFIED)

| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Recepção tenta estornar | `reservations.routes.ts` (`requireRole("admin")`) | `reservation-payments.test.ts` (403), `security-matrix.test.ts` | ✅ |
| Recepção tenta excluir cliente | rotas de desativação | `security-matrix.test.ts` | ✅ |
| Administrador estorna | `require-role.ts:5` | `reservation-payments.test.ts` (estorno real, com registro no histórico) | ✅ |

## Testes executados
- `cd backend && npm run build` → passou.
- `cd backend && npm test` → passou (124 testes).
- `cd backend && npm run test:integration:db` → passou (46/46 arquivos no banco `portal_hotel_test`).
- `cd frontend && npm run lint` → passou.
- `cd frontend && npm run test:reservation` → passou (167 testes).
- Navegador (Chrome headless, backend na porta 5099 com o banco descartável `portal_hotel_e2e`, frontend em `next dev` na 3399): `node tests/browser/usuarios-senha-provisoria.mjs`, `usuarios-tela.mjs` e `usuarios-historico.mjs` → os três passaram, em 1440×900 sem rolagem da página e em 390 px sem rolagem horizontal.
- `node scripts/openspec-audit.mjs add-platform-admin-role` → 0 falhas, 0 avisos.

## Ressalvas
- Arquivamento: `deactivate-instead-of-delete` ainda está em `openspec/changes/` e precisa ser arquivada antes desta, porque as duas modificam o mesmo requisito de `production-security`. Esta change não foi arquivada.
- Os roteiros de navegador não rodam no CI: precisam do backend, do frontend e do banco descartável no ar, e do Playwright (`PORTALHOTEL_PLAYWRIGHT_MODULE`, `PLAYWRIGHT_CHROMIUM_EXECUTABLE`).
- O `next dev` avisa que a versão do Next.js tem uma vulnerabilidade conhecida. Não foi atualizado aqui.
- As ressalvas de observabilidade estão na seção abaixo.

## Observabilidade
Resultado: OK COM RESSALVAS

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| Sessão por requisição (`backend/src/middlewares/auth.middleware.ts:52`) | Falha do banco vai para o errorHandler (`unhandled_error`, método e caminho) e responde 500 sem apagar o cookie. 401 de sessão recusada não gera log (ver ressalva) | Token e cookie não são logados | Desativação, redefinição e troca de senha, que derrubam sessões, ficam em `audit_events` | OK |
| Senha provisória (403 `password_change_required`, mesmo arquivo) | Resposta de negócio, sem log. A causa fica em `users.must_change_password` e no `user_created`/`user_password_reset` do histórico | Sem senha | `user_password_reset` com autor e alvo | OK |
| Login (`backend/src/modules/auth/auth.service.ts`, `recordLoginAttempt` em `backend/src/modules/audit/audit.service.ts:69`) | Falha ao gravar o histórico gera `audit_login_write_failed` com ação e código do Postgres, e o login segue | Sem senha, hash, token ou cookie (testado em `access-history.test.ts`) | `login_succeeded` e `login_failed` com motivo, IP e navegador | OK |
| Usuários: criar, alterar, desativar, reativar, redefinir senha (`backend/src/modules/users/users.service.ts:79-200`) | 409 e 404 com mensagem para quem usa. Erro inesperado vira `unhandled_error` com o id do usuário no caminho, e a transação é desfeita | Respostas sem `password_hash`. O errorHandler não loga corpo, então a senha provisória não aparece | Um registro por mudança, com autor, alvo e antes/depois, na mesma transação | OK |
| Troca da própria senha (`POST /account/password`, `backend/src/modules/users/users.routes.ts`) | 400 com motivo (senha atual errada, igual à atual, curta). Limite de 10 erros a cada 15 min | Corpo não logado | `password_changed` | OK |
| Consulta do histórico (`backend/src/modules/audit/audit.routes.ts:63`) | 400 antes da consulta para filtro inválido. Erro do banco vira `unhandled_error` | Só o `platform_admin` lê. IP e e-mail digitado são dados pessoais, sem prazo de retenção (pergunta aberta do design) | — | OK |
| Estorno (`backend/src/modules/reservations/reservations.routes.ts:721`) | Falha ao gravar o histórico desfaz o estorno e gera `unhandled_error` com a reserva e o pagamento no caminho | Sem dado de cartão | `payment_reversed` com autor, valor, forma e motivo, além do `reservation_events` que já existia | OK |
| Diária de categoria, regra de preço e plano tarifário (`categories.routes.ts`, `pricing-rules.routes.ts`, `rate-plans.routes.ts`) | Falha ao gravar o histórico desfaz a mudança e gera `unhandled_error` com o id no caminho | Só campos de preço | `category_price_changed`, `pricing_rule_changed`, `rate_plan_changed` com antes e depois | OK |
| Promoção do primeiro Administrador (`backend/src/db/init.ts`, `promoteBootstrapAdmin`) | Sem Administrador e sem `BOOTSTRAP_ADMIN_EMAIL`, ou com e-mail inexistente, gera `console.warn` na subida | Não loga o e-mail | — | OK |

- Erro provocado (histórico de login): `cd backend && npx tsx tests/integration/run.ts access-history` → `{"event":"audit_login_write_failed","action":"login_succeeded","code":"P0001"}`, e o login respondeu 200.
- Erro provocado (mudança de preço): `cd backend && npx tsx tests/integration/run.ts price-audit` → `{"event":"unhandled_error","method":"PUT","path":"/api/Categories/update/c1564a7a-…","name":"error","message":"falha simulada do histórico",…}`, com resposta 500 e a diária mantida em 320.
- Ressalvas:
  - Uma sessão recusada (versão diferente, usuário desativado, token sem `ver`) responde 401 sem log. Para responder "por que fulano caiu?", o histórico mostra a desativação, a redefinição ou a troca de senha com horário. Na primeira subida, todo mundo cai uma vez porque os tokens antigos não têm `ver`. Isso é esperado e está no Migration Plan.
  - `audit_login_write_failed` não traz o usuário. A falha é da tabela, não de uma pessoa, e o horário do log basta para cruzar.
  - Os 409 de negócio (último Administrador, e-mail repetido, desativar a si mesmo) não são logados. A pessoa vê a mensagem, e a tentativa não muda nada.
