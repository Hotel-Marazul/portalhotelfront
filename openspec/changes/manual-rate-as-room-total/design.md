## Context

- `calculateReservationPricing` (`backend/src/utils/reservation.ts`): `dailyRateOverride` substitui só a diária base (solteiro/casal); cada acompanhante pago soma a regra de idade por cima. Com `ratePlan`, a diária manual é recusada ("Tarifa especial não permite diária manual"), e o zod (`validatePricingAdjustment`) também recusa.
- A edição preserva a diária manual (`preserveManualRate`) só sem tarifa especial, lendo `base_daily_rate`. Pacote grava `dailyRate = null`, então não há de onde preservar.
- O snapshot de preço é reaproveitado enquanto o hash da entrada (quarto, datas, hóspedes, tarifa, diária manual, desconto) não muda.
- A troca de quarto pela agenda (`buildMovePayload`, `gaps.ts`) mantém o preço mandando `dailyRateOverride = dailyRate`.

## Decisions

### 1. Diária manual = total do quarto por noite
Com `dailyRateOverride`, `additionalDailyTotal` e `additionalStayTotal` ficam em zero. A validação da regra de idade de cada hóspede continua, porque a ocupação segue registrada e pode voltar a ser cobrada se o valor manual for retirado.

### 2. Tarifa especial com valor manual
- Diária especial: `dailyRate = dailyRateOverride`, `baseTotal = dailyRateOverride × noites`.
- Pacote: `dailyRate = null`, `baseTotal = dailyRateOverride` (total do pacote).
- Tarifa ativa, datas do pacote e mínimo de noites continuam conferidos. O valor cadastrado na tarifa para aquela combinação deixa de ser obrigatório quando há valor manual.
- O snapshot guarda a tarifa (`ratePlan`) com o valor cadastrado, ou o manual quando não há cadastro, e `priceSource = "manual"`.

### 3. Preservar o valor manual na edição
`preserveManualRate` passa a valer também com tarifa especial, desde que a tarifa da edição seja a mesma da reserva. O valor preservado é `base_daily_rate` ou, no pacote, `pricing_snapshot.baseTotal`.

### 4. Troca de quarto pela agenda
`buildMovePayload` manda `dailyRateOverride = dailyRate + additionalDailyTotal + additionalStayTotal / noites`, arredondado em centavos. Assim o total do hóspede não muda na troca, com a regra nova.

### 5. Tela
Campo "Diária total do quarto", ou "Total do pacote" quando o pacote está escolhido, liberado com tarifa especial. Escolher uma tarifa não apaga mais o valor digitado.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: validação zod, preservação na edição | Valor manual sumir ao editar reserva com tarifa | Teste de integração de edição com tarifa especial |
| Frontend | Sim: nova reserva, edição, agenda | Recepção achar que o valor é só do casal | Rótulo "Diária total do quarto" e explicação no campo |
| Agents (FastAPI) | Não | — | — |
| Banco | Não | — | — |
| Papéis | Não muda: recepção e gerente fazem ajuste com motivo | — | — |
| Preço (`calculateReservationPricing`) | Sim: diária manual deixa de somar adicionais | Reserva antiga com diária manual e adicionais perder os adicionais ao ser editada (datas ou hóspedes) | Snapshot é mantido sem mudança; ao editar, o resumo mostra o total novo antes de salvar |
| Contrato de API | Mesmo campo `dailyRateOverride`, significado novo | Cliente antigo mandar diária de casal | Só o portal usa o campo |
| WhatsApp / IA | Não: cotação da IA não usa valor manual | — | — |
| Rollback | Reverter o código | Reservas criadas com o total manual seriam recalculadas somando adicionais ao editar | Snapshot preserva o total enquanto nada muda |
