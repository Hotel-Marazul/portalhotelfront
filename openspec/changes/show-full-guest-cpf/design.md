## Context

O CPF é mascarado em três lugares do backend e um do frontend:

- `clients.routes.ts`: a lista mascara para todos; detalhe, criação e edição mascaram para a Recepção (`canManage`).
- `reservations.routes.ts`: titular e acompanhantes sempre mascarados.
- `whatsapp/queue.service.ts`: `maskedCpf` no painel do hóspede.
- `hospedes-data.ts` (`asListedGuest`): mascara no frontend até o CPF que o Gerente recebe inteiro.

A busca (`clients.search.ts`) aceita parte do CPF para o Gerente e só o CPF inteiro para a Recepção, para a Recepção não descobrir o CPF de alguém digitando pedaços.

Desde `add-stay-statement-pdf` e `add-check-in-form`, todos os perfis baixam e enviam PDFs com o CPF completo do titular.

## Goals / Non-Goals

**Goals:** a Recepção confere o CPF inteiro no balcão, em qualquer tela do portal.

**Non-Goals:**
- mudar o que o assistente de IA recebe (nada de CPF);
- mudar a leitura da IA no WhatsApp ("CPF enviado" com o final), que resume uma mensagem que a recepção já lê inteira.

## Decisions

### 1. O backend devolve o CPF gravado, o frontend formata

As rotas devolvem o CPF como está no banco (só dígitos), igual ao que o Gerente já recebe no detalhe. O frontend formata com `formatCPF` onde mostra. Alternativa descartada: formatar no backend, que mudaria o formato que o Gerente já recebe e o formulário de edição já entende.

### 2. Busca parcial para todos

Com o CPF visível na lista, a busca exata não protege mais nada e só atrapalha. `cpfMatch` passa a ser `partial` para todos; o parâmetro de perfil sai.

### 3. O código que aceita CPF mascarado continua

O formulário e o backend tratam `***.***.***-25` como "manter o gravado". Isso continua, para uma tela aberta antes do deploy não apagar o CPF ao salvar.

## Impacto

- **Quem vê o quê:** a Recepção passa a ver o CPF inteiro na tela. Ela já via nos PDFs, então nenhum dado novo chega a ela; muda só o lugar.
- **LGPD:** o CPF continua fora dos logs (`unhandled_error` não registra corpo de resposta), do Histórico do Administrador e do assistente de IA. O `agents/app/logger.py` já apaga CPF de qualquer log.
- **Risco:** um script ou tela que dependia do CPF mascarado para a Recepção. Os testes que conferiam a máscara passam a conferir o CPF inteiro.
- **Volta atrás:** reverter o commit volta a máscara; não há dado gravado diferente.
