## Context

- `calculateReservationPricing` (`backend/src/utils/reservation.ts`) escolhe a diária: meia pensão usa `half_board_price` sem olhar ocupação; café usa `single_price ?? couple_price` para solteiro. É a única função de preço, usada por reservas, cotação (`rooms.routes.ts`) e WhatsApp (`facts.service.ts`).
- Adicionais vêm de `pricing_rules.price` com `billing_basis` (`per_daily`/`per_stay`). A regra é escolhida por idade e `catalog_code` da temporada (`marazul-summer-reported-2026-10-26`).
- Tarifas especiais (`rate_plans`/`rate_plan_prices`) já têm preço por categoria × regime × ocupação; combinação vazia não é oferecida. O plano diário aceita saída na data final.
- `clients` tem `full_name, cpf, email, fone, automovel, placa`.
- Produção em 07/12/2026: 4 categorias com os valores de Natal/Ano Novo como padrão, 4 regras de idade de verão, nenhuma tarifa especial, nenhuma reserva.

## Decisions

### 1. Solteiro com meia pensão
Coluna `categories.single_half_board_price NUMERIC(10,2) NULL CHECK (> 0)`. Meia pensão de solteiro = `single_half_board_price ?? half_board_price`. Café de solteiro continua `single_price ?? couple_price`. Campo vazio = paga o de casal, igual a hoje.

### 2. Adicional por regime
Coluna `pricing_rules.half_board_price NUMERIC(10,2) NULL CHECK (>= 0)`. `price` passa a ser o valor com café. Com meia pensão o cálculo usa `half_board_price ?? price`. Vazio mantém o comportamento atual. Vale também em tarifa especial, porque a regra de idade é a mesma.

### 3. Natal e Ano Novo como tarifa especial
Plano `daily` "Natal e Ano Novo 2026/2027", sem período, mínimo 1 noite. Preço de solteiro cadastrado explicitamente (Simples/Standard com os valores de solteiro; Luxo/Super Luxo com o valor de casal), porque plano sem combinação recusa a cotação.

### 4. Aplicação dos valores
Script `backend/src/db/activate-season-2026-27-rates.ts`, numa transação com lock consultivo: atualiza as 4 categorias (e `rooms.daily_price`), as 4 regras de idade (valores, meia pensão, `per_daily`), cria o plano se não existir e grava auditoria. Guarda os valores anteriores no payload do catálogo de temporada, como o script de verão. Rodado uma vez em produção depois da publicação.

### 5. Endereço do hóspede
Colunas `clients.address TEXT NOT NULL DEFAULT ''`, `city TEXT NOT NULL DEFAULT ''`, `state TEXT NOT NULL DEFAULT ''` (UF: vazio ou 2 letras maiúsculas, validado no zod). Opcionais em criação e edição, incluídos na auditoria de alteração.

### 6. Diária especial sem período
`rate_plans.valid_from/valid_until` passam a aceitar NULL. Constraint `rate_plans_dates_by_mode`: diária sem datas, pacote com as duas. A migração de inicialização zera as datas das diárias existentes. O cálculo central só confere datas no pacote. `facts.service.ts` cota apenas pacotes, para a IA não oferecer preço de feriado fora de época. A tela de cadastro esconde as datas na diária.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas e serviços | Sim: categorias, regras de idade, clientes, reservas, cotação, fatos do WhatsApp | Campo novo não chegar ao cálculo em algum caminho | Testes da função central; os três caminhos já chamam a mesma função |
| Frontend | Sim: Tarifas (categoria, regra), nova reserva, ficha do hóspede | Tela de Tarifas passar de 1440×900 | Uma coluna a mais na tabela, conferida na tela |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: 5 colunas nulas/vazias | Nenhum dado existente muda até o script | Colunas aditivas; reverter o código as ignora |
| Papéis | Gerente (`admin`) edita tarifas; recepção cadastra hóspede | Recepção editar preço | Rotas de categoria e regra já exigem `admin` |
| Preço (`calculateReservationPricing`, `pricing_rules`) | Sim | Cobrança errada de solteiro ou criança | Testes com os cenários da spec; snapshot preserva reservas |
| Contrato de API | Aditivo: `singleHalfBoardPrice`, `halfBoardPrice` na regra, `address/city/state` | Cliente antigo sem os campos | Todos opcionais |
| Produção | Script de valores rodado uma vez | Valores errados no ar | Script guarda os valores anteriores; backup do banco antes |
| Rollback | Reverter o código e rodar o script anterior (`activate-summer-tariffs`) | Plano especial continua cadastrado | Desativar o plano em Tarifas |
| Tarifas especiais sem período | Sim: `rate_plans` com datas nulas na diária | A recepção aplicar preço de feriado fora de época; código antigo exige datas (NOT NULL) | A escolha é explícita na reserva e fica no snapshot; para reverter, cadastrar as datas de novo antes de voltar o código |

## Risks / Trade-offs

- Uma hospedagem de 18/12 a 22/12 fica toda no preço padrão. A gerência pode criar outra tarifa especial se precisar.
