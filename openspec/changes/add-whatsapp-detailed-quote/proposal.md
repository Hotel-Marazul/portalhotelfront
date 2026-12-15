# Orçamento detalhado na sugestão do WhatsApp

## Why

A sugestão de resposta do WhatsApp dá só o total do período ("Simples só café R$ 1.440,00"). A recepção quer mostrar ao hóspede de onde sai o valor: a diária do casal, o adicional de cada criança ou adulto extra, a diária total e só então o total, além de avisar quando resta pouco quarto. E o agente nunca cota a tarifa de Natal e Ano Novo, porque ela não tem período: em 18 a 20/12 (sexta a domingo) ele oferece a tabela normal, quando o hotel cobra a tarifa especial. Pedido de 15/12/2026.

## What Changes

- **Formato do orçamento** (sugestão do WhatsApp):
  - "Temos 1 quarto Simples disponível." O número só aparece com 1 ou 2 quartos livres na categoria; com mais, "temos disponível".
  - Para cada opção (até 2: as citadas pelo hóspede ou as duas mais baratas): diária base (casal ou solteiro) + cada adicional com a idade ("criança de 11 anos R$ 80,00", "adulto adicional R$ 120,00", "criança de 2 anos não paga") = diária total, e por último o total das N diárias. Termina perguntando qual prefere.
  - Resposta com preço vai até 450 caracteres; as demais continuam com até 200.
  - Todo R$ da sugestão precisa ser um valor calculado pelo backend (diária base, adicional, diária total ou total); senão a sugestão é descartada.
- **Regra de uso da tarifa especial**, cadastrada pelo gerente na tela Tarifas:
  - "Período das festas" (de/até): entrada dentro dele → a tarifa vale para a estadia inteira, qualquer duração.
  - "Fim de semana de até N diárias": fora das festas, estadia de até N diárias que inclui a noite de sexta ou de sábado → tarifa especial; senão, tabela padrão.
  - Quando a regra se aplica, o agente cota só a tarifa especial; sem valor para a categoria, volta para a tabela padrão.
- O agente recebe o dia da semana das datas da estadia e de hoje.

## Capabilities

### New Capabilities

- `whatsapp-detailed-quote`: orçamento detalhado na sugestão e escolha da tarifa especial pelo período das festas e pelo fim de semana curto.

## Impact

Banco (3 colunas em `rate_plans`), API e tela de tarifas, `facts.service.ts` e validação de preço em `suggestions.service.ts`, prompt e limite de tamanho no serviço agents.

## Non-goals

- A nova reserva escolher sozinha a tarifa especial (a recepção continua escolhendo).
- Preço por noite misturando tarifa especial e padrão na mesma estadia.
- Mudar o cálculo central de preço ou os pacotes.
