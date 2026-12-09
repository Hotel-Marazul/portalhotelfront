## Context

- `reservations` não tem texto livre. O único texto é `price_override_reason`, obrigatório quando há ajuste de preço, com outra finalidade.
- `PUT /api/reservations/:id` recalcula o preço, exige `version` e recusa reservas Canceladas ou Concluídas. Usar esse caminho para uma anotação obrigaria a recepção a reabrir a edição de datas e preço.
- `reservation_events` já registra quem mudou o quê na reserva.

## Decisions

### 1. Coluna
`reservations.notes TEXT NOT NULL DEFAULT ''`. Vazio = sem observação. Limite de 1000 caracteres validado no zod, com `trim`.

### 2. Criação
`POST /api/reservations` aceita `notes` opcional, também com `deferDetails`. O texto entra na impressão digital de idempotência, para que repetir a criação com outro texto devolva 409, como os demais campos.

### 3. Edição separada
`PATCH /api/reservations/:id/notes` com `{ notes }`. Vale para qualquer perfil autenticado e qualquer status, inclusive Concluída e Cancelada (anotar o que aconteceu depois). Não muda `version` nem preço, para não invalidar uma edição de datas aberta em outra tela. Salvar o mesmo texto não grava evento. Quando muda, grava `notes_updated` com o texto anterior e o novo, na mesma transação, com `FOR UPDATE` na reserva.

O `PUT` não mexe em `notes`.

### 4. Tela
Nova reserva: campo de várias linhas no fim do formulário. Detalhe: bloco "Observações" no topo da aba Resumo, com botão para editar e salvar.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: criação, leitura, rota nova de observações | Texto não chegar em algum caminho de leitura | Teste de integração cobre criação, leitura e edição |
| Frontend | Sim: nova reserva, detalhe da reserva | Formulário passar da altura da tela | Campo de 2 linhas no fim do formulário, que já rola |
| Agents (FastAPI) | Não | — | — |
| Banco | Sim: 1 coluna com padrão vazio | Nenhum dado existente muda | Coluna aditiva; reverter o código a ignora |
| Papéis | Recepção, gerente e administrador escrevem | Nenhum: texto sem efeito em preço ou status | — |
| Preço / reserva | Não: `notes` fora do cálculo e da disponibilidade | — | — |
| Contrato de API | Aditivo: `notes` no DTO e no corpo da criação | Cliente antigo sem o campo | Opcional, padrão vazio |
| Dados pessoais | Texto livre pode conter dado do hóspede | Ir para log ou IA | Não vai para log, para fatos do WhatsApp nem para o assistente |
| Rollback | Reverter o código | Coluna fica no banco | Sem efeito |

## Risks / Trade-offs

- Duas pessoas editando a observação ao mesmo tempo: vale a última gravação. Aceito: o histórico guarda o texto anterior.
