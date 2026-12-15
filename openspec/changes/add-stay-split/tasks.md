## Implementação
- [x] 1. Backend: coluna `split_from_reservation_id`, `POST /api/reservations/:id/split` e `/split/preview`, `splitFromReservationId`/`splitInto` no detalhe e na lista, datas nos itens do grupo, com testes de integração (casal muda, sai do hotel, destino ocupado, diária manual, pacote, repetido, hospedada).
- [x] 2. Backend: `POST /api/reservations/:id/split/handover` e `counter-summary` sem contar a troca, com teste de integração.
- [x] 3. Frontend: "Dividir estadia" no detalhe da reserva (data, quem muda, destino, titular, prévia e valores), datas no grupo, com teste.
- [x] 4. Frontend: painel "Hoje" sem partes nas chegadas e com "Fazer a troca" nas saídas, com teste.
- [x] 5. Registrar a decisão em `.mente/tecnico/` e a regra em `.mente/dominio/reservas-regras-negocio.md`.

## Entrega
- [x] 6. Rodar `openspec-observe` e `openspec-verify`.
- [x] 7. Publicar em produção.
