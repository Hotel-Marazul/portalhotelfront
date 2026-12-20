---
tags: [tecnico, arquitetura, adr]
---

# Decisões de Arquitetura (ADRs)

## ADR-001: Three-tier com comunicação HTTP

**Data:** (anterior ao projeto atual)  
**Status:** Aceito

**Contexto:** Sistema composto por frontend (Next.js), backend API (Express) e serviço de IA (FastAPI).

**Decisão:** Três containers independentes comunicando via HTTP sobre rede bridge Docker. Sem shared packages ou monorepo linking.

**Consequências:**
- (+) Serviços independentes — podem ser escalados separadamente
- (+) Linguagens diferentes por serviço (TS para app, Python para IA)
- (-) Latência de rede interna para cada chamada entre serviços
- (-) Sem tipagem compartilhada — duplicação de tipos entre frontend e backend

---

## ADR-002: PostgreSQL raw com `pg` pool (sem ORM)

**Data:** (anterior ao projeto atual)  
**Status:** Aceito

**Contexto:** Escolha de camada de acesso ao banco.

**Decisão:** `pg` pool com queries parametrizadas diretamente. Sem ORM (Prisma, TypeORM, Drizzle).

**Consequências:**
- (+) Controle total do SQL — queries otimizadas
- (+) Sem abstração que esconda comportamento do banco
- (-) Sem migrations automáticas — schema gerenciado manualmente em `init.ts`
- (-) Sem type safety automático das queries — tipos definidos manualmente em `models.ts`

---

## ADR-003: JWT via cookie httpOnly (não localStorage)

**Data:** (anterior ao projeto atual)  
**Status:** Aceito

**Contexto:** Estratégia de autenticação no frontend.

**Decisão:** JWT emitido como cookie httpOnly, não exposto ao JavaScript do browser.

**Consequências:**
- (+) Protege contra XSS — JS não pode ler o token
- (+) Cookies usam `httpOnly`, `sameSite=lax` e CORS com origens explícitas
- (-) Backend também aceita via header `Authorization: Bearer` para compatibilidade com agents service

---

## ADR-004: Transações DB com pool.connect() + BEGIN/COMMIT

**Data:** 2026-05-11  
**Status:** Implementado

**Contexto:** Reservas criam/atualizam múltiplas tabelas (`reservations` + `reservation_guests`) sem transação.

**Decisão:** Usar `pool.connect()` para obter cliente dedicado, envolver mutations em `BEGIN/COMMIT/ROLLBACK`.

**Referência:** `backend/src/db/seed.ts` já usa este padrão corretamente.

---

## ADR-005: Constraint PostgreSQL para prevenir overbooking

**Data:** 2026-05-11  
**Status:** Aceito e implementado em 2026-09-05

**Contexto:** Race condition entre verificação de disponibilidade e INSERT de reserva.

**Opção A:** `SELECT FOR UPDATE` no quarto dentro de transação — locking a nível de aplicação  
**Opção B:** Exclusion constraint com `tstzrange` — locking a nível de banco

**Decisão:** usar as duas camadas. A transação com `SELECT FOR UPDATE` fornece erro amigável pela API, e a constraint do banco garante integridade mesmo diante de concorrência ou outro caminho de escrita. Somente `Cancelada` deixa de bloquear datas; `Concluída` preserva a ocupação histórica.

```sql
-- Constraint aplicada pelo initializeDatabase
ALTER TABLE reservations 
ADD CONSTRAINT reservations_no_overlapping_stays
EXCLUDE USING GIST (
  room_id WITH =,
  tstzrange(check_in_date, check_out_date, '[)') WITH &&
) WHERE (status <> 'Cancelada');
```

---

## ADR-006: Testes sem framework adicional

**Data:** 2026-09-13
**Status:** Aceito

**Decisão:** Usar `node:test` para o backend, scripts Python executáveis para os agentes e `node:test` para a lógica isolada da agenda. Não adicionar Vitest/Jest apenas para cobrir funções puras.

**Motivo:** mantém a suíte pequena e compatível com os três runtimes; testes de integração usam PostgreSQL real quando disponíveis.

---

## ADR-007: Gateway autenticado para agentes

**Data:** 2026-09-13
**Status:** Implementado

O navegador chama `/api/agent/*` no backend com a sessão do usuário. O backend usa `AGENTS_API_KEY` para chamar o FastAPI, e o contexto do usuário iniciador é assinado. O FastAPI usa `BACKEND_BEARER_TOKEN` para retornar ao backend e aceita somente a allowlist operacional.

## ADR-008: Eventos e lançamentos append-only

**Data:** 2026-09-13
**Status:** Implementado

Cancelamentos, transições, alterações críticas e pagamentos geram eventos imutáveis. Correções financeiras são lançamentos `reversal` negativos relacionados ao original; nenhum caminho HTTP edita ou apaga o registro original.

## ADR-009: Inbox WhatsApp com Evolution e IA somente consultiva

**Data:** 2026-09-18
**Status:** Implementado em evolução incremental

O backend é a fonte de verdade do inbox WhatsApp e persiste eventos da Evolution antes de responder ao webhook. A idempotência usa `provider_message_id` e `client_request_id`; envio manual, sugestões e reconciliação permanecem transacionais. A Evolution é consultada por HTTP autenticado e o serviço de agentes recebe somente fatos sanitizados, sem CPF, telefone, e-mail, pagamentos ou acesso ao PostgreSQL.

A IA classifica e sugere, mas não envia mensagens nem calcula prioridade. Pontuação, disponibilidade, preços, overbooking, papéis e decisões de aprendizado ficam no backend. O portal exige usuário `admin` ou `receptionist`; propostas de regra exigem `admin` e eventos de decisão são append-only.

## ADR-010: Configuração do WhatsApp mediada pelo backend

**Data:** 2026-09-27
**Status:** Implementado localmente

A conexão do número, o QR Code e o diagnóstico operacional ficam em
`/whatsapp/configuracoes`, acessível somente ao papel `admin`. O navegador
nunca chama a Evolution diretamente: o backend cria ou reutiliza a instância,
reduz respostas externas a campos permitidos e devolve o QR temporário com
`Cache-Control: no-store`. Chaves, URLs privadas e segredos permanecem no
ambiente do servidor.

A desconexão usa logout e preserva instância, conversas e métricas. Os eventos
administrativos registram apenas identificador da operação, ação, resultado e
usuário. O painel expõe contagens agregadas e disponibilidade da IA em modo
assistido, sem conteúdo de mensagem ou dados do hóspede.

O webhook deve ser configurado por instância na Evolution para o endpoint
interno do backend, com o segredo `WHATSAPP_WEBHOOK_SECRET` no header
`x-webhook-secret` e somente eventos de mensagens e conexão. O Compose mantém
`WEBHOOK_GLOBAL_ENABLED=false`. O backend remove o campo de API key do envelope
antes de persistir o evento bruto para reprocessamento.

## ADR-011: Docker Compose numa VPS, CI/CD pelo GitLab

**Data:** 2026-10-28
**Status:** Decidido; pipeline em `.gitlab-ci.yml`, migração do repositório pendente

Produção roda com `docker-compose.prod.yaml` numa única VPS da Hostinger, sem Kubernetes.
Uma máquina não ganha disponibilidade com cluster, o k3s tiraria memória do Postgres e da
Evolution, e a sessão do WhatsApp não aceita réplicas. Reconsiderar com mais de um hotel ou
mais de uma máquina.

O repositório vai para o GitLab, onde a pipeline já está escrita:
- `frontend`, `backend`, `backend-integration` (Postgres como service, `run.ts` recria
  `portal_hotel_test` por arquivo) e `agents` rodam em todo push e MR, com segredos fictícios
  definidos no próprio arquivo.
- `deploy` roda no master, manual por enquanto, num runner instalado na VPS (tag
  `portalhotel-vps`, executor shell, usuário no grupo `docker`). Sobe o compose com
  `COMPOSE_PROJECT_NAME=portalhotel`, para os volumes não mudarem, e
  `--env-file /opt/portalhotel/.env.production`, que só existe na VPS. Termina quando
  `/health` do backend responde.

Preparar a VPS uma vez: instalar Docker e `gitlab-runner`, registrar o runner com a tag,
`usermod -aG docker gitlab-runner`, criar `/opt/portalhotel/.env.production` a partir de
`.env.production.example` (dono `gitlab-runner`, modo 600) e liberar só as portas 22, 80 e 443.

Pendente: backup diário do Postgres para fora da VPS.

## ADR-012: Administrador, sessão conferida no banco e histórico de auditoria

**Data:** 2026-11-19
**Status:** Implementado (change `add-platform-admin-role`)

**Perfil.** O dono entra como `platform_admin`, acima do Gerente (`admin`). Em vez de
acrescentar o valor novo em cada rota, `requireRole` deixa o `platform_admin` passar
onde a lista tem `admin`, e as checagens em linha usam `canManage` (backend em
`types/auth.ts`, frontend em `config/navigation.ts`). Uma rota nova com
`role === "admin"` deixaria o dono de fora: a matriz de segurança roda cada rota do
Gerente com o Administrador.

**Sessão.** O JWT leva `ver`, igual a `users.session_version`. O `authMiddleware` lê do
banco, por chave primária, a cada requisição: papel, nome, `active`,
`must_change_password` e `session_version`. O papel do token não vale para autorizar.
Desativar, redefinir senha e trocar a própria senha aumentam a versão, e as sessões
abertas caem na próxima requisição. Um carimbo de horário comparado ao `iat` foi
descartado: o `iat` tem resolução de segundos e deixaria passar um token emitido no
mesmo segundo da redefinição. Token sem `ver` é recusado, então todos entraram de novo
uma vez na subida. Falha do banco vai para o errorHandler (500), sem apagar o cookie.

**Senha provisória.** Com `must_change_password`, toda rota autenticada responde 403
`{ code: "password_change_required" }`, menos `GET /User/me` e
`POST /account/password`. O cliente HTTP do frontend leva para `/trocar-senha`.

**Histórico (`audit_events`).** `details` tem formato fixo por ação, tipado em
`modules/audit/audit.types.ts`. Mudanças gravam o registro pelo mesmo `client` da
transação (`recordAudit`): se o registro falha, a mudança é desfeita. O login grava em
melhor esforço (`recordLoginAttempt`), para uma falha da tabela não trancar ninguém
para fora. O `POST` de categoria passou a usar transação por isso. O CHECK das ações
só é recriado quando a lista muda, porque recriar revalida a tabela inteira.

**Travas.** Rebaixar ou desativar trava antes os Administradores ativos
(`FOR UPDATE`, em ordem de id) e depois o alvo. Dois Administradores se rebaixando ao
mesmo tempo: um passa, o outro recebe 409 (esperou a trava) ou 403 (já foi rebaixado).

**Rollback.** Antes de voltar o código, rodar
`UPDATE users SET role = 'admin' WHERE role = 'platform_admin';`. O código antigo
recusa o token desse papel. As colunas novas e `audit_events` podem ficar.

**Testes.** O usuário do bootstrap nasce Administrador, então o runner de integração
cria um Gerente de fixture em cada banco (`tests/integration/prepare-database.ts`).

## ADR-013: Financeiro por temporada

**Data:** 2026-11-19
**Status:** Implementado (change `add-financial-overview`)

**Tabelas.** `seasons` e `expenses`, criadas em `db/finance-schema.ts`.
- A sobreposição de temporadas é barrada pelo banco
  (`EXCLUDE USING gist (daterange(starts_on, ends_on) WITH &&)`), além de uma checagem
  com trava consultiva que devolve o nome da temporada que atrapalha. O `23P01` que
  sobrar de uma corrida é traduzido na própria rota, porque o `errorHandler` fala em
  conflito de quarto para esse código.
- A categoria é guardada como código, com CHECK da lista fixa em
  `modules/finance/expenses.schema.ts`. O rótulo em português fica no frontend.
- A despesa tem `version`: a edição manda a versão lida, e uma versão diferente dá 409.
  Anular grava `voided_at`, `voided_by` e `void_reason` e não volta.

**Recebido pelo check-in, não pela data do pagamento.** O dono decidiu que o sinal
pago antes da temporada conta nela. O resumo soma `reservation_payments` (estornos já
negativos) das reservas com check-in, no fuso do hotel, dentro de `[início, fim)`.

**Dinheiro.** `NUMERIC` no banco e somas no SQL. O texto vira número com duas casas
só na resposta, e o saldo é calculado em centavos.

**Histórico.** `season_created`, `season_updated`, `expense_created`,
`expense_updated` e `expense_voided` entram em `audit_events` pelo mesmo `client` da
transação.

**Rotas.** Todas com `requireRole("platform_admin")`: `/api/seasons`,
`/api/finance/summary`, `/api/expenses` e `/api/expenses/:id/void`.

## ADR-014: Consumo na conta da reserva, fora do total_price

**Data:** 2026-11-19
**Status:** Implementado (change `add-guest-consumptions`)

**Tabelas.** `consumption_items` (catálogo, desativação, nome único sem caixa) e
`reservation_consumptions` (nome, preço, quantidade e valor congelados no lançamento,
chave de idempotência por reserva, cancelamento com motivo). Os três itens iniciais só
entram com o catálogo vazio, então um item renomeado ou desativado não volta.

**Conta = `total_price` + consumos.** O consumo não é somado em `total_price`, que vem
de `calculateReservationTotal` e alimenta a receita por noite da Gestão. A view
`reservation_consumption_totals` (uma linha por reserva, só não cancelados) é a única
fonte do total de consumo. Usam a view: o detalhe da reserva (`consumptionsTotal`,
`balanceDue`, `financialException`), o limite do pagamento, `balances()` da Gestão, o
a receber do Financeiro e o diagnóstico de pagamento a mais. Ela entra por `LEFT JOIN`,
nunca juntando `reservation_consumptions` direto com `reservation_payments`, o que
multiplicaria as linhas.

**Lançamento.** A reserva é travada (`FOR UPDATE`) e o status conferido (`EmAndamento`
ou `Concluída`). A mesma chave devolve o lançamento existente (200), e a mesma chave
com outro conteúdo dá 409. Os eventos vão para `reservation_events`, não para
`audit_events`, que fica com o catálogo (`consumption_item_changed`).

## Padrão de transação DB (referência)

```typescript
// Padrão correto — baseado em seed.ts
const client = await pool.connect();
try {
  await client.query('BEGIN');
  
  const result = await client.query(
    'INSERT INTO reservations (...) VALUES ($1, $2, ...) RETURNING id',
    [...]
  );
  
  for (const guest of guests) {
    await client.query(
      'INSERT INTO reservation_guests (...) VALUES ($1, $2, ...)',
      [result.rows[0].id, ...]
    );
  }
  
  await client.query('COMMIT');
  return result.rows[0];
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
} finally {
  client.release();
}
```


## 2026-10-31 — Respostas prontas e Base do hotel no WhatsApp

A change `add-whatsapp-hotel-knowledge` adiciona modelos e fatos persistidos no backend, com edição por admin, versão otimista e conteúdo público consultável pela recepção. O `/` abre modelos; a prévia exige completar lacunas antes da inserção, e o envio continua humano.

Expansão e envio vinculados usam contexto por usuário/conversa e hash para detectar modelo, reserva ou fatos alterados. Variáveis são uma allowlist, não um motor de execução. Fatos internos nunca entram no contexto de sugestões ou expansão. Preço, disponibilidade e pagamentos continuam nas fontes operacionais; o cadastro não substitui essas regras. A IA recebe fatos públicos como dados, separados das instruções; isso não elimina a necessidade de avaliação adversarial do modelo.

Schema aditivo e validade de 24 horas para metadados de expansão; rollback de aplicação preserva dados. Implementação validada em banco temporário PostgreSQL 18.6 e navegador com APIs simuladas; ativação e aceite no ambiente do hotel continuam pendentes. Rotinas, mídia, notas internas e manutenção ficam em changes futuras.

## 2026-10-31 — Contexto de datas no WhatsApp

Triagem e sugestão compartilham um histórico cronológico contínuo de até 100 mensagens recentes, limitado a 8.000 caracteres totais e 2.000 por mensagem. O corte anterior em 20 mensagens excluía propostas de datas aceitas antes da discussão de categoria e pagamento. A proposta pode ocupar mensagens consecutivas do hotel, com o período seguido de “Pode ser?”; o aceite só resolve datas quando sua referência for inequívoca.

O ano de uma estadia sazonal sem ano explícito usa o timestamp da mensagem relevante no fuso do hotel. Datas ambíguas continuam ausentes; o backend permanece responsável por preço, disponibilidade e persistência. O contrato ampliado exige reinício dos agentes. Durante a atualização, uma rejeição explícita do limite antigo permite repetir com 20 mensagens sem uma segunda cota. O contexto omite CPF/CNPJ e mensagens com chaves Pix ou instruções bancárias, preservando os originais no sistema.

O aceite visual foi confirmado na conversa autenticada após o reinício e a ação Reanalisar: a leitura lateral exibiu 31/12/2026–05/01/2027, 5 noites, sem datas faltantes. A avaliação sintética de modelo continua pendente em `add-whatsapp-new-year-date-context`.

## Tarifas comerciais flexíveis — 2026-10-31

Planos de diária especial e pacote fechado ficam separados do regime de alimentação. O catálogo inicia vazio; somente a gerência cadastra valores. A recepção escolhe explicitamente a tarifa na reserva. Pacotes exigem as datas exatas e têm base cobrada uma vez, `dailyRate: null` e `baseTotal` explícito. Adicionais por idade mantêm a cobrança diária ou por hospedagem já cadastrada. O snapshot guarda versão e valores; alterações não financeiras preservam o preço salvo. Novas cotações financeiras exigem plano ativo e versão atual. A integração operacional completa com dados isolados permanece pendente nesta entrega visual; ver `openspec/changes/add-flexible-rate-plans/`.


## Assistente contextual global — continuação em 2026-10-31

Um provider no AppShell mantém o chat durante navegação, com histórico somente em memória. Contexto explícito por turno inclui tela, filtros e reserva selecionada. O detalhe modal oferece dock dentro do Sheet; o contexto anterior é restaurado ao fechar. A IA continua consultiva: `quick_reply_draft` prepara uma prévia, e a gravação depende de revisão e clique de admin na rota existente de respostas rápidas. Nenhuma reserva, pagamento ou mensagem de hóspede é alterado pelo modelo. Ativação local por ASSISTANT_ENABLED; produção não foi alterada. A aceitação visual depende da disponibilidade das ferramentas de navegador.


## WhatsApp — fila persistente ao selecionar conversa (2026-10-31)

A seleção `?c=` muda apenas o painel da conversa, cuja chave continua isolando mensagens e rascunhos. A fila, busca, filtros, estado de conexão e polling pertencem ao componente pai persistente. A chave da conversa não deve envolver a central inteira: isso desmontava a fila e perdia o scroll. A seleção usa o History API integrado ao Next, sem navegação RSC ou rolagem da página, mantendo Voltar/Avançar. Respostas de buscas canceladas e consultas de fila substituídas são ignoradas. Tipos/lint são conferidos separadamente do aceite visual, que depende do navegador disponível.


## Assistente — pareamento de modelo e raciocínio (2026-10-31)

Após reproduzir o 400 unsupported_parameter em reasoning.effort, o assistente passou a reutilizar o cliente padrão do WhatsApp para manter modelo e raciocínio coerentes. O usuário confirmou gpt-5.6-luna/medium. O contexto passou a identificar a conversa aberta e consultar somente sua leitura estruturada, com fonte validada e sem mensagens brutas ou detalhes financeiros. A consulta real pelo serviço de aplicação retornou resposta e fonte; o aceite visual permanece separado.


## Vários quartos para o mesmo hóspede (2026-12-14)

Grupo de quartos é um conjunto de reservas comuns com o mesmo `reservations.booking_group_id`, sem tabela própria. `POST /api/reservations/group` cria uma reserva por quarto numa única transação, reaproveitando `createReservationInTransaction` (a mesma função do `POST /api/reservations`): todas ou nenhuma. As travas consultivas dos quartos são pegas em ordem de id antes de criar, para dois grupos simultâneos não se travarem. O id do grupo e as chaves de idempotência de cada reserva são derivados (hash) da chave do pedido, então repetir o pedido devolve as mesmas reservas e mudar o conteúdo dá 409. Pagamento, consumo, check-in e cancelamento continuam por reserva (decisão do usuário); o detalhe traz `group` com os quartos, totais e saldos somados. Change `add-multi-room-booking`.


## Acompanhantes identificados no check-in (2026-12-14)

`reservation_guests` ganhou `birth_date`, `cpf`, `document`, `guardian` e `authorization_checked_by/at`, sem tabela nova. Como o `PUT` apaga e recria os acompanhantes, o id virou a chave de continuidade: um id de acompanhante **desta** reserva mantém CPF, documento, vínculo e autorização que não vieram no corpo; id de outra reserva vira acompanhante novo. Reenviar o CPF mascarado (ou omitir) mantém o gravado. (Até 19/12/2026 o CPF saía mascarado para a recepção; ver "CPF completo para todos os perfis".) A idade é derivada do nascimento na data de entrada em um só lugar (`resolveCompanions`), usado pela cotação, criação, grupo e edição, então cotação e gravação não divergem. Os campos de identificação não entram no `pricing_snapshot` nem na impressão digital da idempotência. A regra completa vale na transição para `EmAndamento`; na edição de reserva já hospedada, só para quem entra durante a estadia, para as hospedagens anteriores à mudança não travarem. Quem conferiu a autorização fica só nas colunas (sem evento próprio em `reservation_events`). Change `add-companion-check-in`.


## CEP pelo backend (2026-12-14)

A busca de endereço pelo CEP passa pelo backend (`GET /api/cep/:cep`, autenticada), não pelo navegador. O CSP do portal limita `connect-src` à própria API, e assim só o CEP sai para o provedor, sem cookie, sessão nem dado do hóspede. A fonte principal é o ViaCEP, e a BrasilAPI entra quando ele falha (rede, 5xx, 4 s sem resposta). "Não existe" (404) é diferente de "fora do ar" (503), que deixa a recepção preencher à mão. A resposta é normalizada e cortada no tamanho das colunas, e fica em cache na memória (1000 CEPs, 24 h). O check-in exige CEP do titular ou, para quem mora fora do Brasil (`clients.lives_abroad`), o país. Change `add-client-cep-lookup`.


## Assistente da recepção com agente Agno (2026-12-14)

O balão "Assistente IA" trocou o fluxo planejador + resposta (change `add-contextual-assistant`, nunca ligada em produção) por um agente Agno no serviço agents (`agents/reception/`), com quatro ferramentas só de leitura: disponibilidade, movimento do dia, busca de reserva pelo nome e reserva aberta na tela. Isso reabre, de forma limitada, o acesso do agents ao backend retirado em a52b650 (outubro): o agents só alcança `/internal/assistant-tools/*`, montado fora de `/api` (o Caddy só encaminha `/api` e `/health`), e cada chamada precisa do `AGENTS_API_KEY`, de um token assinado com o `JWT_SECRET` (`aud=assistant-tools`, `scope=assistant:read`, 2 minutos) e do `jti` de uma pergunta ainda em andamento (`assistant.turns.ts`). Nenhum segredo novo; o `authMiddleware` recusa token com `aud`. O token chega às ferramentas por `dependencies` do Agno e não entra no prompt (teste). As rotas devolvem à IA fatos compactos sem dinheiro e com observações sanitizadas; o backend guarda na pergunta os cartões completos (saldo em R$, ids), que vão para a tela junto com o texto. O atalho "Nova reserva" sai dos ids e datas das ferramentas, nunca do texto do modelo, e abre `/reservas?nova=1&quarto=&entrada=&saida=`. Rascunho de resposta rápida e leitura da conversa do WhatsApp saíram do balão. Change `add-reception-assistant-agent`.


## Dividir estadia (2026-12-15)

Troca de quarto ou saída de parte dos hóspedes no meio da estadia é feita **dividindo a reserva**, não com ocupação variável por noite: o cálculo central (`calculateReservationPricing`) continua com uma ocupação por reserva. `POST /api/reservations/:id/split` encurta a original até a data (mesmo id, pagamentos e histórico, todos os hóspedes) e cria, na mesma transação, a reserva de quem fica e, com quarto de destino, a de quem muda, ligadas por `reservations.split_from_reservation_id` e pelo `booking_group_id` da original (ou um novo). Como a estadia é `[entrada, saída)`, a original e a parte de quem fica no mesmo quarto não conflitam. O titular conta como pessoa, então o lado sem o titular original ganha como titular um dos próprios acompanhantes, com cadastro de hóspede (decisão do usuário; descartado "titular que paga mas não dorme", que mexeria no cálculo). Os acompanhantes são copiados com a identificação e id novo. O preço de cada parte usa `resolveReservationPricingSnapshot` com a original como referência (tarifa, alimentação, diária manual), na versão atual da tarifa especial e sem exigir de novo o mínimo de noites (`relaxMinimumNights`, também na edição de uma parte). `/split/preview` roda a mesma função e desfaz com `ROLLBACK`. Hospedada com data até hoje: a original conclui e as partes nascem hospedadas; data futura: as partes esperam e `/split/handover` faz a troca numa transação, sem novo check-in. A troca não conta como chegada nem saída (`counter-summary`, painel Hoje, assistente). O saldo do grupo passou a ser total menos pago no grupo, para o sinal maior que a diária da original abater as partes. Change `add-stay-split`.


## Orçamento detalhado no WhatsApp (2026-12-15)

A escolha da tarifa do orçamento fica no backend (`modules/whatsapp/quote.ts`, `quotedRatePlan`), não no modelo: o período das festas e o fim de semana curto são colunas de `rate_plans` (`festive_from`, `festive_until`, `weekend_max_nights`, com CHECK `rate_plans_quote_rules`, só para tarifa de diária) editadas na tela de tarifas e registradas no histórico. `facts.service.ts` cota com a tarifa escolhida (cai para a padrão se a especial falhar) e manda em `prices` a diária base, os adicionais por hóspede, a diária total, o total e os quartos livres; `stay` traz o dia da semana de entrada e saída, e o agents manda `hotelWeekday`. O modelo só copia os valores: a validação de "R$" aceita apenas os valores de `quotableAmounts`. O limite de 450 caracteres vale quando o texto tem "R$" (`QUOTE_MAX_CHARS`); sem preço continua 200. A cotação não altera a reserva. Change `add-whatsapp-detailed-quote`.


## Mensagens automáticas do WhatsApp Business (2026-12-15)

A Evolution não marca a saudação automática do WhatsApp Business: na produção, as chaves de `data` e `contextInfo` são iguais às das mensagens humanas. O tempo também não serve: das mensagens do celular enviadas até 10 s depois da do hóspede, 1.231 eram saudações e 399 eram respostas humanas ("Certo", "Isso"). Por isso o reconhecimento é pelo texto: `whatsapp_automatic_replies` guarda os textos cadastrados pelo gerente, e a normalização (`regexp_replace(btrim(texto), '\s+', ' ', 'g')`) roda sempre no Postgres, no cadastro e na comparação. `whatsapp_messages.automatic` marca a mensagem na entrada; a automática só atualiza `last_message_at` (não zera `awaiting_since`, não lidas nem `first_response_at`), e a reconciliação e o 409 "alguém respondeu" a ignoram. Cadastrar um texto marca as mensagens antigas iguais sem mexer no estado das conversas; remover não desmarca o passado. Para a IA, o texto vai com o prefixo "[Mensagem automática do WhatsApp]". "Gerar sugestão" usa `POST /conversations/:id/suggestion` com `manual: true`, que dispensa a conversa estar aguardando e refaz uma sugestão descartada, mas não uma já usada. Change `add-whatsapp-automatic-replies`.


## Extrato da estadia e termo de consumos (2026-12-19)

O extrato é um PDF gerado no backend com pdfkit (0.20.2, Helvetica com texto passado para WinAnsi, logo em `backend/assets/`), a partir de `loadStatementData`, a mesma fonte dos testes e da página de assinatura; nada é guardado em arquivo. E-mail foi descartado: o envio é pelo WhatsApp do hotel (`sendMedia` da Evolution), em `whatsapp_messages` com `origin = 'system'` e `automatic = true`, para não mexer em "aguardando resposta" nem nas métricas da recepção; o eco do envio herda `automatic` da mensagem pendente. A assinatura é do hóspede no próprio celular: `stay_statement_signatures` guarda só o sha256 do token (32 bytes, base64url, 24 h, uso único), o PNG da assinatura (até 60 KB), o hash do conteúdo assinado, IP e user-agent. O token vai no corpo do POST (`/api/public/statement-signature/*`, montado antes do `authMiddleware`, com limite próprio) e não no caminho, para não aparecer no log do morgan; a página `/assinar/<token>` é liberada no middleware do Next e no `@portal` do Caddy, e o link usa `APP_PUBLIC_URL` (padrão: primeiro `CORS_ORIGINS`). A impressão digital dos consumos ativos (ids e valores) invalida a assinatura quando o consumo muda; pagamentos ficam fora, porque o termo reconhece consumos, não quitação. O check-out (`/transitions` para Concluída) devolve 409 `CONSUMPTIONS_SIGNATURE_REQUIRED` sem termo válido, ou grava "não assinou" com `consumptionsSignatureWaiver.reason` na mesma transação; o extrato final é enviado depois do COMMIT (falha no envio não desfaz o check-out) e o resultado volta em `statementDelivery`. O CORS expõe `Content-Disposition` para o portal ler o nome do arquivo. Change `add-stay-statement-pdf`.

## Ficha de entrada assinada no check-in (2026-12-19)

A ficha tem tabela, rotas e página próprias (`check_in_form_signatures`, `/api/public/check-in-form/view|sign`, `/ficha/<token>`) em vez de uma coluna `kind` em `stay_statement_signatures`: toda consulta do termo de consumos precisaria filtrar o tipo, e um esquecimento misturaria ficha e termo no check-out. O que as duas assinaturas têm em comum fica em `modules/signatures/common.ts` (hash do token, URL pública, PNG, transação, evento) e `modules/signatures/delivery.ts` (envio depois do COMMIT, reenvio do link); cabeçalho, rodapé e WinAnsi dos PDFs ficam em `stay-statement/pdf-common.ts`, e `HOTEL_INFO` num módulo folha, porque `statement.service → reservations.routes → check-in-form.service` forma um ciclo de import e constante lida no carregamento quebra. A impressão digital da ficha cobre titular, acompanhantes (com CPF e documento), quarto, datas e `total_price`; pagamentos e regras ficam fora, e a assinatura grava o retrato (`content` JSONB com as regras de `rules_snapshot` e o pago daquele momento) que o PDF desenha depois. As exigências de dados do check-in saíram de `/transitions` para `checkInDataProblem` (`reservations/check-in-data.ts`), usada também pelo pedido da ficha, com a mesma mensagem. Em `/transitions` para EmAndamento a ficha vem depois dos dados e antes do aviso de quarto ocupado: 409 `CHECK_IN_FORM_REQUIRED`, ou `checkInFormWaiver.reason` grava `declined` na mesma transação; o frontend não consulta o estado antes, e o 409 abre o diálogo. Link usado, vencido, trocado, de reserva que saiu de Confirmada ou com dado mudado responde 410 com a mesma mensagem (inclusive o token apagado depois do uso). As duas rotas de assinar mandam o PDF assinado pelo WhatsApp depois do COMMIT e da resposta (`sendSignedInBackground`); o reenvio do link aceita só o token do pedido pendente da reserva e refaz o endereço no servidor, para a recepção não mandar um link qualquer em nome do hotel. As regras ficam em `hotel_settings` (`check_in_rules`), com `hotel_rules_changed` no `audit_events`. Change `add-check-in-form`.

## CPF completo para todos os perfis (2026-12-19)

A Recepção via `***.***.***-15` na tela, mas baixava e enviava os PDFs da ficha de entrada e do extrato com o CPF inteiro, então a máscara não protegia nada e atrapalhava a conferência no balcão. As rotas (`/client`, `/client/:id`, criação, edição, `/reservations/:id` com titular e acompanhantes, painel do hóspede no WhatsApp) devolvem o CPF gravado, só dígitos, para todos os perfis; o frontend formata com `formatCPF`. A busca por parte do CPF, que era só do Gerente para a Recepção não descobrir um CPF acrescentando dígitos, vale para todos. Continuam: o assistente de IA sem CPF, o CPF fora do `audit_events` e dos logs, o `agents/app/logger.py` apagando CPF, a leitura da IA no WhatsApp mostrando só o final do CPF digitado na conversa, e o backend aceitando o CPF mascarado como "manter o gravado" para uma tela aberta antes do deploy. Change `show-full-guest-cpf`.

## Ficha assinada com o hóspede hospedado (2026-12-19)

O pedido e o link da ficha aceitam `Confirmada` (no dia da entrada) e `EmAndamento` (`SIGNABLE_STATUSES`), para quem fez check-in antes da ficha ou recusou no balcão. O PDF já usava o registro resolvido mais recente depois do check-in, então a assinatura nova substitui o "não assinou" sem mudança na leitura. A transição para `Concluída` revoga a ficha pendente junto com o termo pendente, para o rótulo "Aguardando assinatura" não ficar na reserva concluída. Change `allow-check-in-form-while-hosted`.

## Confirmação ao concluir e edição de reserva concluída (2026-12-20)

Em 20/12/2026 uma reserva foi concluída 8 s depois do check-in: o botão principal troca de "Iniciar hospedagem" para "Concluir hospedagem" no mesmo lugar e, sem saldo nem consumo, concluía no primeiro clique. A confirmação agora é sempre a última etapa do frontend (`conclusionPrompt` em `reserva-data.ts`), depois do termo de consumos; o backend não mudou. A edição de reserva concluída usa o mesmo `PUT /api/reservations/:id` da hospedada, com o campo `editReason` (3 a 500) obrigatório só para `Concluída` (400 `CONCLUDED_EDIT_REASON_REQUIRED`). O `editReason` vai para `reason` do evento `updated` e nunca para `price_override_reason`, para não trocar a justificativa do valor manual. O detalhe da reserva devolve `audit.reason` da última alteração. O campo Quarto da edição usa `/api/rooms` e não `/api/rooms/availability`, que esconde o quarto atual nas datas da própria reserva e recusa datas passadas; quem diz se o quarto está livre é a cotação (`/reservations/quote`, que exclui a própria reserva) e o `PUT`, de novo, na transação. Changes `confirm-stay-conclusion` e `allow-editing-concluded-reservation`.

