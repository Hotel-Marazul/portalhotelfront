# Verificação — add-companion-check-in

## Observabilidade
Resultado: OK COM RESSALVAS

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `POST /api/reservations/:id/transitions` (check-in), `reservations.routes.ts` (bloco `EmAndamento`) | Log de acesso (morgan) com id da reserva e 409; mensagem diz quem e o que falta | Sim: nenhum CPF, nascimento ou documento em log | Transição continua gravando `reservation_events` | OK |
| `PUT /api/reservations/:id` (acompanhantes), `resolveCompanions` em `companions.ts` | 400/409 com mensagem; 500 cai no `unhandled_error` | Sim: CPF sai mascarado no DTO; identificação fora do `pricing_snapshot` e da impressão digital | Evento `updated` (sem dados de identificação) | OK |
| Criação e grupo (`createReservationInTransaction`) | Idem | Idem | Evento `created` | OK |

- Erro provocado: `npm run test:integration:db -- companion-check-in` → `POST /api/reservations/f1718182-…/transitions 409 81` (CPF ou outro documento de Lia Família; depois, autorização não conferida).
- Ressalvas: quem conferiu a autorização dos pais e quando ficam só nas colunas do acompanhante (`authorization_checked_by/at`). Se o acompanhante for removido ou o vínculo mudar, isso se perde; o histórico da reserva registra só a edição. Fica como melhoria, porque a mudança de reserva em si é auditada.
