# Releitura da conversa do WhatsApp

O painel Leitura da IA oferece Reanalisar conversa, inclusive fora da fila.
A ação autenticada POST /api/whatsapp/conversations/:id/reanalyze força a
triagem sem enviar mensagens, cadastrar hóspedes ou criar reservas.

Ao abrir uma conversa, o frontend envia `{ "ifStale": true }`. O backend
reaproveita a leitura persistida por 24 horas, desde que nenhuma mensagem
tenha sido inserida depois dela e a última mensagem continue sendo a mesma.
Solicitações automáticas não duplicam uma triagem pendente ou em execução.
Mensagens recebidas novas, inclusive atrasadas, agendam nova triagem.

A triagem consulta até 1.000 mensagens recentes do histórico persistido.
Mantém o trecho recente e, quando necessário, uma janela de mensagens em
torno de um pedido antigo de hospedagem ou data. O contexto enviado continua
limitado a 100 mensagens e 8.000 caracteres; lacunas entre janelas são
marcadas explicitamente. Isso não equivale à leitura ilimitada do histórico.
As sugestões mantêm seu seletor atual de contexto recente.

O prompt preserva datas, hóspedes e categoria explicitamente solicitados
quando a conversa termina com agradecimentos. Nome de cadastro e cidade
podem aparecer nos pedidos extraídos, sem alterar automaticamente o contato.
CPF e dados de pagamento continuam sendo omitidos antes do envio ao modelo.

Validação: build do backend, tipos do frontend e lint. Em 31/10/2026, a ação
real no navegador atualizou a conversa de Mônica de Agradecimento / Sem datas
para Pedido de reserva, 05/01/2027 a 12/01/2027, 7 noites e 2 adultos. Também
extraiu Super Luxo, café da manhã, sacada, nome do cadastro e cidade. Nenhuma
mensagem foi enviada e nenhum cadastro ou reserva foi criado nessa validação.

## Decisões da reserva

O painel agora destaca categoria, alimentação, período, hóspedes e dados para
a reserva. Categoria/Alimentação em requests identificam decisões vigentes;
listas de preços e comparações não significam escolha. O backend resolve a
categoria no catálogo ativo e limita os fatos à categoria/regime definidos.
Uma escolha sem disponibilidade mostra zero, sem substituição automática.
Leituras anteriores sem facts.booking são renovadas ao abrir a conversa.

Nome da reserva e cidade são destacados separadamente do nome do contato.
CPF rotulado em mensagem recebida é identificado e validado localmente, sendo
exposto mascarado somente no detalhe autenticado, fora de facts e do modelo.
O telefone exibido é o contato do WhatsApp, sem presumir que seja do titular.
O quarto continua a definir pela recepção. A nova leitura de Mônica foi
conferida no navegador, incluindo cotação apenas de Super Luxo com café.

O botão Cadastrar hóspede abre o formulário com o Nome da reserva extraído
da conversa e o telefone do contato. Sem nome identificado para a reserva,
o campo fica vazio para a recepção informar o titular. O nome de exibição do
WhatsApp não é usado como nome do hóspede. Os valores são capturados ao abrir
o formulário, preservando edições durante o polling. CPF permanece para
conferência/preenchimento no cadastro, sem usar seu valor mascarado como CPF.
