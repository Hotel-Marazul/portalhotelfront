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

Deixe abertas só as portas 22 (SSH), 80 e 443:

```bash
ufw allow 22/tcp && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw enable
```

O Docker publica portas por fora do `ufw`. Por isso, o compose de produção não publica nada além do Caddy.

## 3. Variáveis

```bash
cp .env.production.example .env.production
openssl rand -hex 32   # rode uma vez para cada segredo: JWT_SECRET, AGENTS_API_KEY, senhas
```

Preencha `DOMAIN` (sem `https://` e sem `app.`) e `ACME_EMAIL`. Na primeira subida, preencha também `BOOTSTRAP_ADMIN_EMAIL` e `BOOTSTRAP_ADMIN_PASSWORD`. Depois que o gerente existir, apague a senha do arquivo.

## 4. Subir

```bash
docker compose -f docker-compose.prod.yaml --env-file .env.production up -d --build
# com WhatsApp:
docker compose -f docker-compose.prod.yaml --env-file .env.production --profile whatsapp up -d --build
```

O webhook da Evolution aponta para a rede interna (`http://backend:5000/api/whatsapp/webhook`) e manda o cabeçalho `x-webhook-secret`. O Caddy bloqueia essa rota por fora.

## 5. Conferir

```bash
curl -I https://app.$DOMAIN/health            # 200
curl -I https://app.$DOMAIN/api/reservations  # 401
```

O cookie `auth_token` precisa sair com `HttpOnly; Secure; SameSite=Lax`.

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
