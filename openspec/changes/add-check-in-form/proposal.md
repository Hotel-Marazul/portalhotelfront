## Why

Na chegada, o hotel pede que o hóspede confira os dados e aceite as regras da casa. Hoje isso fica no papel ou não é feito. O portal já tem tudo o que vai na ficha (cadastro do titular, acompanhantes, quarto, datas e valor) e, desde `add-stay-statement-pdf`, já sabe colher assinatura pelo celular do hóspede e mandar PDF pelo WhatsApp.

O termo de consumos do check-out também ganha o que faltava: o hóspede recebe o PDF assinado assim que assina, e a recepção pode reenviar o link pelo WhatsApp.

## What Changes

- **Ficha de entrada.** Documento do check-in com:
  - o titular com o CPF completo, telefone, e-mail, endereço, profissão e veículo;
  - os acompanhantes com nome e idade, e o vínculo dos menores;
  - o quarto, a categoria, a entrada, a saída e as noites;
  - o total das diárias e o que já foi pago;
  - as **regras do hotel**, como estavam quando o link foi pedido;
  - a autorização de uso dos dados (LGPD), em frase fixa;
  - a assinatura do titular, a marcação "Não assinado: motivo" ou uma linha em branco.
- **Assinatura no balcão, no dia da entrada.** Na reserva Confirmada, no dia da entrada e com os dados do check-in completos, a recepção clica em **"Pedir assinatura da ficha"**.
  - O portal mostra o QR code e manda o link pelo WhatsApp do hotel.
  - O titular abre `/ficha/…` sem login, confere tudo, assina com o dedo e confirma.
  - A recepção vê "Ficha assinada" na hora.
  - O link vence em 24 h e deixa de valer quando é usado, quando a reserva sai de Confirmada, quando um dado da ficha muda ou quando a recepção pede um link novo.
- **Ficha exigida no check-in.** O check-in precisa da ficha assinada, que bate com os dados de agora, ou da marcação "hóspede não assinou" com o motivo. A marcação não trava o check-in.
  - Mudar um dado da ficha depois da assinatura (nome, CPF, contato, endereço, acompanhante, quarto, datas ou valor das diárias) derruba a assinatura. Pagamento registrado depois não derruba.
  - Reserva já hospedada e partes de estadia dividida não passam por essa regra.
- **Regras do hotel.** O botão **"Regras do hotel"** fica em Tarifas, ao lado de "Itens de consumo". O gerente edita uma regra por linha, e a mudança entra no Histórico do Administrador.
  - Regras iniciais: check-in às 14h e check-out às 12h; entrada pela manhã se o quarto estiver liberado; não aceitamos animais de estimação.
- **PDF assinado na hora, pelo WhatsApp.** Quando o hóspede confirma a assinatura, o PDF assinado vai sozinho para o telefone do cadastro:
  - ficha de entrada: a ficha assinada;
  - termo de consumos: o extrato com o termo assinado. Na conclusão do check-out o extrato final continua indo, como recibo.
- **Reenviar o link.** O diálogo da assinatura (ficha e termo) ganha **"Reenviar link pelo WhatsApp"**.
- Sem WhatsApp ligado ou sem telefone, tudo funciona pelo QR code, e o PDF fica para baixar na reserva.
- **Quem usa:** Recepção, Gerente e Administrador. Só Gerente e Administrador editam as regras. Tudo entra no histórico da reserva.

Fora do escopo:
- mandar o link antes do dia da entrada;
- assinatura dos acompanhantes;
- FNRH oficial do governo;
- correção de dados pelo hóspede no celular (ele fala na recepção, que corrige na hora);
- ficha para quem já está hospedado no deploy.

## Capabilities

### New Capabilities

- `check-in-form`: ficha de entrada, assinatura pelo celular no dia da entrada, exigência no check-in, regras do hotel editáveis e envio da ficha assinada pelo WhatsApp.

### Modified Capabilities

- `stay-statement` (ainda na change `add-stay-statement-pdf`, não arquivada): o termo assinado vai pelo WhatsApp na hora, e o link pode ser reenviado. Entra aqui como requisito novo.

## Impact

- **Banco:** tabelas novas `check_in_form_signatures` e `hotel_settings`; ação nova `hotel_rules_changed` no `audit_events`.
- **Backend:**
  - módulo novo `modules/check-in-form` (dados, PDF, assinatura, envio);
  - rotas autenticadas em `/api/reservations/:id/check-in-form*` e `/api/hotel-rules`;
  - rotas públicas `/api/public/check-in-form/view|sign`;
  - `POST /reservations/:id/transitions` ganha a exigência da ficha e o campo `checkInFormWaiver`;
  - `modules/stay-statement` manda o PDF ao assinar e ganha o reenvio do link.
- **Frontend:** página pública `app/ficha/[token]`; ações da ficha na reserva; diálogo da ficha no check-in (Hoje e Reservas); "Regras do hotel" em Tarifas; "Reenviar link pelo WhatsApp" no diálogo das duas assinaturas.
- **Produção:** `/ficha*` no redirecionamento do domínio raiz no Caddy, no middleware do Next e no `robots`. Nenhuma variável nova.
- **Agents:** não muda.
