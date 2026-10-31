## Implementação
- [x] Confirmar diária especial e pacote fechado com o usuário.
- [x] Criar catálogo vazio, migração aditiva e API autenticada com edição por gerente e versão.
- [x] Integrar cálculo central, validade, ocupação, adicionais e pacote sem diária artificial.
- [x] Persistir snapshot e incluir plano na idempotência da criação.
- [x] Cadastrar e editar planos na tela Tarifas.
- [x] Selecionar planos na criação e edição de reservas e exibir seus totais.
- [x] Incluir cotações compatíveis nos fatos do WhatsApp.

## Entrega
- [x] Compilar backend e tipos do frontend.
- [x] Conferir lint e atualização estrutural do Graphify.
- [x] Recriar serviços e mostrar formulário das duas modalidades no navegador.
- [ ] Aceitação integrada de cadastro/cotação/reserva com dados isolados, incluindo concorrência e histórico.

Evidência local: backend compilado; frontend compilado em cópia isolada com Webpack (o standalone temporário tem aviso de tracing por node_modules externo); lint e tipos do frontend aprovados. Containers recriados; /health e /categoria responderam 200. Formulário exibido nas duas modalidades no navegador autenticado, sem gravar preços fictícios ou reservas. A aceitação integrada permanece pendente e não foi tratada como concluída.
