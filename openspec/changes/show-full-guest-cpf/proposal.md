## Why

A recepção vê o CPF do hóspede como `***.***.***-15` na ficha do hóspede, na reserva e na lista, mas o mesmo CPF já sai completo no PDF da ficha de entrada e do extrato, que a recepção baixa e envia. O Gerente recebe o CPF inteiro do backend, e mesmo assim a tela de hóspede mascara. Para conferir o documento no balcão, a recepção precisa ver o número inteiro.

## What Changes

- **CPF completo para todos os perfis.** Recepção, Gerente e Administrador veem o CPF inteiro:
  - na ficha do hóspede ("Ver ficha") e na tela de Hóspedes;
  - na lista e na busca de hóspedes;
  - no resumo da reserva e nos acompanhantes;
  - no painel do hóspede no WhatsApp.
- **Busca por parte do CPF** para todos os perfis. Antes, a recepção só achava pelo CPF inteiro.
- **Continua igual:**
  - o assistente de IA não recebe CPF;
  - o CPF fica fora dos logs e do Histórico do Administrador;
  - a leitura da IA no WhatsApp continua mostrando só o final do CPF que o hóspede digitou na conversa (o texto inteiro já está na conversa);
  - a página pública de assinatura do termo de consumos mostra o CPF do titular, como antes.

## Capabilities

### New Capabilities

- `guest-cpf`: quem vê o CPF do hóspede e como ele é buscado.

## Impact

- **Backend:** `clients.routes.ts` (lista, detalhe, criação e edição), `clients.search.ts` (busca parcial para todos), `reservations.routes.ts` (titular e acompanhantes), `whatsapp/queue.service.ts` (`maskedCpf` vira `cpf`).
- **Frontend:** `asListedGuest` deixa de mascarar; o CPF aparece formatado no resumo da reserva, no seletor de cliente, na barra de comando e no painel do WhatsApp.
- **Permissão:** muda o que a Recepção vê. Ver `design.md`.
- **Banco, Agents, produção:** não mudam.
