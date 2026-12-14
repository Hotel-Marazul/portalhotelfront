# Verificação: add-client-cep-lookup

Data: 2026-12-14 · Commit: d48cf83

## Resultado
APROVADA: todos os cenários estão implementados e testados, e a observabilidade está OK.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| CEP opcional no cadastro, só dígitos | `backend/src/modules/clients/clients.schema.ts` | `clients.schema.test.ts`, `tests/integration/guest-address.test.ts` | ✅ |
| Cenário: CEP encontrado preenche rua, bairro, cidade, UF | `backend/src/modules/cep/cep.service.ts:70`, `cep.routes.ts:12`, `frontend/.../ClientFields.tsx:27` | `cep.service.test.ts`; chamada real a 88010-001 (ViaCEP e BrasilAPI) → Rua Felipe Schmidt, Centro, Florianópolis/SC; `nova-reserva-data.test.mjs` (cepFields) | ✅ |
| Cenário: serviço fora do ar → aviso e preenchimento manual | `cep.service.ts` (unavailable → 503) | `cep.service.test.ts` | ✅ |
| Só o CEP sai do sistema | `cep.service.ts` (URL só com o CEP, sem cookie) | `cep.service.test.ts` (URLs exatas) | ✅ |
| Cenário: titular sem CEP bloqueia o check-in | `backend/src/modules/reservations/companions.ts:171`, `reservations.routes.ts:1859` | `companion-check-in.test.ts` (/CEP do titular/) | ✅ |
| Cenário: hóspede argentino passa sem CEP, com país | idem | `companion-check-in.test.ts` (/país do titular/ e depois 200) | ✅ |
| Rota protegida | `routes/index.ts` (após authMiddleware) | `security-matrix.test.ts` (GET /cep sem token = 401) | ✅ |

## Testes executados
- `cd backend && npm run build` → passou
- `cd backend && npm test` → passou (152 testes)
- `cd backend && npm run test:integration:db` → passou (55/55 arquivos), no commit 45508be; depois dele mudou só o log do CEP, coberto por teste unitário
- `cd frontend && npm run lint && npm run test:reservation` → passou (195 testes)
- `openspec validate <change> --strict` e `node scripts/openspec-audit.mjs <change>` → válida, 0 falhas, 0 avisos

## Ressalvas
- A tela não foi conferida no navegador.

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `GET /api/cep/:cep`, `cep.routes.ts` + `lookupCep` em `cep.service.ts` | `cep_provider_failed` com provedor e motivo (`TimeoutError`, `http_502`), e 404 ou 503 com mensagem para a recepção | Sim: o CEP fica fora do log; só o CEP vai ao provedor | Leitura, sem auditoria | OK (corrigido: o `catch` engolia a falha) |
| `POST /client/create`, `PUT /client/:id` (CEP, bairro, país) | Respostas 400 do zod; 500 no `unhandled_error` | CPF continua fora do histórico | `client_updated` com o diff de CEP, bairro e país | OK |
| Check-in: `holderCheckInProblem` na transição | 409 no log de acesso, com id da reserva | Sim | `reservation_events` da transição | OK |

- Erro provocado: `node --import tsx --test src/modules/cep/cep.service.test.ts` → `{"event":"cep_provider_failed","provider":"viacep.com.br","reason":"TimeoutError"}` e `{"event":"cep_provider_failed","provider":"brasilapi.com.br","reason":"http_502"}`.
- Ressalvas: nenhuma.
