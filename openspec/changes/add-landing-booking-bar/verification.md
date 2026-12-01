# Verificação: add-landing-booking-bar

Data: 2026-12-01 · Commit: 7405612

## Resultado
APROVADA COM RESSALVAS. Todos os cenários estão implementados e foram exercitados. As regras da mensagem são cobertas por testes automatizados. A interação da barra (calendário, contadores, bloqueio de dias passados) foi conferida no navegador, sem teste automatizado.

## Requisitos
| Requisito / cenário | Onde | Teste | Status |
|---|---|---|---|
| Pedido de estadia pela barra de datas | `frontend/src/components/landing/BookingBar.tsx:69`, `booking-request.ts:99` | `tests/landing-booking-request.test.mjs:14` | ✅ |
| · Família com uma criança | `booking-request.ts:99` (datas dd/mm/aaaa, noites, `describeGuests`) | `landing-booking-request.test.mjs:14` | ✅ |
| · Idades oferecidas (criança até 11, adulto 12+) | `booking-request.ts:23` (`MAX_CHILD_AGE = 11`), `BookingBar.tsx:118` e `:136` | `landing-booking-request.test.mjs:72` | ✅ |
| · Criança sem idade | `booking-request.ts:84` (`missingAges`), `BookingBar.tsx:126` (campo marcado) | `landing-booking-request.test.mjs:22` | ✅ |
| Datas válidas | `booking-request.ts:84` | `landing-booking-request.test.mjs:28`, `:33` | ✅ |
| · Saída antes da entrada | `booking-request.ts:84` | `landing-booking-request.test.mjs:28` | ✅ |
| · Data fora da temporada | `booking-request.ts:84` (nenhuma regra de temporada) | `landing-booking-request.test.mjs:33` | ✅ |
| · Data passada | `BookingBar.tsx:100` (`disabled: { before: hoje }`) e `booking-request.ts:84` | Validação em `landing-booking-request.test.mjs:33`; o bloqueio no calendário só no navegador | ⚠️ |
| Grupo maior que um quarto | `booking-request.ts:112` | `landing-booking-request.test.mjs:40` | ✅ |
| · Seis pessoas | `booking-request.ts:112` | `landing-booking-request.test.mjs:40` | ✅ |
| Acomodação leva o pedido | `booking-request.ts:122`, `HotelSpaces.tsx:75` | `landing-booking-request.test.mjs:60`, `:65` | ✅ |
| · Datas escolhidas antes | `booking-request.ts:122` | `landing-booking-request.test.mjs:60` | ✅ |
| · Nada escolhido | `booking-request.ts:122` (mensagem anterior, palavra por palavra) | `landing-booking-request.test.mjs:65`, `tests/landing-content.test.mjs` | ✅ |

## Testes executados
- `cd frontend && npm run lint` → passou (sem avisos)
- `cd frontend && npm run test:reservation` → passou (182 testes, 0 falhas; 9 deles desta change). Depois do ajuste de idade, `tests/landing-*.test.mjs` → passou (20 testes)
- `cd frontend && npx tsc --noEmit -p .` → passou
- `cd frontend && npx next build` → passou; o CSS final mantém `@starting-style` e `allow-discrete`
- Navegador (Chrome headless, `next dev`, 1440px e 390px; `window.open` interceptado). Escolher 10/12/2026 a 15/12/2026, adicionar uma criança, enviar sem idade, escolher 4 anos e enviar abre a mensagem "Entrada: 10/12/2026 · Saída: 15/12/2026 (5 noites) · Hóspedes: 2 adultos e 1 criança (4 anos)". O link "Consultar o Luxo" leva o mesmo pedido com "Luxo". Enviar vazio abre o calendário e marca as datas em vermelho. Os dias antes de hoje aparecem desabilitados. Nenhum erro no console.

## Observabilidade
Não se aplica: a change é só de tela. Ela não toca `backend/src/modules/whatsapp/`, `agents/` nem rota nenhuma. O pedido sai do navegador como link `wa.me`, e nada é gravado ou logado.

## Ressalvas
- O bloqueio de dias passados no calendário e o envio pelo botão não têm teste automatizado; o projeto não tem teste de componente para a landing. Foram conferidos no navegador, conforme acima.
- "Hoje" vem do relógio do navegador do visitante. Um relógio errado no aparelho muda quais dias aparecem bloqueados; a recepção confere as datas na conversa.
- Aviso do audit antes desta verificação: "completa sem verification.md", resolvido por este arquivo.
