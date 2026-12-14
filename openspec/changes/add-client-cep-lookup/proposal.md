# CEP no cadastro do hóspede

## Why

A recepção digita cidade e UF à mão e erra. Com o CEP, o endereço se preenche sozinho. Pedido de 14/12/2026: o CEP é opcional no cadastro e obrigatório no check-in. Hóspede que mora fora do Brasil não tem CEP.

## What Changes

- O cadastro do hóspede ganha **CEP**, **bairro**, **"mora fora do Brasil"** e **país**.
- Ao digitar os 8 dígitos do CEP, o sistema busca o endereço e preenche **rua, bairro, cidade e UF**. Número e complemento continuam à mão.
- A busca passa pelo backend (`GET /api/cep/:cep`): primeiro o ViaCEP e, se ele falhar, a BrasilAPI. Os dois são públicos, gratuitos e usam HTTPS. Só o CEP sai do sistema.
- **Check-in** exige o CEP do titular. Quem mora fora do Brasil fica dispensado do CEP, mas precisa do país.

## Capabilities

### New Capabilities

- `client-address`: CEP, busca de endereço e exigência no check-in.

## Impact

Banco (4 colunas em `clients`), rotas de cliente, rota nova de CEP, regra do check-in, formulário do hóspede.

## Non-goals

- Validar o número da casa ou o complemento.
- Busca de CEP pelo endereço (o caminho inverso).
- Endereço dos acompanhantes.
