> **Substituída em 2026-12-14 por `add-reception-assistant-agent`.** O balão passou a usar um agente Agno com ferramentas de leitura; o fluxo planejador + resposta, o rascunho de resposta rápida e a leitura do WhatsApp no balão saíram do código. As tarefas abertas abaixo não serão feitas.

## Primeiro marco aprovado
- [x] 1. Registrar escopo, contratos, impacto e critérios do plano aprovado.
- [ ] 2. Implementar contratos e endpoints internos Python com testes simulados.
- [ ] 3. Extrair leituras operacionais de reservas preservando os endpoints existentes.
- [ ] 4. Implementar gateway autenticado, limites, sessões, consultas e fontes; testar isolamento e falhas.
- [x] 5. Implementar provider, balão, painel e ciclo de requisições no frontend.
- [x] 6. Registrar contexto da agenda/lista e reserva aberta, inclusive dentro do modal.
- [ ] 7. Executar testes, builds, lint e validação de browser desktop/celular com fontes reais ou ambiente controlado.
- [ ] 8. Registrar observabilidade e verificação, atualizar ADR e Graphify.

## Depois do primeiro aceite
Expansões de hóspedes, quartos, indicadores e WhatsApp terão consultas e critérios específicos. Não integram este primeiro marco.

## Continuação de implementação
- [x] Completar AssistantWidget e ligar ao AppShell autenticado.
- [x] Registrar filtros da Agenda/lista e reserva selecionada; restaurar contexto ao fechar detalhe.
- [x] Preparar resposta rápida com prévia editável e gravação explícita de admin pela API existente.
- [x] Manter cancelamento, limite de mensagens em memória e rótulo de contexto por turno.
- [x] Conferir build do backend, tipos/lint do frontend e endpoints no runtime local.
- [ ] Aceitar visualmente no navegador e exercitar consultas e prévia com IA.

Testes automatizados não executados nesta continuação, pois não foram solicitados. Itens anteriores que incluem execução de testes permanecem abertos; criação dos arquivos por si só não comprova sua aprovação.

Evidência da continuação: backend compilado, tipos e lint do frontend aprovados; sintaxe dos módulos Python conferida. Frontend /reservas respondeu 200; API do assistente sem sessão respondeu 401; health interno dos agents autenticado respondeu 200; planejador com payload inválido respondeu 422 sem chamar o modelo. Flag local confirmada ativa. A ferramenta de navegador informou que o uso local está desativado nas configurações do Work: não houve aceite visual nem consulta real à IA nesta etapa. Nenhuma resposta rápida foi cadastrada e nenhuma mensagem foi enviada durante a implementação.


## Correção após relato de falha
- [x] Reproduzir a recusa do provedor e identificar combinação incompatível de modelo/raciocínio.
- [x] Aplicar o mesmo modelo e medium do WhatsApp conforme confirmação explícita do usuário.
- [x] Propagar a conversa selecionada por contexto validado, com leitura estruturada e fonte.
- [x] Compilar backend e conferir tipos/lint do frontend.
- [x] Registrar resultado da consulta real completa após reiniciar agents.

Validação real da correção: chamada autenticada interna ao planejador respondeu HTTP 200. Em seguida, a função de aplicação assistantMessage foi chamada em diagnóstico local com uma identidade efêmera de recepção, a conversa já existente e a pergunta sobre o que foi planejado. Executou planejador, leitura no banco e resposta da IA sem erro; retornou período 31/12/2026–05/01/2027, composição de hóspedes/pedidos e fonte wa. Nenhuma reserva, cadastro ou mensagem foi gravada. Essa checagem não substitui aceite visual nem ensaio do login no navegador.
