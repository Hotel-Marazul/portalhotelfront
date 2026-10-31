# Produção na VPS (Hostinger + Caddy)

Os endereços ficam assim:

- `hotelmarazul.com`: a landing.
- `app.hotelmarazul.com`: o portal, com a API em `/api`.

Só o Caddy abre portas (80 e 443) e emite os certificados HTTPS sozinho.

## 1. DNS (no painel onde o domínio foi comprado)

Crie três registros `A`, todos apontando para o IP da VPS:

| Nome  | Tipo | Valor       |
|-------|------|-------------|
| `@`   | A    | IP da VPS   |
| `www` | A    | IP da VPS   |
| `app` | A    | IP da VPS   |

## 2. Firewall da VPS

Deixe públicas as portas 80 e 443. A porta 22 (SSH) deve aceitar somente os IPs
administrativos ou a faixa da VPN, mantendo autenticação por chave e senha desativada.
No firewall da Hostinger, aplique a mesma restrição de origem na regra TCP 22.
O IP abaixo deve ser substituído pelo endereço administrativo real:

```bash
ADMIN_CIDR="203.0.113.10/32" # exemplo; substitua antes de executar
ufw allow from "$ADMIN_CIDR" to any port 22 proto tcp
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
```

Se já existir uma liberação SSH para qualquer origem, mantenha a sessão atual aberta,
teste uma segunda conexão por chave pelo IP autorizado e só então remova a regra
ampla. Faça isso para IPv4 e IPv6; confirme que o console da Hostinger está disponível.
Valide mudanças no SSH com `sshd -t` antes de recarregar o serviço.

O Docker publica portas por fora do `ufw`. Por isso, o compose de produção não publica nada além do Caddy.

## 3. Variáveis

```bash
cp .env.production.example .env.production
openssl rand -hex 32   # rode uma vez para cada segredo: JWT_SECRET, AGENTS_API_KEY, senhas
```

Preencha `DOMAIN` (sem `https://` e sem `app.`) e `ACME_EMAIL`. Na primeira subida, preencha também `BOOTSTRAP_ADMIN_EMAIL` e `BOOTSTRAP_ADMIN_PASSWORD`. Depois que o gerente existir, remova tanto `BOOTSTRAP_ADMIN_EMAIL` quanto `BOOTSTRAP_ADMIN_PASSWORD` do arquivo; a validação exige o par completo ou ambos ausentes.

## 4. Subir

```bash
docker compose -f docker-compose.prod.yaml --env-file .env.production up -d --build --wait --wait-timeout 180
# com WhatsApp:
docker compose -f docker-compose.prod.yaml --env-file .env.production --profile whatsapp up -d --build --wait --wait-timeout 180
```

O webhook da Evolution aponta para a rede interna (`http://backend:5000/api/whatsapp/webhook`) e manda o cabeçalho `x-webhook-secret`. O Caddy bloqueia essa rota por fora.

## 5. Conferir

```bash
curl -I https://app.$DOMAIN/health            # 200
curl -I https://app.$DOMAIN/api/reservations  # 401
```

O cookie `auth_token` precisa sair com `HttpOnly; Secure; SameSite=Lax`.

O frontend de produção impõe `Content-Security-Policy`; em desenvolvimento usa
`Content-Security-Policy-Report-Only`. A política permite scripts e estilos inline
para preservar a hidratação das páginas estáticas do App Router, mas bloqueia
scripts externos fora das origens permitidas, objetos e enquadramento por terceiros.
Essa exceção de inline não oferece a mesma proteção contra XSS de uma política
com nonce por resposta. Ao alterar recursos ou origens, valide o login e a landing
em um build de produção no navegador antes de publicar.

Após atualizar dependências do backend, execute `npm audit --omit=dev`, o build
TypeScript e os testes de contratos e permissões. A migração para Zod 4 mantém
CPF omitido na edição sem sobrescrever o cadastro e preenchimentos de respostas
rápidas parciais; esses comportamentos têm testes de regressão.

## Banco

O banco não fica exposto. Para usá-lo:

```bash
docker compose -f docker-compose.prod.yaml --env-file .env.production exec db psql -U "$DB_USER" portal_hotel
```

O pgAdmin não sobe em produção.

Faça backup diário com `pg_dump` e guarde a cópia fora da VPS.

## Fotos da landing

O `next/image` guarda as fotos redimensionadas no volume `marazul_frontend-image-cache` por 30 dias. Esse cache sobrevive ao deploy. A chave do cache é o nome do arquivo, não o conteúdo. Por isso, **foto nova vai com nome novo** (`piscina-v3.jpg`, não um `piscina-v2.jpg` sobrescrito). Os navegadores também guardam cada foto por 30 dias, então limpar o volume não atualiza quem já visitou.

Para limpar o cache mesmo assim:

```bash
docker compose -f docker-compose.prod.yaml --env-file .env.production stop frontend
docker compose -f docker-compose.prod.yaml --env-file .env.production rm -f frontend
docker volume rm marazul_frontend-image-cache
docker compose -f docker-compose.prod.yaml --env-file .env.production up -d frontend
```

Com o volume vazio, a primeira leva de visitantes deixa a CPU alta por alguns segundos enquanto as fotos são refeitas. Para medir o impacto, use o teste de carga em `scripts/load/`, nunca contra a produção em horário de uso.


## Escopo desta entrega

O assistente contextual está **desativado** por decisão de produto. O Compose
fixa `ASSISTANT_ENABLED: "false"`, inclusive se uma flag antiga da VPS estiver
ativa. O código permanece preservado para uma entrega futura. A IA do WhatsApp
continua independente, controlada por `WHATSAPP_AI_ENABLED`.

## Saúde e deploy

Use uma versão do Docker Compose que ofereça `up --wait --wait-timeout`
(confira `docker compose up --help`). Frontend, backend, agents e banco possuem
verificações de saúde. O deploy aguarda esses serviços; Caddy e Evolution são
verificados pelo estado do processo. Isso não substitui conferir HTTPS, login,
reservas, permissões e WhatsApp no ambiente de destino. A saúde do backend
verifica resposta HTTP; não comprova disponibilidade contínua do banco.

Os logs dos containers têm rotação (três arquivos de até 10 MB por serviço).
As imagens anteriores não são removidas automaticamente no deploy. Registre os
IDs das imagens e o commit anterior antes de atualizar; guardar imagens sozinho
não constitui um procedimento de reversão validado. Mudanças de schema exigem
backup e análise de compatibilidade antes de reverter o código.

## Antes de publicar esta versão

- Confirme o domínio e o arquivo de ambiente já existente na VPS. Não substitua
  esse arquivo pelo exemplo nem regenere credenciais em uma instalação existente.
- Confirme o projeto Compose usado pelos containers e volumes existentes. O
  arquivo usa `marazul`; o job GitLab define `COMPOSE_PROJECT_NAME=portalhotel`.
  Use a identidade da instalação existente em todos os comandos. Não altere o
  nome nem remova volumes: isso pode conectar um banco vazio. Os nomes de volume
  do exemplo de cache acima valem apenas para o projeto `marazul`.
- Faça backup antes da atualização, mantenha cópia fora da VPS e comprove uma
  restauração em banco separado. Não execute seed nem restaure sobre o banco ativo.
- Consolide a versão a publicar e aguarde os gates completos da CI. Há trabalho
  local ainda não versionado; o pipeline remoto não inclui esses arquivos.
- Confira em homologação login, criação/edição de reservas, preços de diária e
  pacote, permissões, respostas rápidas e troca de conversas com scroll mantido.
- Após publicar, confirme com sessão autenticada que
  `/api/assistant/status` retorna `enabled: false` e o botão do assistente fica oculto.

### Evidência local desta preparação

As imagens de frontend, backend e agents compilaram localmente. A imagem de
frontend usada nessa conferência tem domínio fictício: reconstrua com o domínio
real para publicar. Auditorias das dependências Node de produção retornaram zero
vulnerabilidades; o build do frontend também apontou 16 alertas moderados na
árvore que inclui ferramentas de desenvolvimento. Esses resultados não são
aceite de produção. Não foram executadas suítes de testes nesta preparação nem
publicação remota; a confirmação visual também permanece pendente.
