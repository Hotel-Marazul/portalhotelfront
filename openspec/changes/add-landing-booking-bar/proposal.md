## Why

Hoje quem quer se hospedar toca em "Consultar datas", cai no WhatsApp com uma mensagem genérica e a recepção precisa perguntar datas, quantas pessoas e a idade das crianças antes de cotar. O preço da temporada depende da idade de cada criança (até 2 anos grátis, 3–5, 6–11 e 12+), então essa ida e volta acontece em quase toda conversa. Sites de hotel resolvem isso com uma barra de datas e hóspedes logo na abertura.

## What Changes

- A abertura da landing ganha uma barra com entrada, saída, adultos e crianças, com a idade de cada criança.
- Ao enviar, a barra abre o WhatsApp do hotel com a mensagem já preenchida: datas com o ano, número de noites, adultos, crianças com idade e, acima de 4 pessoas, o aviso de que o grupo pode precisar de mais de um quarto.
- O botão "Consultar o …" de cada acomodação passa a levar as datas e os hóspedes já escolhidos na barra. Sem escolha, a mensagem continua a de hoje.
- A barra não cria reserva, não mostra preço nem disponibilidade e não chama o backend.

## Capabilities

### New Capabilities

- `landing-booking-request`: o visitante monta o pedido de estadia na landing e o envia pelo WhatsApp.

### Modified Capabilities

(nenhuma)

## Impact

- **Frontend:** `src/components/landing/` (nova barra, montagem da mensagem, links das acomodações) e `tests/`.
- **Backend, banco, agents, preço e papéis:** nada muda. A recepção recebe a mensagem no WhatsApp como hoje.
- **Produção:** nada muda. `wa.me` é um link comum, a política de segurança (CSP) não precisa mudar.
- **Dependências:** nenhuma nova; usa `react-day-picker` e `@radix-ui/react-popover`, já instalados.
- **Rollback:** reverter os commits; não há dado para migrar.
- **Fora do escopo:** escolher café da manhã ou meia pensão, mostrar preço ou disponibilidade, lembrar a última busca e reservar sem passar pela recepção.
