## 1. Preparação e contrato

- [x] 1.1 Conferir branch/working tree, fontes e scripts atuais; registrar baseline dos testes WhatsApp, sem modificar dados reais ou descartar trabalho local.
- [x] 1.2 Fechar DTOs de modelo, fato, expansão e metadados de lacunas no envio, incluindo validação server-side e concorrência; verificar contrato com casos de payload válido, inválido, versão vencida e IDs não autorizados.
- [x] 1.3 Revisar os protótipos locais e o guia da versão instalada do Next antes de escrever UI; registrar roteiro de aceite para desktop, celular e teclado, sem copiar dados fictícios.

## 2. Primeira entrega — modelos e expansão

- [x] 2.1 Adicionar schema idempotente de modelos com unicidade, versão e autoria; verificar criação repetida e preservação de registros em banco de teste isolado.
- [x] 2.2 Implementar schemas, serviços e rotas autenticadas de listar/criar/editar/desativar; testar 401, 403, 409, limites, paginação e exclusão de inativos para recepção.
- [x] 2.3 Implementar expansão determinística pela allowlist, com reserva explícita e lacunas; testar contato sem nome, ausência de reserva, múltiplas reservas, reserva alheia, variável desconhecida, modelo desativado e nenhuma chamada à IA/Evolution.
- [x] 2.4 Aplicar contrato das lacunas e revalidação de versão no envio vinculado a modelo; testar que API direta também bloqueia pendências e que texto manual mantém comportamento atual.

## 3. Primeira entrega — interface e `/`

- [x] 3.1 Criar aba Base do hotel com seção de modelos e edição apenas para admin; verificar persistência após recarga, permissão, vazio, carregamento, erro e conflito 409.
- [x] 3.2 Integrar seletor `/` com busca e prévia no ReplyComposer; testar setas, Enter selecionando sem envio, Escape, clique, toque, URL, IME e preservação do texto ao redor do token.
- [x] 3.3 Integrar escolha de reserva, lacunas e rascunho no workspace; testar troca de conversa e digitação durante expansão, falha de rede, conexão caída e ausência de vazamento entre rascunhos.
- [x] 3.4 Verificar primeira fatia ponta a ponta em ambiente de teste: cadastrar modelo, expandir, completar, revisar e enviar com Evolution simulada; confirmar mensagem única e autoria, sem enviar a contatos reais.

## 4. Segunda entrega — fatos e sugestões

- [x] 4.1 Adicionar schema e rotas de fatos com visibilidade, versão, autoria e desativação; testar unicidade, 403, 409 e ausência de fatos internos em respostas da recepção, inclusive por ID direto.
- [x] 4.2 Completar Base do hotel com fatos públicos/internos e fontes automáticas identificadas; verificar persistência, estados de rede e ausência de políticas, chaves ou contadores inventados.
- [x] 4.3 Integrar fatos públicos ativos à expansão; testar endereço e chave Pix presentes/ausentes e provar que fatos internos não entram no texto destinado ao hóspede.
- [x] 4.4 Estender contrato/prompt das sugestões com fatos limitados e separados das instruções; testar payload efetivo, ausência de dados internos, limite/truncamento, base vazia, falha de consulta e compatibilidade com payload antigo.
- [ ] 4.5 Verificar resistência a instruções inseridas em fatos com fixtures sintéticas; testar preservação dos validadores de preço/disponibilidade e ausência de novas ferramentas/permissões. Teste de modelo real, se necessário, fica identificado como validação distinta com custo.

## 5. Aceite e entrega

- [x] 5.1 Rodar build/testes relevantes do backend, lint/testes/build do frontend e pytest dos contratos alterados; registrar comandos reais, baseline, falhas e limitações, sem chamar teste estático de aceite integrado.
- [ ] 5.2 Executar roteiro no navegador em desktop/celular com usuários admin e receptionist de teste; verificar teclado, foco, rascunho, lacunas, desconexão e persistência. Nenhum envio real sem autorização específica.
- [x] 5.3 Documentar schema aditivo, compatibilidade e rollback preservando dados; atualizar decisão técnica e execução da change, validar OpenSpec e atualizar Graphify. Registrar extração semântica pendente se não executada.

## 6. Sequência posterior (fora das tarefas desta change)

Após o aceite: propor mensagens de rotina com gatilhos, fuso, deduplicação, cancelamento, revisão humana e política de envio definidos. Em seguida organizar add-whatsapp-media-reading e add-whatsapp-staff-tools em changes próprias. Não implementar essas funcionalidades implicitamente nesta lista.

## Execution Notes — 2026-10-31

17/19 tarefas concluídas. Na retomada, 4.5 recebeu fixture com instrução maliciosa e passou nos checks de separação do contexto e prompt; permanece aberta porque não há validação determinística equivalente para disponibilidade na resposta sugerida. O validador de preço existente passou. 5.2 permanece aberta: o navegador passou com API simulada e a API/persistência passou também em PostgreSQL 16 descartável, mas os dois caminhos ainda não foram exercitados juntos. Não chamar isso de aceite do ambiente real do hotel. Evidências e comandos em verification.md. Nenhum commit, push ou deploy foi executado.
