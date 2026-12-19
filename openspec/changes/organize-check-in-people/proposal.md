## Why

No check-in de uma reserva com acompanhantes, a recepção se perde. A reserva costuma nascer com nome e telefone do titular, e o resto aparece aos poucos:

- "Iniciar hospedagem" devolve um problema por vez (o primeiro que o backend acha). Corrige, clica de novo, aparece o próximo.
- Faltando o CEP do titular, o sistema sai da reserva e abre o cadastro do cliente.
- Para completar um acompanhante, a recepção entra em "Editar" (datas, preço, alimentação e hóspedes juntos) e vê todos os acompanhantes abertos ao mesmo tempo, cada um com uns 8 campos, inclusive a regra de preço.

## What Changes

- **Aba Hóspedes como lista de pessoas.** Fora da edição, cada pessoa ocupa uma linha (titular primeiro), com o que falta para o check-in ("falta: nascimento, documento") ou "completo". Clicar abre só aquela pessoa; uma aberta por vez.
- **Completar sem sair da reserva.**
  - Titular: CEP (com a busca de endereço que já existe) ou "mora fora do Brasil" + país, salvo no cadastro do cliente ali mesmo.
  - Acompanhante: nome, nascimento, CPF, outro documento e, para menor, vínculo e autorização. Salva só aquela pessoa.
  - Regra de preço, incluir e tirar acompanhante continuam em "Editar".
- **Pendências de uma vez.** Antes do check-in, o topo da lista diz quantos dados faltam e leva ao primeiro. "Iniciar hospedagem" com pendência abre a aba Hóspedes na primeira pessoa incompleta em vez de bater no backend; o backend continua conferindo tudo.
- **Erros do backend no check-in** (titular ou acompanhante), na reserva ou no Hoje, também abrem a pessoa certa na lista, sem ir para o cadastro do cliente.
- **Continua igual:** as regras do que é exigido no check-in; o modo "Editar" com o editor atual; o preço só muda se a idade mudar (o backend recalcula como hoje).

## Capabilities

### Modified Capabilities

- `companion-check-in` (na change `add-companion-check-in`): requisito novo, "Pendências do check-in por pessoa".

## Impact

- **Frontend:** `ReservationDrawer.tsx` (aba Hóspedes, botão de check-in, erros), `app/dashboard/page.tsx` (erro do titular no Hoje), componente novo `reserva/CheckInPessoas.tsx`, funções puras em `reserva/acompanhantes-data.ts` com teste.
- **Backend:** não muda. Salvar uma pessoa usa `PUT /api/reservations/:id` (o preço é preservado quando idade e regra não mudam) e `PUT /api/client/:id`.
- **Banco, Agents, produção:** não mudam.
