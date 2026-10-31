## Context

Ver proposal.md para motivação. O grafo aponta ReplyComposer, WhatsappWorkspace, whatsapp.routes.ts, facts.service.ts e suggestions.service.ts como pontos de integração. A leitura atual confirma que Enter envia e Shift+Enter quebra linha; o seletor `/` precisa consumir Enter antes do envio. buildConversationFacts já consulta preços e disponibilidade no backend. O protótipo WhatsappBase.dc.html mistura fatos automáticos, informações editáveis e exemplos fictícios.

## Goals / Non-Goals

**Goals:** entregar modelos úteis sem chamada à IA, manter regras operacionais no backend e integrar apenas fatos autorizados às sugestões.

**Non-Goals:** motor de templates executável, RAG novo, scheduler, automação de envio e alterações em preço/pagamentos. Rotinas do protótipo ficam explicitamente para a próxima change.

## Decisions

### Entregas e acesso

1. Modelos e `/`, incluindo a seção Respostas prontas da nova aba Base do hotel.
2. Fatos editáveis e contexto das sugestões, completando a mesma aba.
3. Em changes futuras: rotinas; mídia; notas internas e manutenção, nessa ordem de dependência a revisar.

Admin gerencia fatos/modelos; admin e receptionist consultam conteúdo publicado e expandem modelos. Fatos internos são visíveis apenas ao admin. Todas as rotas usam autenticação e verificação de papel no servidor. A aba pode existir para ambos, com edição somente para admin. O módulo desligado mantém a política atual de ocultação/bloqueio.

### Persistência e conflitos de edição

Propor tabelas whatsapp_hotel_facts (id, chave única, título, valor, visibilidade public/internal, ativo, versão, autoria, timestamps) e whatsapp_quick_replies (id, atalho único normalizado, título, corpo, ativo, versão, autoria, timestamps). Edição exige versão; conflito retorna 409 sem sobrescrever. Desativar preserva registro e impede novas expansões. Não armazenar senha Wi-Fi ou credenciais; informação pública como endereço ou chave Pix comercial pode ser cadastrada explicitamente pelo gerente. Não preencher exemplos automaticamente.

DDL aditivo e idempotente deve seguir o mecanismo real de inicialização do projeto, confirmado na implementação. Não executar inicialização contra banco persistente nesta etapa de planejamento. Autoria da última edição e timestamps não devem ser apresentados como trilha histórica completa.

### Contratos propostos

Rotas sob /api/whatsapp, com erros HTTP no padrão existente:

- GET /quick-replies?search=...: ativos para recepção, com paginação limitada a 50 por página; administração permite listar inativos.
- POST /quick-replies e PUT /quick-replies/:id: admin; atualização com versão, incluindo desativação.
- POST /conversations/:id/quick-replies/:replyId/expand: leitura autenticada sem envio; aceita reservationId opcional; retorna versão do modelo, partes de texto, lacunas e identificação da reserva selecionada.
- GET /hotel-knowledge: filtra fatos conforme papel; POST e PUT /hotel-knowledge/:id: admin, versão em edição.

Atalho: 2–40 caracteres, letras minúsculas sem acentos, números e hífen, armazenado sem `/`; rejeitar duplicado com 409. Título 1–100 e corpo 1–4000 caracteres, texto simples; fato tem chave 2–60 e valor 1–2000. Limitar pesquisa a 100 caracteres e rejeitar payloads extras. Valores finais respeitam o limite do envio já existente. Sem HTML, eval, expressão, acesso a objetos ou consulta externa em template.

### Variáveis e reserva

Allowlist inicial: {nome}, {quarto}, {entrada}, {saida}, {endereco}, {link_mapa}, {chave_pix}, {horario_entrada}, {horario_saida}. Novas variáveis exigem contrato e testes. Adiar {valor_sinal} até existir fonte determinística aprovada para o sinal; nunca assumir os 50% do protótipo.

{nome} vem do primeiro nome cadastrado, com nome do contato como fallback; sem ambos, lacuna. Campos operacionais vêm da reserva selecionada e vinculada ao contato; não usar simplesmente a primeira das três reservas retornadas pelos fatos atuais. Sem seleção, ficam como lacunas. Reserva de outro contato é recusada sem expor seus dados. Datas são formatadas no fuso do hotel; valores não são calculados pelo frontend nem pelo modelo.

POST expand não envia, não altera reserva e não chama IA. Lacunas usam representação estruturada reaproveitando o contrato de partes onde possível; a implementação precisa fechar o contrato de metadados no envio para o servidor também rejeitar lacunas pendentes. Não depender apenas de regex em colchetes. Guardar contexto de expansão por rascunho/conversa; alterar conversa descarta resposta tardia. Alteração da reserva ou versão do modelo exige nova expansão antes do envio de um rascunho ainda vinculado ao modelo. Texto manual continua usando o envio atual.

### Interação com `/`

No início do campo ou após espaço, `/` abre busca por título/atalho; não abrir dentro de URLs. Setas navegam, Enter seleciona sem enviar, Escape fecha preservando o texto. Clique/toque e teclado produzem a mesma prévia. Seleção substitui apenas o token, preserva texto anterior/posterior e foco. Resolução assíncrona não sobrescreve digitação mais recente. Fora do menu preservar Enter/Shift+Enter e IME. Mostrar erro com opção de tentar novamente, sem perder rascunho. UI responsiva e acessível segue tokens existentes, sem novos contadores fictícios do protótipo.

### Contexto de IA

Adicionar somente fatos ativos públicos ao payload de sugestão, limitado a 30 fatos e 12000 caracteres totais; selecionar chaves em ordem estável e indicar truncamento, sem cortar valores no meio. Não enviar dados internos. Conteúdo é dado não confiável, separado das instruções do prompt; não concede ferramentas ou permissões. Revalidar resposta com os validadores existentes e nunca tratar fato cadastrado como prova de preço/disponibilidade/status. Base vazia mantém fluxo atual e lacunas; indisponibilidade deve ser explícita, sem reutilizar silenciosamente conteúdo obsoleto.

## Impact

Frontend: nova página /whatsapp/base, WhatsappSubnav, ReplyComposer, WhatsappWorkspace e tipos/cliente HTTP. Backend: rotas/schema do módulo WhatsApp, serviços de fatos, sugestões e expansão, schema aditivo e testes de integração. Agents: contrato de sugestão e prompt. Sem alteração de identidade entre serviços, provedor ou segredos. Modelo é para um único hotel, conforme o projeto; não introduzir tenantId.

## Risks / Trade-offs

- [Fonte operacional ambígua] → reserva explícita e lacunas; nenhuma política financeira presumida.
- [Enter envia ao selecionar] → seletor intercepta primeiro e testes de teclado obrigatórios.
- [Vazamento de conteúdo interno] → filtro no servidor e teste do payload enviado à IA, inclusive por IDs diretos.
- [Texto editado por recepção] → preservar autoria e envio humano; não prometer impedir afirmações incorretas digitadas manualmente.
- [Documentação antiga] → .claude/CLAUDE.md afirma ausência de testes, mas há testes no grafo; confirmar scripts reais, sem instalar runner novo por essa nota.

## Migration Plan

Implementar schema aditivo e testar em banco isolado. Publicar backend compatível antes do frontend e integrar agents aceitando ausência dos novos campos. Rollback de aplicação deixa tabelas e dados preservados; não remover tabelas como rollback imediato. Ativação/DDL contra ambiente persistente e envio de mensagem real precisam de autorização operacional específica. Commit/push/deploy não fazem parte deste pedido de organização.

## Implementation Notes — 2026-10-31

- Expansões ficam em whatsapp_quick_reply_expansions por 24 horas, com usuário, conversa, modelo, reserva, hash do contexto e nomes das lacunas. Não guardam texto da mensagem ou valores preenchidos. A retenção diária e a próxima expansão do usuário removem registros vencidos.
- A API de envio recebe quickReplies: [{ expansionId, fillings }], no máximo 10; verifica propriedade, validade, contexto atual e preenchimento antes de gravar ou chamar Evolution. Texto manual preserva o contrato anterior.
- A prévia pede o preenchimento estruturado antes de inserir no rascunho. O usuário continua revisando e editando o texto; nenhum modelo envia sozinho. Rascunhos e metadados permanecem separados por conversa, somente em memória da tela.
- A sugestão recebe hotelKnowledge separado dos fatos operacionais e um hash invalida sugestões exibidas em cache após mudança dos fatos públicos. Contratos Python aceitam payloads antigos sem esse campo.
- O DDL segue initializeDatabase e só foi executado em PostgreSQL 18.6 descartável, acessível por socket Unix. Não foi executado contra o PostgreSQL 16 do hotel. Esta diferença de versão continua um limite da evidência.
