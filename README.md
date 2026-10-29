# Portal Hotel Marazul

Sistema interno de gestão do hotel: reservas, hóspedes, quartos, tarifas, agenda,
painel de gestão e central de atendimento do WhatsApp com IA consultiva.

| Pasta | Serviço |
|---|---|
| `frontend/` | Next.js (porta 3000) |
| `backend/` | Express + TypeScript (porta 5000) |
| `agents/` | FastAPI, IA do WhatsApp (porta 5050) |
| `openspec/` | Mudanças planejadas e especificações |
| `.mente/` | Regras de negócio e decisões técnicas |

## Desenvolvimento

```bash
docker compose up
```

Testes: `cd backend && npm test && npm run test:integration:db` e
`cd frontend && npm run lint && npm run test:reservation`.

## Produção

Docker Compose numa VPS, atrás do Caddy (`docker-compose.prod.yaml`, `docker/PRODUCAO.md`).
A pipeline (`.gitlab-ci.yml`) testa cada push e faz o deploy pelo runner da VPS.
Preparação da máquina: `scripts/vps/bootstrap.sh`.
