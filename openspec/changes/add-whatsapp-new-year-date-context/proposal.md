# Contexto de datas para reservas de Ano Novo no WhatsApp

## Why

Na conversa do exemplo, enviada em 24/10/2026, o hóspede pergunta se pode ficar “do dia 31 até dia 4” e em seguida pergunta “ou é dia 5?”. A sugestão atual pede entrada e saída genericamente, sem reconhecer que o assunto é a temporada de Ano Novo. A data de envio da mensagem permite identificar o ano da próxima virada, mas a saída continua ambígua.

## What Changes

- A triagem e a sugestão usam o `sentAt` da mensagem recebida relevante para interpretar o ano de datas sem mês/ano.
- Em contexto de nova hospedagem, o padrão “dia 31 até dia 4/5”, enviado entre outubro e dezembro e sem mês/ano explícito, identifica a temporada de Ano Novo: entrada em 31/12 do ano da mensagem e saída em 04/01 ou 05/01 do ano seguinte.
- Se a pessoa mencionar as duas saídas, a triagem mantém as datas faltantes e a sugestão pergunta especificamente qual saída prefere, citando o período reconhecido. Se o hotel propuser uma das saídas com datas explícitas e o hóspede responder afirmativamente, a triagem considera o período proposto confirmado.
- A recepção pode pedir uma nova análise da conversa aberta; a leitura anterior e a sugestão visível são substituídas enquanto a nova triagem roda.
- O agente não escolhe uma saída ambígua nem afirma preço, disponibilidade ou reserva confirmada sem fatos operacionais validados.

## Capabilities

- Modifica `whatsapp-ai-triage`.
- Modifica `whatsapp-reply-suggestions`.

## Out of Scope

- Criar ou alterar reservas automaticamente.
- Inferir datas para outros padrões numéricos ambíguos.
- Alterar regras de disponibilidade, preço ou o calendário operacional do backend.
- Chamar um modelo externo durante testes locais.
