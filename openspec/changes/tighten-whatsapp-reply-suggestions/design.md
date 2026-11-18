## Context

A sugestão é gerada pelo serviço de IA (`agents/whatsapp/suggest.py`) com o prompt `agents/prompts/whatsapp_suggest.md` e normalizada em `normalize_suggestion_output`, que hoje corta em 600 caracteres no meio do texto. O backend valida as partes (até 600 caracteres e todo R$ igual a um total dos fatos) e descarta a sugestão que falhar. Motivação: ver proposal.md, seção Why.

## Goals / Non-Goals

**Goals:** limitar a sugestão a 200 caracteres sem gerar texto quebrado; tirar do modelo a decisão de saudar pelo nome, que hoje depende de ele perceber se o hotel já respondeu.

**Non-Goals:** mudar o limite do backend (600 continua sendo o teto do contrato); mudar a triagem; aprender o estilo pelas mensagens da recepção.

## Decisions

1. **Limite no serviço de IA, não no backend.** O corte fica em `normalize_suggestion_output`, com constante `SUGGESTION_MAX_CHARS = 200`. O backend continua aceitando até 600, então um agents antigo e um novo funcionam com o mesmo backend. A alternativa de baixar o limite no backend foi descartada: exigiria deploy coordenado e não traz ganho, já que quem gera o texto é o agents.
2. **Corte no fim de frase.** Depois de montar as partes, se o texto passar de 200, o serviço remove partes do fim e corta a última parte de texto (não gap) no último `.`, `?` ou `!` que caiba. Um trecho gap nunca é cortado ao meio: ou entra inteiro, ou sai. Se nada couber até um fim de frase, cai no corte simples atual, que já é o comportamento de hoje. A alternativa de pedir de novo ao modelo foi descartada por custo e latência.
3. **Indicação de resposta do hotel calculada no código.** O payload ganha `hotelAlreadyReplied`: verdadeiro quando alguma mensagem do histórico enviado tem `direction = "outbound"`. O prompt usa esse campo para decidir a saudação pelo nome. É mais confiável do que pedir ao modelo para inferir isso das mensagens.
4. **Orçamento com até 2 opções definido no prompt.** A escolha das opções (as citadas pelo hóspede ou as duas mais baratas) fica no prompt, porque os fatos já trazem os totais por categoria e regime. A validação de preço do backend continua garantindo que nenhum valor seja inventado.

## Risks / Trade-offs

- [O modelo pode ainda escrever mais que 200] → o corte em fim de frase garante o teto; o teste cobre texto longo com gap no fim.
- [Corte remove a pergunta final do orçamento] → o prompt pede para a pergunta caber nos 200; se o corte remover a pergunta, a recepção completa. A validação do 2.1 confere isso com o modelo real.
- [Prompt mais restritivo pode piorar respostas a perguntas complexas] → a recepção ainda edita antes de enviar; o aceite com o modelo real compara exemplos antes e depois.

## Migration Plan

Deploy só do serviço `agents`. Sugestões já geradas continuam como estão; as novas seguem a regra. Rollback: reverter o commit e reiniciar o `agents`.
