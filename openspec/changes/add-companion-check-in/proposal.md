# Acompanhantes no check-in e menores (ECA)

## Why

No check-in a recepção precisa registrar quem está no quarto: nome, nascimento e documento de cada acompanhante, inclusive das crianças. Quando a diária manual já cobre o grupo, esse cadastro não pode mudar o valor. Pedido de 14/12/2026. Também é a change 2 do plano de 19/11/2026: o ECA (art. 82) proíbe hospedar criança ou adolescente sem os pais ou responsável, salvo autorização.

## What Changes

- Cada acompanhante ganha **data de nascimento**, **CPF** e **outro documento** (RG, certidão de nascimento, passaporte: tipo e número em texto). A idade passa a sair da data de nascimento, calculada na data de entrada.
- **Check-in só passa** quando todo acompanhante tem nome, data de nascimento e CPF ou outro documento.
- **Menores de 18 anos** precisam do vínculo: filho(a) do titular, sob guarda ou tutela do titular, pai ou mãe entre os acompanhantes, ou acompanhado com autorização dos pais. No último caso, a recepção marca "autorização conferida", e o sistema grava quem conferiu e quando. Sem isso, o check-in não passa.
- Os dados podem ser preenchidos antes, na criação ou na edição, e são exigidos no check-in.
- Com **diária manual**, cadastrar ou completar acompanhantes não muda o valor (já vale desde `manual-rate-as-room-total`). Sem diária manual, a ocupação continua definindo o preço, como hoje.
- O CPF do acompanhante aparece mascarado, como o do titular. Editar sem reenviar o CPF mantém o que está gravado.

## Capabilities

### New Capabilities

- `companion-check-in`: identificação dos acompanhantes e regra dos menores no check-in.

## Impact

Banco (colunas em `reservation_guests`), validação e gravação de hóspedes nas rotas de reserva, regra do check-in, aba Hóspedes do detalhe da reserva.

## Non-goals

- FNRH digital e Cadastur (decisão de 19/11/2026).
- Foto ou arquivo de documento e da autorização assinada.
- Nacionalidade, sexo, endereço ou profissão do acompanhante.
