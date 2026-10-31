# Design: contexto de datas de Ano Novo

## Decisões

1. Usar o `sentAt` da mensagem de entrada relacionada ao pedido como referência para escolher o ano. `hotelToday` continua representando o dia da análise e serve para expressões como “hoje” e “amanhã”; não substitui a data em que a mensagem foi enviada.
2. Limitar a inferência sem mês/ano ao padrão de hospedagem “31 até 4/5” quando a mensagem foi enviada entre outubro e dezembro. Um mês ou ano escrito pelo hóspede sempre prevalece.
3. Converter a data de envio para o fuso do hotel antes de determinar o ano.
4. Quando há as alternativas 04/01 e 05/01, manter `checkIn` e `checkOut` ausentes e `dates` em `missingFields`. A lista `requests` pode registrar as alternativas para a sugestão pedir somente a confirmação da saída.
5. A sugestão reconhece o Réveillon 2026/2027 no exemplo enviado em 24/10/2026, mas pergunta se a saída é 04/01/2027 ou 05/01/2027. Não transforma essa interpretação em disponibilidade ou reserva.
6. A triagem lê mensagens de entrada e saída em ordem cronológica. Uma resposta afirmativa à proposta imediatamente anterior do hotel resolve as datas propostas; se a proposta não trouxer o ano, ele vem do pedido recebido e do contexto de virada.
7. A reanálise é uma ação autenticada da recepção. Em uma transação, ela invalida a sugestão visível da última mensagem recebida e agenda nova triagem. A busca de sugestão não pode reutilizar a leitura antiga enquanto a triagem estiver pendente ou rodando.
8. Triagem e sugestão compartilham a seleção das últimas 100 mensagens, mantendo no máximo 8.000 caracteres totais e 2.000 por mensagem. O trecho enviado é contínuo e cronológico: ao atingir o orçamento, a seleção para, sem pular mensagens intermediárias e juntar propostas e respostas desconectadas. Isso corrige o corte anterior nas últimas 20 mensagens, que excluía a proposta e o aceite no exemplo.
9. Mensagens consecutivas do hotel podem compor uma proposta única, incluindo datas em uma mensagem e “Pode ser?” na seguinte. Assuntos posteriores sem mudança de datas não desfazem o aceite.
10. Durante a atualização, se o serviço antigo rejeitar especificamente o limite de mensagens com HTTP 422 (`messages`, `max_length=20`), o cliente repete a requisição com as últimas 20 mensagens, usando a mesma cota e prazo. O histórico ampliado só passa a valer após reiniciar os agentes; outros erros de validação não autorizam essa repetição.
11. O contexto enviado aos agentes omite identificadores CPF/CNPJ e substitui mensagens com chaves Pix ou instruções bancárias por um marcador. A conversa persistida e os timestamps permanecem intactos. Essa proteção é aplicada antes do corte por tamanho; as propostas de datas continuam no contexto.

## Limites

- A regra depende do contexto de hospedagem e de uma faixa de dias que cruza o fim do ano; números 31 e 4/5 em outro contexto não bastam.
- Os testes locais verificam o contrato, o timestamp e as instruções enviadas ao modelo. Eles não provam a resposta de um modelo real; isso exige avaliação separada com dados sintéticos.
- A disponibilidade e os preços continuam sob responsabilidade do backend.
