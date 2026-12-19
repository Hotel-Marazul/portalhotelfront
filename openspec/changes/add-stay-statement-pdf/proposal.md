## Why

No check-out, o hóspede confere os consumos, assina embaixo que os reconhece e paga. Hoje isso é feito no papel, e o hotel ainda não tem impressora. O portal já sabe tudo o que entra nessa conta (diárias, consumos e pagamentos), mas não gera documento, não colhe assinatura e não entrega nada ao hóspede.

## What Changes

- **Extrato da estadia em PDF.** Cobre um quarto (uma reserva) e traz:
  - cabeçalho do hotel;
  - titular com o **CPF completo** e nome dos acompanhantes;
  - quarto, categoria, entrada, saída e noites;
  - diárias, cada consumo não cancelado e cada pagamento;
  - no fim, diárias + consumos − pagamentos = saldo, o mesmo número da aba Pagamentos;
  - quando há consumo, o **termo de reconhecimento de consumos**, com a assinatura do hóspede, a marca "não assinado: motivo" ou uma linha em branco para assinar no papel.

  O botão **"Baixar PDF"** aparece na reserva Hospedada (`EmAndamento`) ou Concluída.
- **Assinatura pelo celular do hóspede.** Na reserva hospedada com consumo, a recepção clica em **"Pedir assinatura"**. O portal cria um link de uso único, mostra o QR code na tela e manda o link pelo WhatsApp do hotel, quando ele está ligado.
  - O hóspede abre `/assinar/…` sem login, confere quarto, datas, consumos, conta e o termo (com nome e CPF), assina com o dedo e confirma.
  - A recepção vê "Assinado" na hora.
  - O link vence em 24 h e deixa de valer quando é usado, quando um consumo é lançado ou cancelado depois do pedido, quando a reserva sai de Hospedada ou quando a recepção pede um link novo.
  - Junto com a assinatura ficam guardados: data e hora, IP e aparelho, total assinado e o hash do conteúdo conferido.
- **Check-out com consumo exige o termo.** Para concluir uma reserva com consumo, é preciso ter a assinatura válida (que bate com os consumos de agora) ou a marcação "hóspede não assinou" com o motivo, feita na hora do check-out.
  - Sem consumo, o check-out segue como hoje.
  - A troca de quarto (dividir estadia) não passa por essa regra.
- **PDF automático no check-out.** Depois de concluir, o portal manda o extrato final, com a assinatura, pelo WhatsApp do hotel para o telefone do cadastro.
  - Se o WhatsApp estiver desligado, o cliente não tiver telefone ou a Evolution falhar, o check-out não trava: a tela avisa.
  - O botão **"Enviar pelo WhatsApp"** manda de novo a qualquer momento.
- **Mensagens do sistema no WhatsApp.** O link e o PDF entram na conversa do hóspede como mensagens automáticas. Elas não tiram a conversa de "aguardando" e não contam como resposta da recepção.
- **Quem usa:** Recepção, Gerente e Administrador. Tudo entra no histórico da reserva: pedido de assinatura, assinatura, não assinou e envio do extrato.

Fora do escopo:
- e-mail;
- extrato do grupo inteiro (cada quarto tem o seu);
- nota fiscal;
- assinatura com certificado digital;
- link mandado sem a recepção pedir;
- CPF ou documento dos acompanhantes.

## Capabilities

### New Capabilities

- `stay-statement`: extrato da estadia em PDF, assinatura do termo de consumos pelo celular do hóspede, exigência do termo no check-out com consumo e entrega do extrato pelo WhatsApp.

### Modified Capabilities

(nenhuma; `guest-consumptions` e as transições de reserva ainda não têm spec arquivada em `openspec/specs/`)

## Impact

- **Banco:**
  - tabela nova `stay_statement_signatures`;
  - origem nova `system` em `whatsapp_messages.origin`.
- **Backend:**
  - módulo novo `modules/stay-statement` (dados, PDF, assinatura, envio);
  - rotas autenticadas em `/api/reservations/:id/statement*`;
  - rotas públicas em `/api/public/statement-signature/*`, montadas antes do login, com limitador próprio;
  - `POST /reservations/:id/transitions` ganha a exigência do termo e o campo `consumptionsSignatureWaiver`;
  - `EvolutionClient` ganha o envio de documento;
  - a ingestão do WhatsApp preserva a marca automática da mensagem pendente;
  - dependências `pdfkit` e `@types/pdfkit`.
- **Frontend:**
  - página pública `app/assinar/[token]`;
  - na reserva aberta, os botões "Baixar PDF", "Pedir assinatura" e "Enviar pelo WhatsApp";
  - o check-out com consumo abre o diálogo do termo (Hoje, Reservas e Dashboard);
  - dependência `qrcode.react`.
- **Produção:**
  - `APP_PUBLIC_URL` no Compose (padrão `https://app.${DOMAIN}`);
  - `/assinar*` no redirecionamento do domínio raiz no Caddy;
  - a imagem do backend leva `assets/` (logo do PDF);
  - sem DNS novo.
- **Agents:** não muda.
