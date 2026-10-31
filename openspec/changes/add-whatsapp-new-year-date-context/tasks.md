## 1. Instruções e contrato

- [x] 1.1 Adicionar caso sintético para a data de envio, alternativa de saída e período 2026/2027 nos testes do serviço de IA.
- [x] 1.2 Atualizar os prompts de triagem e sugestão para usar `sentAt`, reconhecer a virada e manter a saída ambígua como pergunta.
- [x] 1.3 Confirmar no contrato que, sem datas resolvidas, a sugestão recebe fatos operacionais vazios e é instruída a não afirmar preço, disponibilidade ou reserva.
- [x] 1.4 Rodar testes focados, validar OpenSpec e atualizar Graphify.
- [x] 1.5 Usar a confirmação do hóspede à proposta explícita anterior do hotel para resolver a saída de Ano Novo.
- [x] 1.6 Adicionar ação autenticada para enfileirar nova triagem, invalidar a sugestão antiga e atualizar o cartão após a leitura.
- [x] 1.7 Rodar testes focados, validar OpenSpec e atualizar Graphify.
- [x] 1.8 Confirmar no WhatsApp autenticado que a reanálise desta conversa exibe as datas confirmadas antes de qualquer envio.
- [x] 1.9 Compartilhar histórico de até 100 mensagens entre triagem e sugestão, mantendo 8.000 caracteres e trechos contínuos; cobrir proposta/aceite anteriores às últimas 20 mensagens.
- [x] 1.10 Manter compatibilidade com o contrato de 20 mensagens durante a atualização do serviço, sem duplicar a cota de IA.

## 2. Aceite do modelo

- [ ] 2.1 Avaliar com modelo real usando somente conversa sintética equivalente ao exemplo; registrar modelo, saída e se manteve as alternativas de checkout. Não usar conversa real de hóspede.

## Execution Notes — 2026-10-31

As tarefas 1.1–1.4 passaram localmente: a suíte do serviço de IA passou com 15 testes, OpenSpec estrito passou, `git diff --check` passou e Graphify foi atualizado estruturalmente. A avaliação 2.1 com modelo real continua pendente; nenhum conteúdo de hóspede foi enviado a um provedor externo.

## Extensão — 2026-10-31

A regra agora reconhece uma resposta afirmativa à proposta explícita anterior do hotel. O cartão também tem a ação autenticada **Reanalisar**, que agenda triagem nova e não reutiliza a leitura antiga. Os testes focados, build, lint, OpenSpec e Graphify passaram. A confirmação visual e a saída do modelo para a conversa autenticada ainda dependem de acionar a ação na sessão da recepção; esta sessão de preview abriu em `/login`.

## Diagnóstico do histórico — 2026-10-31

A tela autenticada foi acessada posteriormente. A sugestão exibiu 31/12/2026–05/01/2027, mas a leitura lateral permaneceu sem datas. Foi encontrado um corte nas últimas 20 mensagens em ambos os carregadores, excluindo a proposta e o aceite anteriores. O carregamento agora é compartilhado, com até 100 mensagens e o mesmo orçamento de 8.000 caracteres. Os prompts também cobrem a pergunta enviada separadamente da mensagem com datas.

Validação desta extensão: 5 testes do backend passaram (contexto e compatibilidade), build TypeScript passou e 6 testes do contrato Python passaram. A suíte de rotas Python não terminou nesta sessão e foi interrompida; não é evidência de aprovação. O Docker retornou permissão negada, impedindo reiniciar os agentes. A tarefa 1.8 permanece aberta até aplicar o novo contrato no processo e repetir a reanálise autenticada. Nenhuma mensagem à hóspede foi enviada nesta extensão.

## Aceite integrado — 2026-10-31

Com o acesso ao Docker restabelecido, os serviços `agents-marazul` e `backend-marazul` foram reiniciados. O contrato Python carregado aceita 100 mensagens. O diagnóstico do contexto desta conversa confirmou 48 mensagens, 2.665 caracteres e a presença da proposta e do aceite. Identificadores CPF/CNPJ e mensagens com chaves/instruções bancárias são omitidos no contexto; os dados originais da conversa não são alterados.

A ação **Reanalisar** foi acionada na aba autenticada. A nova **Leitura da IA** exibiu **31/12/2026 a 05/01/2027 · 5 noites**, 2 adultos e 2 crianças (6 e 10 anos), sem aviso de datas faltantes. A tarefa 1.8 está concluída. Evidência visual: `/tmp/portalhotel-ia-datas-confirmadas.jpg`. Nenhuma mensagem foi enviada e nenhuma reserva foi criada ou alterada. A avaliação sintética de modelo da tarefa 2.1 permanece pendente.

Após a proteção dos identificadores, os 5 testes do seletor de contexto e o build TypeScript passaram. Com o acesso restabelecido, a suíte antes interrompida foi concluída: 15 testes de rotas e contratos Python passaram, com um aviso de depreciação da dependência Starlette/AnyIO.
