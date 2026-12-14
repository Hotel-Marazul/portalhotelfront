## Implementação
- [x] 1. Backend: token das ferramentas, rotas internas (disponibilidade, movimento do dia, busca, reserva aberta) com cartões guardados na pergunta, com testes de integração e de segurança.
- [x] 2. Agents: agente Agno com as quatro ferramentas e `POST /assistant/chat`, com testes (modelo falso, token fora das mensagens); saem `/assistant/plan` e `/assistant/answer`.
- [x] 3. Backend + frontend: o balão usa o agente; resposta com cartões e atalho "Nova reserva" que preenche o modal; saem rascunho de resposta rápida e leitura do WhatsApp do balão, com testes.
- [x] 4. Compose (`ASSISTANT_ENABLED`, `BACKEND_INTERNAL_URL`, `AGNO_TELEMETRY`), regra do CLAUDE.md/AGENTS.md, `.mente` (decisão técnica) e `add-contextual-assistant` marcada como substituída.

- [x] 4a. Observabilidade: motivo da falha (`reason`) no log `assistant_turn`, com teste do caminho de erro.

## Entrega
- [ ] 5. Rodar `openspec-observe` e `openspec-verify`.
- [ ] 6. Publicar em produção.
