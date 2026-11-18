## Why

As sugestões de resposta do WhatsApp saem longas e repetitivas: a mediana é de 141 caracteres, contra 39 nas mensagens que a recepção manda pelo celular. Elas repetem a composição do grupo e as datas que o hóspede acabou de mandar, listam até 4 categorias × 2 regimes e começam sempre com "Olá, Fulano!". A recepção acaba reescrevendo ou descartando a sugestão.

## What Changes

- A sugestão passa a ter no máximo 200 caracteres. Hoje são 600. O serviço de IA corta no fim da última frase que couber, sem quebrar trecho a completar nem valor.
- Num orçamento, a sugestão traz no máximo 2 opções com o total do período e termina perguntando qual o hóspede prefere. Entram as que o hóspede citou; se ele não citou nenhuma, as duas mais baratas.
- O tom continua cordial e formal, sem emoji. A saudação pelo nome só aparece quando o hotel ainda não respondeu na conversa.
- A sugestão não repete as datas nem a composição do grupo que o hóspede informou. Pode só dizer, de forma curta, a que período o preço se refere.
- Sem mudança na validação de preço (todo R$ continua igual a um total do backend), no contrato com o backend (que aceita até 600 caracteres), no banco ou na tela.

## Capabilities

### New Capabilities

Nenhuma.

### Modified Capabilities

- `whatsapp-reply-suggestions`: acrescenta tamanho máximo, limite de opções no orçamento, regra de saudação e proibição de repetir o que o hóspede informou.

## Impact

- `agents/prompts/whatsapp_suggest.md`: instruções de tamanho, tom, orçamento e saudação.
- `agents/whatsapp/suggest.py`: corte em 200 caracteres no fim de frase e indicação de que o hotel já respondeu.
- `agents/tests/`: casos sintéticos do corte e do payload.
- Backend, frontend, banco, papéis, preço e produção: sem mudança. Para desfazer, basta reverter o commit.
