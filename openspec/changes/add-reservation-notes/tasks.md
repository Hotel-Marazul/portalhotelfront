## Implementação
- [x] 1. Backend: coluna `notes`, criação, leitura e `PATCH /api/reservations/:id/notes` com histórico, com teste de integração.
- [x] 2. Frontend: campo na nova reserva e bloco editável no detalhe da reserva.

## Entrega
- [ ] 3. Registrar a decisão em `.mente/tecnico/`, rodar `openspec-verify`.
- [x] 4. Publicar em produção.
  - 2026-12-10: deploy do pipeline 3181947398 (job 18855167035). Sem backup antes: o SSH para a VPS não respondeu; a mudança só adiciona uma coluna vazia.
