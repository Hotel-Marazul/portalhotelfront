# Verificação: add-companion-check-in

Data: 2026-12-14 · Commit: d48cf83

## Resultado
APROVADA COM RESSALVAS: todos os cenários estão implementados e testados. A ressalva é que a autorização conferida fica só nas colunas do acompanhante (ver Observabilidade).

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Identificação no check-in: nome, nascimento, CPF ou documento | `backend/src/modules/reservations/companions.ts:126`, `reservations.routes.ts:1866` | `tests/integration/companion-check-in.test.ts` | ✅ |
| Idade pelo nascimento na data de entrada (cotação = gravação) | `companions.ts:70,88`, cotação/criação/PUT em `reservations.routes.ts` | `companion-check-in.test.ts` (cotação com 30 informado e nascimento de 5 anos) | ✅ |
| Cenário: família com diária manual (total igual) | `utils/reservation.ts` (manual sem adicionais) | `companion-check-in.test.ts`: 2700 antes e depois | ✅ |
| Cenário: criança sem documento bloqueia | `companions.ts:126` | `companion-check-in.test.ts` (/CPF ou outro documento de Lia/) | ✅ |
| CPF mascarado e mantido ao reenviar mascarado | `companions.ts` (MASKED_CPF_PATTERN), DTO em `reservations.routes.ts` | `companion-check-in.test.ts` (DB guarda 52998224725) | ✅ |
| Menores (ECA): vínculo obrigatório | `companions.ts:126` | `companion-check-in.test.ts` (/vínculo de Teo/) | ✅ |
| Cenário: neto com os avós, autorização não conferida | idem | `companion-check-in.test.ts` (/autorização dos pais de Lia/), quem conferiu = "Recepção Teste" | ✅ |
| Cenário: filho do titular passa sem autorização | idem | `deferred-companion-names.test.ts` (child_of_holder) | ✅ |
| Hospedada: quem já estava continua editável | `reservations.routes.ts:1589` | `companion-check-in.test.ts` (legacy PUT 200) | ✅ |
| Tela: campos e aba Hóspedes ao barrar | `frontend/src/components/reservations/GuestListEditor.tsx:135`, `ReservationDrawer.tsx`, `app/dashboard/page.tsx` | `frontend/tests/acompanhantes-data.test.mjs` | ✅ (sem teste visual) |

## Testes executados
- `cd backend && npm run build` → passou
- `cd backend && npm test` → passou (152 testes)
- `cd backend && npm run test:integration:db` → passou (55/55 arquivos), no commit 45508be; depois dele mudou só o log do CEP, coberto por teste unitário
- `cd frontend && npm run lint && npm run test:reservation` → passou (195 testes)
- `openspec validate <change> --strict` e `node scripts/openspec-audit.mjs <change>` → válida, 0 falhas, 0 avisos

## Ressalvas
- A autorização conferida (quem e quando) fica só nas colunas do acompanhante, não em `reservation_events`.
- A tela não foi conferida no navegador. Só a lógica pura tem teste.

## Observabilidade
Resultado: OK COM RESSALVAS

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `POST /api/reservations/:id/transitions` (check-in), `reservations.routes.ts` (bloco `EmAndamento`) | Log de acesso (morgan) com id da reserva e 409; mensagem diz quem e o que falta | Sim: nenhum CPF, nascimento ou documento em log | Transição continua gravando `reservation_events` | OK |
| `PUT /api/reservations/:id` (acompanhantes), `resolveCompanions` em `companions.ts` | 400/409 com mensagem; 500 cai no `unhandled_error` | Sim: CPF sai mascarado no DTO; identificação fora do `pricing_snapshot` e da impressão digital | Evento `updated` (sem dados de identificação) | OK |
| Criação e grupo (`createReservationInTransaction`) | Idem | Idem | Evento `created` | OK |

- Erro provocado: `npm run test:integration:db -- companion-check-in` → `POST /api/reservations/f1718182-…/transitions 409 81` (CPF ou outro documento de Lia Família; depois, autorização não conferida).
- Ressalvas: quem conferiu a autorização dos pais e quando ficam só nas colunas do acompanhante (`authorization_checked_by/at`). Se o acompanhante for removido ou o vínculo mudar, isso se perde; o histórico da reserva registra só a edição. Fica como melhoria, porque a mudança de reserva em si é auditada.
