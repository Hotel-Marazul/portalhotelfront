## Decisões

### 1. Agente Agno no serviço agents
`agno==3.3.4` com `OpenAIResponses`, mesmo modelo e esforço de raciocínio do WhatsApp (`WHATSAPP_AI_MODEL`, `WHATSAPP_AI_REASONING_EFFORT`). Sem `db` do Agno: o histórico curto (6 mensagens) continua em `AssistantSessions` no backend e vai como mensagens na entrada. `tool_call_limit=4`, `telemetry=False` e `AGNO_TELEMETRY=false` (a telemetria do Agno sairia com nomes de hóspedes), `debug_mode=False` e logger `agno` em WARNING (argumentos das ferramentas têm nomes). Rota `POST /assistant/chat` (com `X-API-Key`), limite de 50 s. As rotas `/assistant/plan` e `/assistant/answer` saem.

### 2. Autorização das ferramentas
A cada pergunta o backend assina um token com o `JWT_SECRET` existente: `aud=assistant-tools`, `scope=assistant:read`, `sub` e papel de quem perguntou, `jti` da pergunta, validade de 2 minutos. Nenhum segredo novo. O token vai ao agents no corpo, e o agente o recebe em `dependencies` (com `add_dependencies_to_context=False`): ele nunca entra no prompt nem nas mensagens enviadas ao modelo.

As ferramentas chamam `/internal/assistant-tools/*`, montado fora de `/api`. O Caddy só encaminha `/api/*` e `/health` ao backend, então essas rotas não são alcançáveis de fora; o agents usa `http://backend:5000` pela rede do Compose (`BACKEND_INTERNAL_URL`). Cada chamada precisa de:
- `X-API-Key` igual ao `AGENTS_API_KEY`;
- o token com `aud` e `scope` certos e não vencido;
- o `jti` de uma pergunta ainda em andamento. Ao terminar a pergunta, o `jti` deixa de valer, mesmo dentro dos 2 minutos.

O `authMiddleware` recusa qualquer token com `aud` (o token das ferramentas não vale como sessão), e as rotas internas recusam o token de sessão. Até 6 chamadas por pergunta.

### 3. O que vai para o modelo e o que vai para a tela
Cada rota interna devolve ao agente só fatos compactos: número do quarto, categoria, capacidade, datas, status, nome do titular, quantidade de pessoas, se há saldo a pagar (sim/não) e observações passadas por `sanitizeAssistantText` (telefone, e-mail e CPF omitidos). Valores em dinheiro não vão para o modelo. Ao mesmo tempo, o backend guarda na pergunta em andamento o cartão completo (com o saldo em R$ e os ids). A resposta final ao navegador é o texto do agente mais esses cartões. O atalho "Nova reserva" é montado a partir dos ids e datas que a ferramenta de fato devolveu, nunca do texto do modelo. O texto do agente com `R$` continua recusado.

### 4. Regras das consultas
- **Disponibilidade:** `findAvailableRooms` (mesma regra da Nova reserva: status que bloqueiam, manutenção, quarto e categoria ativos, capacidade sem colchão extra) e `resolveReservationStayPeriod` (horários de entrada e saída). Sem saída informada, é uma noite. Até 31 noites. Se nenhum quarto serve no período todo, consulta noite a noite e lista os quartos livres em parte das noites.
- **Movimento do dia:** as mesmas consultas da tela Hoje: entradas e saídas da data sem canceladas; hospedados de hoje = `EmAndamento`; para outra data, reservas ativas que atravessam a noite. Para hoje, quartos `precisa_limpar` e em manutenção.
- **Busca:** nome do titular (como a lista de reservas), até 8 resultados, mais recentes primeiro, com saldo do detalhe da reserva.
- **Reserva aberta:** o id vem da tela pelo backend, dentro do token. O modelo nunca escolhe o id.
- Datas: o modelo recebe `hotelToday` e o fuso, converte "5 de janeiro" em `AAAA-MM-DD` e a resposta repete a noite consultada.

### 5. Atalho "Nova reserva"
`/reservas?nova=1&quarto=<id>&entrada=AAAA-MM-DD&saida=AAAA-MM-DD`. `ReservationInitialValues` ganha `roomId`; o modal aplica o quarto depois de carregar a disponibilidade, e só se ele estiver livre nas datas.

### 6. Registro
Backend: `assistant_turn` com `requestId`, resultado, duração e nomes das ferramentas usadas; `assistant_tool` com ferramenta, status e duração. Agents: `assistant_agent_failed` com o tipo do erro. O texto da pergunta e os argumentos (nomes de hóspedes) não vão para o log.

## Impacto

| Área | Toca? | Risco | Como desfazer |
|---|---|---|---|
| Backend: rotas | Sim: `/internal/assistant-tools/*`, serviço do assistente | Rota interna exposta por engano | Fora de `/api`, que é o único caminho que o Caddy encaminha; API key + token + `jti` vivo; teste na matriz de segurança |
| Agents (FastAPI) | Sim: Agno, ferramentas, `BACKEND_INTERNAL_URL` | Reabre o acesso do agents ao backend, retirado em a52b650 (outubro) | Só leitura, só 4 consultas, sem credencial fixa; desligar `ASSISTANT_ENABLED` corta tudo |
| Frontend | Sim: balão, cartões, atalho no modal | Modal abrir com quarto ocupado | Quarto só é aplicado se estiver na disponibilidade carregada |
| Banco | Não | — | — |
| Papéis | Recepção e gerente usam | Recepção ver financeiro consolidado | Só o saldo de cada reserva, que a recepção já vê |
| Preço | Não | — | — |
| Dados pessoais / IA | Nomes, datas e observações vão à OpenAI | Telefone/CPF nas observações | `sanitizeAssistantText`; dinheiro não vai; telemetria do Agno desligada |
| Produção | Compose: `ASSISTANT_ENABLED=true`, `BACKEND_INTERNAL_URL`, `AGNO_TELEMETRY=false` | Custo de IA | Limite de 100 perguntas/dia por pessoa e 6/minuto |
| Rollback | Reverter o código ou `ASSISTANT_ENABLED=false` | — | Sem dado gravado |
