# Contrato e impacto

O contrato atual de requests recebe rótulos para decisões: Categoria,
Alimentação, Nome da reserva e Cidade. O prompt distingue decisões de ofertas,
comparações e escolhas revogadas. O backend só resolve categoria com igualdade
normalizada inequívoca contra o catálogo ativo; alimentação é allowlist.
Conflitos e nomes desconhecidos permanecem sem escolha definida.

facts.booking contém category {id,name}|null, mealPlan|null,
reservationName|null e city|null. Não contém CPF. A cotação continua sendo
calculada pelo backend, limitada às escolhas quando definidas, sem trocar de
categoria quando não houver disponibilidade. DTOs antigos continuam aceitos.

O detalhe autenticado adiciona reading.booking e reading.registration.cpf.
CPF é extraído apenas de mensagem recebida com rótulo explícito CPF, validado
pela regra do cadastro e devolvido mascarado, com status received ou invalid
e messageId de origem. Nunca é colocado em facts, prompts ou logs.
Contato é o telefone conhecido do WhatsApp, não uma identidade presumida.
Nome da reserva pode diferir do nome de exibição do contato.

## Impacto

Sem migração, novos provedores, alterações de credenciais ou modelo de IA.
Sem cadastro, vínculo ou reserva automáticos. Disponibilidade e preços
continuam snapshots da leitura; criação de reserva revalida os dados.
Extração depende do contexto disponível e de requests limitados a cinco itens
de 40 caracteres. A recepção confere os dados antes da operação.
