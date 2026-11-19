## Why

O portal tem hoje dois papéis: gerente (`admin`) e recepção (`receptionist`). Os usuários são criados no bootstrap, e pelo portal ninguém consegue criar uma conta, trocar o perfil de alguém ou tirar o acesso de quem saiu. Na reunião de 2026-11-19 ficou decidido criar um terceiro perfil, acima do gerente, para o dono do hotel cuidar do dinheiro, dos usuários e da IA. As próximas changes (despesas, financeiro, monitoramento da IA e funcionários) dependem dele.

## What Changes

- Novo perfil **Administrador** (`platform_admin`), para o dono ou sócio. Ele passa em toda checagem que hoje exige `admin`, então faz tudo o que o Gerente faz.
- Gerente (`admin`) e Recepção (`receptionist`) continuam como estão.
- Nova tela **Usuários** (`/usuarios`), só para o Administrador. Nela ele:
  - cria usuário com nome, e-mail, perfil e senha provisória;
  - troca nome e perfil;
  - desativa e reativa (nada é apagado);
  - redefine a senha.
- Quem recebe senha provisória precisa trocá-la no primeiro login antes de usar qualquer outra tela.
- **Histórico de acessos** na mesma tela. Mostra os logins certos e errados (data e IP), as mudanças de usuário e perfil, os estornos e as mudanças de preço, sempre com quem fez e quando.
- A sessão passa a ser conferida no banco a cada requisição:
  - usuário desativado perde a sessão na próxima ação;
  - usuário com a senha redefinida também perde;
  - troca de perfil vale na hora.
- Travas: ninguém desativa a si mesmo, e o último Administrador ativo não pode ser rebaixado nem desativado.
- O usuário de `BOOTSTRAP_ADMIN_EMAIL` vira Administrador na primeira subida.

Fora do escopo:
- permissão ajustada por pessoa;
- recuperação de senha por e-mail;
- verificação em duas etapas;
- apagar usuário;
- auditar reservas comuns e ações do WhatsApp.

## Capabilities

### New Capabilities

- `user-administration`: os perfis Administrador, Gerente e Recepção. Cobre cadastro, desativação e senha provisória de usuários, e a sessão conferida no banco.
- `access-history`: registro e consulta dos logins e das mudanças sensíveis.

### Modified Capabilities

- `production-security`: as operações restritas ao `admin` passam a aceitar também o `platform_admin`.

## Impact

- **Backend:**
  - `db/init.ts`: CHECK de papel, colunas novas em `users`, tabela `audit_events` e bootstrap.
  - `middlewares/auth.middleware.ts`, `middlewares/require-role.ts`, `utils/jwt.ts`, `types/auth.ts` e `modules/auth`.
  - Módulos novos: `users` e `audit`.
  - Checagens em linha de `role === "admin"` em `clients`, `reservations` e `assistant`.
  - Rotas de estorno e de preço: `reservations`, `categories`, `pricing-rules` e `rate-plans`.
- **Frontend:**
  - `config/navigation.ts` e `hooks/useCurrentUser.ts`;
  - as ~15 checagens `role === "admin"`;
  - telas novas `/usuarios` e `/trocar-senha`.
- **Testes:** `tests/integration/user-administration.test.ts` e `access-history.test.ts`; também `security-matrix.test.ts` e `user-roles.test.ts`.
- **Produção:** nenhuma variável nova. A primeira subida promove o usuário do bootstrap.

## Changes seguintes

Ordem decidida em 2026-11-19. Cada change passa pela própria entrevista (`openspec-grill`), e as decisões abaixo já foram tomadas.

1. `add-minor-guest-records`: acompanhante menor de idade, pelo ECA (art. 82).
   - Registra CPF, data de nascimento, vínculo com o titular e "conferido por/quando".
   - Quando a criança vem sem os pais, guarda a autorização assinada.
   - Não guarda foto de documento.
   - Sem vínculo registrado, o check-in é bloqueado.
2. `add-expense-capture`: despesa por foto da nota.
   - Só o Administrador lança. Ele informa o total do boleto e o vencimento.
   - A IA preenche fornecedor, itens, quantidades e valores, e **uma pessoa confere antes de salvar**.
   - Só entram despesas da temporada.
3. `add-financial-overview`: Financeiro, só para o Administrador.
   - Mostra o recebido das reservas contra as despesas da temporada, e os vencimentos.
   - A Gestão continua com o Gerente.
4. `add-ai-monitoring`: Monitoramento da IA com os mesmos painéis do sysbiai.
   - Copia para o Postgres as tabelas `traces` e `observations` do Langfuse 3.224.3.
   - Não grava o texto do prompt nem o da resposta.
5. `add-employee-records`: ficha de funcionário.
   - Contrato de temporada com início e fim.
   - Salário visível só para o Administrador.
   - Não substitui o eSocial nem a folha.

Fora do plano por decisão do dono:
- Cadastur e FNRH digital, porque o hotel abre cerca de 90 dias por ano;
- despesas de fora da temporada.
