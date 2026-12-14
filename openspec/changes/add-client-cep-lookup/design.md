## Decisions

### 1. Colunas em `clients`
`cep TEXT NOT NULL DEFAULT ''` (8 dígitos ou vazio), `neighborhood TEXT NOT NULL DEFAULT ''`, `lives_abroad BOOLEAN NOT NULL DEFAULT FALSE`, `country TEXT NOT NULL DEFAULT ''`. `address` passa a ser rua, número e complemento.

### 2. Busca pelo backend
`GET /api/cep/:cep` (autenticada; recepção, gerente e administrador). O CSP do portal só libera `connect-src` para a própria API. O backend consulta `https://viacep.com.br/ws/<cep>/json/` com 4 s de limite e, se falhar (rede, 5xx, tempo), `https://brasilapi.com.br/api/cep/v2/<cep>`. Os dois dizerem "não existe" dá 404. Os dois fora do ar dá 503, e a recepção preenche à mão. A resposta é normalizada para `{ cep, street, neighborhood, city, state }`, e os textos externos são cortados no tamanho das colunas. O resultado fica em cache na memória (até 1000 CEPs, 24 h), para não repetir a consulta.

### 3. Check-in
Na transição para `EmAndamento`: titular com `lives_abroad` precisa de `country`; os outros precisam de CEP com 8 dígitos. A mensagem diz o que completar no cadastro.

### 4. Tela
`ClientFields` (cadastro do hóspede e cliente novo na reserva): o CEP vem primeiro e, com 8 dígitos, preenche rua, bairro, cidade e UF, sem apagar o que a recepção já digitou no mesmo campo depois da busca. "Mora fora do Brasil" troca CEP e UF por País.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: cliente, rota de CEP, check-in | Serviço externo lento travar o formulário | Limite de 4 s, reserva na BrasilAPI, preenchimento manual |
| Frontend | Sim: formulário do hóspede | Sobrescrever o que a recepção digitou | Só preenche com o resultado da busca do CEP digitado |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: 4 colunas aditivas | Nenhum dado muda | Colunas sem uso |
| Papéis | Todos os que cadastram hóspede | — | — |
| Reserva / check-in | Sim: titular precisa de CEP ou país | Hóspede antigo sem CEP trava no balcão | Mensagem clara; o CEP se completa em segundos pelo cadastro |
| Dados pessoais / serviço externo | Só o CEP sai, sem nome nem id | Exposição do CEP ao provedor | Sem cookies e sem dado do hóspede; HTTPS |
| Rollback | Reverter o código | Colunas ficam | Sem efeito |
