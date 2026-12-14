# PortalHotel — Instruções para Claude Code

## O que é este projeto

Sistema de gestão hoteleira interno (Next.js 16 + Express/TypeScript + FastAPI Python + PostgreSQL 16). Cobre reservas, clientes, quartos, tarifas, financeiro, gestão, landing pública e WhatsApp com IA (Evolution API). Deploy via Docker Compose.

## Estrutura

```
frontend/          Next.js 16 App Router (porta 3000)
backend/           Express 4 + TypeScript, ESM (porta 5000)
agents/            FastAPI + Python 3.12 (porta 5050)
openspec/          Changes em andamento (changes/), specs vigentes (specs/) e arquivo
.planning/         Documentos antigos e análises (planos novos vão em openspec/)
.mente/            Knowledge base Obsidian — domínio + técnico
```

## Quanto processo cada pedido leva

| Pedido | Caminho |
|---|---|
| Bug com causa clara, texto, cor, ajuste de tela | Sem change. Commit direto com teste se tocar lógica. |
| Feature ou mudança de comportamento | `openspec-grill` → change em `openspec/changes/` → tarefas → `openspec-verify` |
| Regra de preço/reserva, permissão, schema do banco ou arquitetura | Igual à feature, com `design.md` obrigatório (seção Impacto), `openspec-observe` antes do verify e a decisão registrada em `.mente/tecnico/` |

Na dúvida entre duas linhas, use a de baixo.

## Regras críticas

### DB e transações
- SEMPRE usar `pool.connect()` + `BEGIN/COMMIT/ROLLBACK` em operações que tocam múltiplas tabelas
- Nunca executar sequência de `pool.query()` sem transação em mutations
- Ver `backend/src/db/seed.ts` como exemplo correto do padrão de transação

### Reservas — lógica de negócio
- `calculateReservationTotal` em `backend/src/utils/reservation.ts` — lógica central de preço
- Primeiro hóspede é sempre incluído (sem cobrança adicional) — `INCLUDED_ADDITIONAL_GUESTS = 1`
- Hóspedes adicionais cobrados conforme `pricing_rules` por tipo de hóspede
- Verificação de disponibilidade deve ser dentro de transação com lock para evitar overbooking

### Rotas e convenções
- Padrão correto: kebab-case lowercase (ex: `/api/pricing-rules`)
- Rotas PascalCase existentes (`/Rooms`, `/Reservations`, `/User`) são legado — não criar novas nesse padrão
- Backend usa ESM — imports locais DEVEM ter extensão `.js`

### Segurança
- Nunca commitar credenciais em `.env.example` ou `docker-compose.yaml`
- Nunca remover, trocar ou mascarar credencial/configuração existente supondo que "deve estar em outro lugar" — pergunte antes
- `AGENTS_API_KEY` (≥32 caracteres) é obrigatório no agents service. Ele nunca altera reservas; só o assistente da recepção consulta o backend, nas rotas `/internal/assistant-tools/*` (só leitura, fora de `/api`), com o token de 2 minutos da pergunta — nunca com credencial fixa
- Rate limit dedicado em `/User/login` — não confiar apenas no global

### Testes
- Todos usam o runner nativo `node:test` (não há Vitest); lógica crítica nova precisa de teste
- Backend unitário: `*.test.ts` ao lado do código em `src/`
- Backend integração: `tests/integration/*.test.ts`, cada arquivo num banco `<DB_NAME>_test` recriado do zero (precisa de Postgres acessível pelas variáveis `DB_*`)
- Frontend: `tests/*.test.mjs`
- Agents: pytest em `agents/tests/`; exige `AGENTS_API_KEY` definida (qualquer valor com ≥32 caracteres)

## Knowledge base

Toda documentação de domínio, decisões técnicas e referências de bibliotecas ficam em `.mente/`.
Consulte antes de implementar qualquer feature nova ou mudança de regra de negócio.

Estrutura do vault:
- `.mente/dominio/` — hotelaria, reservas, regras de negócio
- `.mente/tecnico/` — decisões de arquitetura, ADRs
- `.mente/bibliotecas/` — docs das libs usadas
- `.mente/bugs/` — bugs conhecidos, workarounds

## Comandos úteis

```bash
# Backend
cd backend && npm run dev          # dev server
cd backend && npm run build        # compile TypeScript
cd backend && npm test             # testes unitários
cd backend && npm run test:integration:db   # integração (Postgres)
cd backend && npm run seed         # popular DB

# Frontend
cd frontend && npm run dev         # dev server
cd frontend && npm run lint        # ESLint
cd frontend && npm run test:reservation   # todos os testes do frontend

# Docker
docker compose up                  # subir todos os serviços
docker compose up db-marazul       # só o banco

# Agents
cd agents && python -m uvicorn app.server:app --reload --port 5050
cd agents && AGENTS_API_KEY=$(printf 'x%.0s' {1..32}) python -m pytest -q
```

## Contexto de desenvolvimento

- `backend/.env` — variáveis locais do backend (não commitado)
- `agents/.env` — variáveis locais dos agents (não commitado)
- `frontend/.env.local` — variáveis locais do frontend (não commitado)
- `backend/dist/` — NÃO editar diretamente, gerado pelo build
