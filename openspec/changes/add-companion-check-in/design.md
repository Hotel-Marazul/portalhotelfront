## Context

- `reservation_guests`: `id, reservation_id, name, age, pricing_rule_id, created_at`. O titular é o cliente (`clients`, com CPF validado e mascarado para a recepção); `guests` são só os acompanhantes.
- O `PUT /api/reservations/:id` apaga e recria os acompanhantes quando `guests` vem no corpo. Os ids mudam a cada edição.
- O check-in (`POST /reservations/:id/transitions` para `EmAndamento`) exige nome com 2 letras e idade de cada acompanhante. A edição de reserva hospedada exige o mesmo.
- O preço usa `age`. Com diária manual, a ocupação não soma valor e a diária é preservada na edição.
- `isValidCpf` existe em `clients.schema.ts`.

## Decisions

### 1. Colunas
Em `reservation_guests`:
- `birth_date DATE NULL`
- `cpf TEXT NULL` (11 dígitos, validado)
- `document TEXT NOT NULL DEFAULT ''` (tipo e número livres)
- `guardian TEXT NULL CHECK (guardian IN ('child_of_holder','ward_of_holder','parent_in_group','authorized'))`
- `authorization_checked_by UUID NULL REFERENCES users`
- `authorization_checked_at TIMESTAMPTZ NULL`

### 2. Contrato do acompanhante
Entrada: `{ id?, name, age, birthDate?, cpf?, document?, guardian?, authorizationChecked?, pricingRuleId? }`.
- Com `birthDate`, o servidor calcula `age` na data de entrada e ignora a idade enviada.
- `id` de um acompanhante existente preserva o que não veio: `cpf` ausente mantém o gravado (a recepção só vê o mascarado); `""` apaga. O mesmo vale para `authorizationChecked`: ausente mantém, `true` grava quem e quando (se ainda não estava conferida), `false` apaga.
- O id é mantido na regravação, para o vínculo com o que estava gravado não se perder. Só valem ids de acompanhantes da própria reserva; outro id vira acompanhante novo.
- Vínculo diferente de autorização apaga a autorização conferida.

Saída: `birthDate`, `cpf` mascarado (`***.***.***-35`) ou `""`, `document`, `guardian`, `authorization: { checkedAt, checkedBy } | null`.

### 3. Regra do check-in
Uma função valida cada acompanhante no check-in e na edição de reserva hospedada: nome, nascimento, CPF ou documento; menor de 18 na data de entrada com `guardian`; `guardian = 'authorized'` com autorização conferida. A mensagem diz qual acompanhante e o que falta.

### 4. Reserva já hospedada
Na edição de reserva `EmAndamento`, só quem entra agora (sem id desta reserva) passa pela regra completa. Quem já estava no quarto continua só com nome e idade, para as reservas hospedadas antes desta mudança não travarem na edição (prorrogar, dar desconto). O ECA continua valendo para quem é adicionado durante a estadia.

### 5. Tela
Na aba Hóspedes, em edição, cada acompanhante ganha nascimento, CPF, documento e, quando menor, vínculo e "autorização conferida". A leitura mostra os dados e a autorização (quem e quando). O check-in que falha leva a recepção à aba Hóspedes com a mensagem.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: gravação de acompanhantes, check-in, DTO | Perder CPF gravado ao editar | Preservação por id, com teste |
| Frontend | Sim: aba Hóspedes do detalhe | Aba ficar longa | Campos extras só em edição; leitura em uma linha por pessoa |
| Agents (FastAPI) | Não: fatos do WhatsApp não leem acompanhantes | — | — |
| Banco | Sim: 6 colunas nulas ou vazias | Nenhum dado muda | Colunas aditivas |
| Papéis | Recepção e gerente cadastram e conferem | — | — |
| Reserva / check-in | Sim: check-in mais exigente | Recepção travada no balcão sem documento da criança | "Outro documento" aceita certidão; a mensagem diz o que falta |
| Preço | Só via idade calculada do nascimento, quando não há diária manual | Idade do nascimento diferir da informada e mudar o adicional | O resumo mostra o total antes de salvar; diária manual não muda |
| Dados pessoais (LGPD) | Sim: CPF e nascimento de menores | Exposição | CPF mascarado na resposta; não vai para log, WhatsApp nem assistente |
| Rollback | Reverter o código | Colunas ficam sem uso | Sem efeito |
