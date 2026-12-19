## Why

O hóspede não tem como conferir a conta antes do check-out. A recepção só consegue mostrar a tela do portal ou ditar os valores. O hotel ainda não tem impressora, então o jeito de entregar a conta é por e-mail, ou por um PDF que a recepção baixa e encaminha.

## What Changes

- **Extrato da estadia:** um PDF de um quarto (uma reserva) com:
  - cabeçalho do hotel;
  - hóspede principal e acompanhantes (só os nomes);
  - quarto e categoria;
  - entrada, saída e número de noites;
  - valor das diárias;
  - cada consumo não cancelado: data, item, quantidade, preço e valor;
  - cada pagamento;
  - no fim, diárias + consumos − pagamentos = saldo, o mesmo número da aba Pagamentos.
- **Baixar PDF:** um botão na reserva aberta gera e baixa o extrato. Serve para encaminhar pelo WhatsApp e, no futuro, para imprimir.
- **Enviar por e-mail:** outro botão abre um diálogo com o e-mail do cadastro do cliente já preenchido. A recepção pode trocar o endereço só para aquele envio. O e-mail sai da conta Gmail do hotel (marazulhotel@gmail.com), por SMTP, com o PDF anexado.
  - Cada envio entra no histórico da reserva, com quem enviou e para qual endereço.
  - Baixar o PDF não fica registrado.
- **Quando:** só com a reserva Hospedada (`EmAndamento`) ou Concluída. Pendente, Confirmada e Cancelada recusam, a mesma regra do lançamento de consumo.
- **Quem:** Recepção, Gerente e Administrador.
- **Sem SMTP configurado:** o envio responde com um aviso claro e baixar continua funcionando.

Fora do escopo:
- extrato do grupo inteiro (reserva com vários quartos): cada quarto tem o seu;
- envio automático no check-out;
- nota fiscal ou recibo com valor fiscal;
- botão de imprimir direto;
- modelos de e-mail editáveis;
- anexar comprovantes;
- CPF ou documento de acompanhantes e menores no PDF.

## Capabilities

### New Capabilities

- `stay-statement`: geração do extrato da estadia em PDF e envio por e-mail ao hóspede.

### Modified Capabilities

(nenhuma)

## Impact

- **Backend:**
  - módulo novo `modules/stay-statement` (montagem dos dados, PDF e envio);
  - rotas `GET /api/reservations/:id/statement.pdf` e `POST /api/reservations/:id/statement/email`;
  - dependências novas: `pdfkit` e `nodemailer`;
  - `config/env.ts` ganha as variáveis `SMTP_*`, todas opcionais.
- **Frontend:** reserva aberta (`ReservationDrawer.tsx`), com os botões "Baixar PDF" e "Enviar por e-mail" e o diálogo de envio. O Histórico da reserva ganha o rótulo da ação nova.
- **Banco:** nenhuma tabela nova. O envio vai para `reservation_events` com a ação `statement_emailed`.
- **Produção:**
  - variáveis novas no `docker-compose.prod.yaml` e no `.env` da VPS: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` (senha de app do Google) e `SMTP_FROM`;
  - saída da VPS para `smtp.gmail.com:465`.
- **Agents:** não muda.
