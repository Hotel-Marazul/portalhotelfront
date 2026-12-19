## 1. Baixar o extrato

- [ ] 1.1 Extrato em PDF e botão "Baixar PDF".
  - Backend: dependência `pdfkit`. Módulo `modules/stay-statement` que monta os dados a partir de `getReservationDetailsByIds`, `listLaunches` (só os não cancelados), pagamentos e acompanhantes (só nomes) e desenha o PDF A4, com parágrafos justificados e valores alinhados à direita.
  - Rota: `GET /api/reservations/:id/statement.pdf`, com 404, 409 fora de `EmAndamento`/`Concluída`, `Content-Disposition: attachment` e `no-store`.
  - Frontend: botão "Baixar PDF" na reserva aberta, desabilitado antes do check-in, baixando o blob.
  - Verificar:
    - unitário `stay-statement.test.ts`: a montagem dos dados exclui consumo cancelado e o saldo é igual a `balanceDue`;
    - `tests/integration/stay-statement.test.ts`: 200 com `application/pdf` e o texto extraído contendo os totais do cenário R$ 500,00 + R$ 14,00, 409 na reserva confirmada, sem o CPF do acompanhante;
    - `security-matrix.test.ts` ganha a rota.

## 2. Enviar por e-mail

- [ ] 2.1 Envio pelo Gmail do hotel.
  - Backend: dependência `nodemailer`. `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` e `SMTP_FROM` opcionais em `config/env.ts`, no `.env.example` sem valores e no `docker-compose.prod.yaml`.
  - Rota: `POST /api/reservations/:id/statement/email` com `{ to }`, com 400, 404, 409, 503 `email_not_configured`, 502 `email_send_failed`, `statement_emailed` em `reservation_events` só depois do envio aceito e rate limit de 10 por minuto por usuário.
  - Frontend: botão "Enviar por e-mail" e diálogo com o e-mail do cliente preenchido e editável, com toasts de sucesso e erro. A aba Histórico ganha o rótulo da ação.
  - Verificar em `tests/integration/stay-statement.test.ts`, com o transporte trocado por um falso:
    - envio para outro endereço grava o evento e não muda `clients.email`;
    - sem SMTP, 503 e nenhum evento;
    - transporte falhando, 502 e nenhum evento;
    - reserva cancelada, 409.

## 3. Navegador e produção

- [ ] 3.1 Conferir a tela e preparar a configuração.
  - Verificar no navegador: baixar e abrir o PDF, enviar com o diálogo, botões desabilitados numa reserva confirmada, 1440×900 sem rolar e celular com botões só com ícone.
  - Escrever em `.mente/tecnico/arquitetura-decisoes.md` a entrada "Extrato da estadia por e-mail", com pdfkit, nodemailer, Gmail com senha de app e o passo a passo do Migration Plan.
  - Escrever em `.mente/dominio/reservas-regras-negocio.md` o termo **extrato da estadia**.
  - Verificar: `openspec validate add-stay-statement-pdf --strict` passa.

## 4. Fechamento

- [ ] 4.1 Rodar `openspec-observe` (integração externa) e depois `openspec-verify`, e gravar `verification.md` aprovado.
