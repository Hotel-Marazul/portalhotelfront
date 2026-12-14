# Verificação — add-client-cep-lookup

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `GET /api/cep/:cep`, `cep.routes.ts` + `lookupCep` em `cep.service.ts` | `cep_provider_failed` com provedor e motivo (`TimeoutError`, `http_502`), e 404 ou 503 com mensagem para a recepção | Sim: o CEP fica fora do log; só o CEP vai ao provedor | Leitura, sem auditoria | OK (corrigido: o `catch` engolia a falha) |
| `POST /client/create`, `PUT /client/:id` (CEP, bairro, país) | Respostas 400 do zod; 500 no `unhandled_error` | CPF continua fora do histórico | `client_updated` com o diff de CEP, bairro e país | OK |
| Check-in: `holderCheckInProblem` na transição | 409 no log de acesso, com id da reserva | Sim | `reservation_events` da transição | OK |

- Erro provocado: `node --import tsx --test src/modules/cep/cep.service.test.ts` → `{"event":"cep_provider_failed","provider":"viacep.com.br","reason":"TimeoutError"}` e `{"event":"cep_provider_failed","provider":"brasilapi.com.br","reason":"http_502"}`.
- Ressalvas: nenhuma.
