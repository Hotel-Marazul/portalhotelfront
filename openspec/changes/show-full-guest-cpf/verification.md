# Verificação: show-full-guest-cpf

Data: 2026-12-19 · Commit: f7fbae0

## Resultado
APROVADA: os dois requisitos estão implementados, testados como Recepção e conferidos no navegador.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| **CPF completo para todos os perfis** | `backend/src/modules/clients/clients.routes.ts:138` (`mapClient`), `:249`, `:306`, `:330`, `:393`; `reservations.routes.ts:615`, `:625`; `whatsapp/queue.service.ts:429`; `frontend/src/components/hospedes/hospedes-data.ts:148` | `tests/integration/guest-cpf.test.ts` (Recepção: detalhe, lista, reserva, acompanhante); `partial-guest-booking.test.ts` (edição devolve o CPF inteiro, painel do WhatsApp); `whatsapp-conversation.test.ts` (painel do hóspede); `companion-check-in.test.ts` | ✅ |
| Recepção abre a ficha do hóspede | `hospedes-data.ts:148`, `GuestFichaSheet.tsx` (`formatCPF`) | `frontend/tests/hospedes-data.test.mjs` + navegador ("Ver ficha" mostrou 153.509.460-56 como Recepção) | ✅ |
| Recepção abre a reserva (titular e acompanhante) | `reservations.routes.ts:615`/`:625`, `ReservaResumo.tsx`, `acompanhantes-data.ts` | `guest-cpf.test.ts` + navegador (resumo mostrou "CPF 153.509.460-56") | ✅ |
| IA sem CPF, CPF fora de log e do Histórico | sem mudança: o assistente não lê CPF (`modules/assistant` não tem `cpf`); `clients.routes.ts` mantém o CPF fora do `audit_events` | busca no código + `log-safety.test.ts` | ✅ |
| **Busca por parte do CPF** | `backend/src/modules/clients/clients.search.ts`, `clients.routes.ts:268` | `clients.search.test.ts`; `guest-cpf.test.ts` (Recepção busca pelos 7 primeiros dígitos e acha só o hóspede) | ✅ |

## Testes executados
- `cd backend && npm run build && npm test` → passou (165 testes).
- `cd backend && npm run test:integration:db` → passou (68/68 arquivos, `# fail 0`).
- `cd frontend && npm run lint` → passou; `npx tsc --noEmit -p .` → sem erros; `npm run test:reservation` → passou (241); `npm run test:whatsapp` → passou (21).
- `openspec validate show-full-guest-cpf --strict` → válida.
- Navegador (dev local, 1440×900, perfil Recepção): reserva do quarto 104 mostra o CPF completo no resumo e no "Ver ficha".
- Produção, só leitura: 8 CPFs de cliente e 3 de acompanhante, todos com 11 ou 14 dígitos (o formulário não vai recusar um CPF antigo ao salvar).

## Ressalvas
- A leitura da IA no WhatsApp ("CPF enviado") continua mostrando só o final, de propósito: resume uma mensagem que a recepção lê inteira na conversa.

## Observabilidade
Resultado: OK

| Operação | Falha logada | Dado sensível fora | Auditoria | Status |
|---|---|---|---|---|
| `GET /client`, `GET /client/:id`, `POST /client/create`, `PUT /client/:id` | sem mudança: 4xx com mensagem, 5xx pelo `errorHandler` (`unhandled_error` sem corpo) | o CPF vai só no corpo da resposta autenticada; o log de acesso corta a query (`backend/src/middlewares/security.ts:47`), então a busca por CPF não entra no log, e o `unhandled_error` não grava corpo | edição de cliente segue em `audit_events` sem o CPF | OK |
| `GET /reservations/:id`, painel do hóspede no WhatsApp | sem mudança | idem | leitura | OK |

- Erro provocado: não se aplica; a change não cria caminho de erro novo (só tira a máscara de respostas que já existiam).
