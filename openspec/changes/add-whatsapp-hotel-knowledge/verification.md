# Verificação local — 2026-10-31

**Estado:** implementação local; 17/19 tarefas concluídas. Aceite integrado e verificação adversarial completa pendentes. Não aprovada para arquivamento/deploy.

## Escopo entregue

- Base do hotel em `/whatsapp/base`: modelos e fatos, criação/edição/desativação por gerente, leitura conforme papel, paginação, busca, conflito de versão e estados de rede.
- `/` no composer: pesquisa, teclado/toque, prévia, campos pendentes, seleção de reserva, inserção para revisão. Enter no menu não envia; Escape mantém texto; URLs não abrem o menu.
- Rascunhos separados por conversa em memória; resposta tardia não sobrescreve digitação. Não há persistência de conteúdo de hóspede em localStorage.
- Backend expande allowlist e revalida usuário/conversa, modelo, reserva, fatos e lacunas antes do envio vinculado. O envio manual anterior continua válido e editável pela recepção.
- Fatos internos/inativos ficam fora do payload de IA. Fatos públicos têm limite de 30/12000 caracteres; cache de sugestão é invalidado por mudança desse contexto. Preço e disponibilidade mantêm validadores operacionais.
- Schema aditivo, sem dados demonstrativos: duas tabelas de biblioteca, metadados de expansão com TTL de 24 horas e coluna de hash em sugestões. Sem novo provedor, identidade de serviço ou segredo.

## Evidências

| Validação | Comando / ferramenta | Resultado |
|---|---|---|
| Baseline backend | `cd backend && npm test` | 97/97 |
| Baseline frontend | `cd frontend && npm run test:reservation` | 157/157 |
| Backend final | `cd backend && npm run build && npm test` | build e 102/102 |
| Frontend | `npm run lint`, `npx tsc --noEmit --incremental false`, `npm run build` em frontend | aprovados; rota `/whatsapp/base` gerada |
| Frontend completo | `cd frontend && npm run test:reservation` | 159/159 |
| WhatsApp focado | `cd frontend && npm run test:whatsapp` | 21/21, inclui view e respostas rápidas |
| Agents | `AGENTS_API_KEY=<fixture sintética> uv run --no-project --with pytest --with-requirements agents/requirements.txt python -m pytest agents/tests -q` | 14/14; um aviso de depreciação anyio/Starlette |
| SQL/API/Evolution simulada | `cd backend && npm run test:integration:db -- whatsapp-quick-replies whatsapp-suggestions whatsapp-outbound whatsapp-retention whatsapp-roles whatsapp-schema whatsapp-disabled` | 7/7 arquivos, 7 testes |
| Navegador Chromium | `cd frontend && npm run test:whatsapp:browser` com Playwright externo e servidor QA em loopback | admin e receptionist; 1440×900 e 390×844; API inteiramente simulada |
| Revalidação nesta retomada | Integrações WhatsApp no PostgreSQL 16 descartável; `npm run test:whatsapp`; Playwright com API simulada; contratos IA (`test_whatsapp_schemas.py`, `test_whatsapp_router.py`) | PostgreSQL 16: 7/7 arquivos; frontend: 21/21; navegador: admin e receptionist passaram; IA: 11 passaram |
| Fixture adversarial sintética | `pytest tests/test_whatsapp_router.py::test_fake_model_validates_and_clips_outputs -q`; `node --import tsx --test src/modules/whatsapp/suggestions.test.ts` | 1/1 e 2/2; confirma separação do fato hostil, instrução explícita de dado não confiável e validador de preço |
| OpenSpec e diff | `openspec validate add-whatsapp-hotel-knowledge --strict`, `git diff --check` | ver relatório final da execução |

O teste de navegador é reproduzível em `frontend/tests/browser/whatsapp-quick-replies.mjs`. Requer Playwright disponível, ou `PORTALHOTEL_PLAYWRIGHT_MODULE` apontando para seu módulo externo, `PLAYWRIGHT_CHROMIUM_EXECUTABLE` opcional e `PORTALHOTEL_QA_URL` (padrão http://127.0.0.1:3313). Nesta execução usei Playwright temporário via npm cache, sem adicionar dependência ao projeto. Todas as requisições `/api` são interceptadas, inclusive envio: nenhuma mensagem real.

O teste de integração novo usa `tests/integration/whatsapp-quick-replies.test.ts`, exige DB_NAME com sufixo `_test` e roda no harness descartável do projeto. Testa inicialização idempotente preservando modelo, 403, duplicidade, edição obsoleta, fatos internos, lacunas, expansão alheia, idempotência/autoria, reserva de outro cliente, datas corretas e reserva alterada depois da prévia. O teste de sugestões inspeciona o payload público enviado ao agente simulado e a invalidação do cache.

## Isolamento e limitações

- A execução inicial usou PostgreSQL **18.6** temporário. Nesta retomada, os 7 grupos de integração WhatsApp passaram também em um container PostgreSQL **16** descartável (`postgres:16`), sem volume persistente e com dados/credenciais sintéticos. Isso fecha a verificação de compatibilidade de versão para esses testes, mas não equivale ao aceite integrado no ambiente do hotel.
- A rodada ampliada inicialmente não tinha usuários bootstrap esperados por testes antigos. Ajustei somente o ambiente descartável com usuários/senhas sintéticos e a repetição passou 7/7. Nenhuma credencial real foi usada nas fixtures.
- O Python do sistema não tinha pytest e a suíte completa precisa de AGENTS_API_KEY: usei ambiente uv temporário e chave sintética, sem editar `.env` ou versões do projeto.
- Navegador com API simulada e API/PostgreSQL 16 foram verificados separadamente. Não foi executado o roteiro do navegador ligado ao backend e ao banco descartável, nem ao ambiente real do hotel; tarefa 5.2 continua aberta.
- A fixture adversarial sintética confirma que o fato hostil chega como dado separado e que o prompt instrui o modelo a ignorá-lo. O validador determinístico de preço passou. Não encontrei validador equivalente de disponibilidade no fluxo de sugestões; por isso, tarefa 4.5 continua aberta até revisar essa lacuna. Não houve chamada a modelo real, que permanece uma avaliação distinta e não substituída pelos testes sintéticos.
- Nenhum Docker Compose, migração no ambiente real, reinício de serviço existente, envio real, commit, push ou deploy foi executado. A retomada encontrou as alterações locais na branch `main`; o PostgreSQL 16 usado na verificação foi criado e encerrado como container descartável.
- Mudanças do Graphify existentes foram preservadas; atualização estrutural executada. Extração semântica de documentação permanece pendente.

## Ativação e rollback

Antes de ativar, validar o DDL aditivo e as integrações num PostgreSQL 16 descartável equivalente ao ambiente do hotel. Fazer backup e aplicar o mecanismo de inicialização com autorização operacional. Backend compatível antes de frontend; agents aceita a ausência do novo campo. Cadastrar somente conteúdo real verificado pelo gerente; nenhum modelo ou política é semeado automaticamente.

Rollback: retornar as versões anteriores de aplicação preservando tabelas e registros novos. Não apagar a biblioteca nem fazer DROP como rollback imediato. Expansões vencidas são removidas pela retenção diária e por novas expansões do usuário.

## Agentes e skills

Sem subagentes. Fluxo: openspec-apply-change, incremental-implementation, test-driven-development, git-workflow-and-versioning, frontend-ui-engineering, api-and-interface-design, security-and-hardening e revisão local por code-review-and-quality. Falhas de ambiente foram tratadas seguindo debugging-and-error-recovery.

Documentação antiga ainda menciona Next.js 15 e ausência de testes, mas o pacote instalado é Next.js 16.4.3 e as suítes acima existem; não alterei essa documentação geral fora do escopo. Não há declaração de aceitação operacional.
