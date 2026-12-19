## Context

A motivação está em `proposal.md`. Estado do código que define a abordagem:

- `add-stay-statement-pdf` já tem a assinatura do termo de consumos: `stay_statement_signatures` (só o hash do token), rotas públicas `/api/public/statement-signature/*` com o token no corpo, página `/assinar/<token>`, `SignaturePad` (PNG 600×200), envio pelo WhatsApp como mensagem do sistema (`system-sender.ts`) e eventos em `reservation_events`.
- O check-in é `POST /reservations/:id/transitions` com `targetStatus: "EmAndamento"`, só a partir de `Confirmada` (`reservation-lifecycle.ts`). A rota já exige, nesta ordem: o dia da entrada (`transitionTimingError`), detalhes preenchidos (`details_pending`), CEP ou país do titular (`holderCheckInProblem`) e documentos dos acompanhantes (`companionsCheckInError`). Depois vem o aviso de quarto ocupado (`ROOM_OCCUPIED`).
- A divisão de estadia cria as partes já hospedadas, sem passar por `/transitions`.
- Mudança de cadastro feita pelo gerente vai para `audit_events` (`recordAudit`, Histórico do Administrador). A lista de ações é um CHECK recriado quando muda.
- Não existe tabela de configurações do hotel.

## Goals / Non-Goals

**Goals:**

- A ficha assinada sempre mostra o que o hóspede viu, mesmo que as regras ou os pagamentos mudem depois.
- O check-in nunca trava por causa do WhatsApp nem da recusa do hóspede.
- Nenhum risco para o termo de consumos que já está em produção.

**Non-Goals:**

- Guardar o PDF. Ele é refeito a partir do retrato gravado.
- Integração com a FNRH.

## Decisions

### 1. Tabela própria, peças comuns

A ficha tem tabela, rotas e página próprias (`check_in_form_signatures`, `/api/public/check-in-form/*`, `/ficha/<token>`). O que as duas assinaturas têm em comum sai de `stay-statement/signature.service.ts` para `modules/signatures/common.ts`: hash do token, URL pública, PNG, transação e evento.

Alternativa descartada: uma coluna `kind` em `stay_statement_signatures`. Toda consulta do termo de consumos precisaria filtrar o tipo, e um esquecimento misturaria ficha e termo no check-out. Duas tabelas pequenas são mais seguras do que uma genérica.

### 2. `check_in_form_signatures`

Colunas:
- `id`, `reservation_id`, `token_hash` (único, `NULL` depois de usado), `status` (`pending`, `signed`, `declined`, `revoked`), `expires_at`;
- `fingerprint`: sha256 dos dados que derrubam a assinatura;
- `rules_snapshot JSONB`: as regras na hora do pedido;
- `content JSONB`: o retrato da ficha na hora da assinatura, `content_hash` (sha256 dele);
- `signature_png`, `signed_at`, `signer_ip`, `signer_user_agent`, `decline_reason`, `requested_by`, `created_at`, `revoked_at`.

A **impressão** cobre:
- titular: nome, CPF, telefone, e-mail, endereço, CEP, bairro, cidade, UF, país, profissão, veículo e placa;
- acompanhantes: nome, nascimento ou idade, documento e vínculo;
- quarto, entrada, saída e `total_price`.

Pagamentos e regras ficam fora: o hóspede paga depois de assinar, e as regras vão no retrato.

### 3. Pedido, página e assinatura

- **Pedir** (`POST /api/reservations/:id/check-in-form/signature-requests`):
  - exige reserva `Confirmada`, o dia da entrada (a mesma `transitionTimingError`) e as exigências de dados do check-in;
  - essas exigências saem da rota de transições para uma função só (`checkInDataProblem`), usada nos dois lugares;
  - revoga o pendente anterior, grava `rules_snapshot` e devolve `{ url, expiresAt, whatsapp }`, com o link já enviado pelo WhatsApp.
- **Ver e assinar** (`POST /api/public/check-in-form/view|sign`, token no corpo, limitador de 30 por minuto). A resposta é 410 com a mesma mensagem quando:
  - o pedido não está `pending`;
  - venceu;
  - a reserva saiu de `Confirmada`;
  - a impressão mudou.
- Ao assinar, a mesma transação grava o `content` (retrato com as regras do pedido e o pago daquele momento) e o `content_hash`.
- A página mostra os dados do próprio titular (telefone, e-mail e endereço), porque o objetivo é conferir. Ela não mostra documento de acompanhante.
- **Estado** (`GET …/check-in-form/signature`): `none`, `pending`, `signed`, `declined` ou `stale`.

### 4. Exigência no check-in

Em `/transitions` para `EmAndamento`, depois das exigências de dados e antes do aviso de quarto ocupado:
- vale a ficha `signed` ou `declined` cuja impressão é igual à de agora;
- sem ela, a resposta é 409 `CHECK_IN_FORM_REQUIRED`;
- com `checkInFormWaiver: { reason }` (3 a 300 caracteres), a mesma transação grava `declined` com o motivo e o evento `check_in_form_declined`.

A conclusão revoga o link pendente. A ordem garante que a confirmação de quarto ocupado (o segundo envio) já venha com a ficha resolvida.

### 5. PDF

`check-in-form.pdf.ts` usa o cabeçalho, o rodapé e o `toWinAnsi` do extrato. Tudo isso sai de `statement.pdf.ts` para `pdf-common.ts`, sem mudar o desenho.
- Ficha assinada: o PDF é desenhado a partir do `content` gravado.
- Ficha não assinada ou sem nada: o PDF é desenhado com os dados de agora e as regras atuais.

`GET …/check-in-form.pdf` responde em `Confirmada` no dia da entrada, em `EmAndamento` e em `Concluída`.

### 6. Regras do hotel

Tabela `hotel_settings (key TEXT PK, value JSONB, updated_at, updated_by)`, com a chave `check_in_rules` (lista de textos).
- A migração grava as três regras iniciais se a chave não existir.
- `GET /api/hotel-rules` vale para todos os perfis; `PUT` só para `admin` e `platform_admin`.
- O `PUT` aceita de 1 a 30 regras, cada uma com 3 a 300 caracteres, e grava `hotel_rules_changed` no `audit_events` com antes e depois, na mesma transação.

### 7. PDF assinado na hora e reenvio do link

- As duas rotas de assinar respondem ao hóspede primeiro. Só depois do COMMIT disparam o envio, sem `await` na resposta (`sendCheckInFormByWhatsapp` e `sendStatementByWhatsapp`).
  - Falha do envio vira log e evento `*_whatsapp_failed`. A assinatura continua valendo.
- **Reenviar link** (`POST …/signature-link/whatsapp`, ficha e termo):
  - recebe o `url` do diálogo;
  - aceita o link só se o hash do token bater com o pedido `pending` daquela reserva;
  - assim a recepção não manda um endereço qualquer em nome do hotel.

### 8. Frontend

- `/ficha/[token]`: fora do `AppShell`, com o mesmo `SignaturePad`. Fica pública no middleware do Next, no `RootShell` e no Caddy, e com `noindex`.
- Reserva Confirmada no dia da entrada: ações "Pedir assinatura da ficha" e "Baixar ficha" com o estado. Hospedada ou Concluída: "Baixar ficha".
- O check-in (Hoje e Reservas) vai direto ao backend. O 409 `CHECK_IN_FORM_REQUIRED` abre o diálogo da ficha ("Pedir assinatura" ou "Titular não assinou" com motivo). Sem consulta prévia ao estado: assim a falta de dado do titular ou de acompanhante aparece antes da ficha, na mesma ordem do backend.
- O diálogo de assinatura (QR, estado a cada 3 s) vira um componente para os dois documentos e ganha "Reenviar link pelo WhatsApp".
- Tarifas: "Regras do hotel" (só o gerente) abre um painel com um campo por regra, adicionar e remover.

## Impacto

| Área | Muda | Risco | Como desfazer |
|---|---|---|---|
| Banco | `check_in_form_signatures`, `hotel_settings`, ação `hotel_rules_changed` no CHECK de `audit_events` | Só criação; nada existente muda de forma | Reverter o commit; as tabelas ficam sem uso |
| Backend: check-in | `/transitions` exige a ficha | Check-in travado por erro na impressão | `checkInFormWaiver` sempre libera; reverter o commit tira a regra |
| Backend: termo de consumos | Envio do PDF ao assinar; reenvio do link; helpers movidos para `signatures/common.ts` e `pdf-common.ts` | Regressão no fluxo em produção | Testes de integração do extrato rodam sem alteração de comportamento |
| Frontend | Página `/ficha`, diálogo no check-in, ações na reserva, regras em Tarifas | Check-in pelo Hoje e pelas Reservas | Reverter o commit |
| Papéis | Recepção pede e marca; Gerente e Administrador editam as regras | Recepção editar regras | `requireRole` e teste na matriz de segurança |
| Preço | Não muda (`calculateReservationTotal` intocado) | — | — |
| Contrato de API | Campo novo opcional `checkInFormWaiver`; 409 novo no check-in | Cliente antigo sem o diálogo | Frontend e backend sobem juntos |
| Produção | Caddy `/ficha*`; nenhuma variável nova | Link do domínio raiz | Reverter o Caddyfile |
| Rollback | Revertível sem migrar dados de volta | — | — |

## Risks / Trade-offs

- **Recepção fica presa no check-in com o hóspede apressado** → "Hóspede não assinou" resolve na hora.
- **Correção de dado depois de assinar derruba a assinatura** → a tela mostra "Dados mudaram: assinar de novo", e pedir de novo leva segundos.
- **Envio após a resposta pode se perder se o processo cair** → fica o evento de pedido sem o de envio, e o botão "Enviar pelo WhatsApp" manda de novo.
