---
name: openspec-observe
description: Confere se uma change do OpenSpec dá para diagnosticar em produção (logs, erros, auditoria, dados sensíveis) e grava o resultado na seção Observabilidade do verification.md. Use antes do openspec-verify quando a change mexe em reserva, preço, estorno, login, desativação de cadastro, WhatsApp ou integração externa.
---

# Observabilidade antes de fechar a change

Pergunta única: **se isso quebrar amanhã na VPS, dá para descobrir o motivo só com logs e banco?** Se não der, a change não fecha.

## Quando rodar

Rode se a change toca pelo menos um destes fluxos:
- reserva (criar, alterar, cancelar, disponibilidade) ou preço (`calculateReservationTotal`);
- estorno, desativar cadastro, permissão de `admin`/`receptionist`;
- login (`/User/login`) e sessão;
- WhatsApp (`backend/src/modules/whatsapp/`) ou o serviço `agents/`;
- qualquer chamada a serviço externo (Evolution API, Claude API).

Mudança só de tela, texto ou estilo: diga isso e pule.

## Passo a passo

1. **Liste as operações da change.** Para cada rota, job ou worker novo ou alterado, anote `arquivo:linha`.

2. **Confira cada operação:**
   - **Falha registrada:** o erro chega no log com operação e id do recurso (reserva, conversa, usuário)? Nenhum `catch` vazio, nenhum erro engolido com `return null` sem log.
   - **Resposta útil:** a rota devolve status e mensagem que a recepção entende, sem stack trace?
   - **Dado sensível fora do log:** nada de senha, token, `AGENTS_API_KEY`, telefone, texto da conversa ou valor de cartão. No módulo WhatsApp isso é testado em `backend/src/modules/whatsapp/log-safety.test.ts`. Arquivo novo do módulo precisa passar por ele.
   - **Auditoria:** mudança de reserva grava em `reservation_events` (append-only)? Estorno, desativação e mudança de permissão registram quem fez e quando?
   - **Integração externa:** falha da Evolution API ou do agents gera log com status e operação, e o job tenta de novo ou marca o item como falho? Não pode sumir em silêncio.
   - **Agents:** eventos passam por `log_event` em `agents/app/logger.py`, não `print`.

3. **Teste o caminho de erro.** Para pelo menos um fluxo crítico da change, provoque a falha (teste ou chamada local) e confira o log gerado. Guarde o comando e a linha de log.

4. **Escreva a seção no `openspec/changes/<change>/verification.md`** (crie o arquivo se o verify ainda não rodou):

   ```markdown
   ## Observabilidade
   Resultado: OK | OK COM RESSALVAS | FALHA

   | Operação | Falha logada | Dado sensível fora | Auditoria | Status |
   |---|---|---|---|---|

   - Erro provocado: `comando` → linha de log
   - Ressalvas: …
   ```

   Qualquer FALHA reprova a verificação: o `openspec-verify` não marca APROVADA enquanto ela existir.

## Regras

- Não adicione log por adicionar. Cada linha nova precisa responder "qual pergunta de diagnóstico isso resolve?".
- Corrigir o que faltou é tarefa da change: adicione em `tasks.md` e commite como qualquer outro passo.
