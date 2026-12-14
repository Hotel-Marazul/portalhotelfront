# Assistente contextual do PortalHotel

> Substituída em 2026-12-14 por `add-reception-assistant-agent`.

## Why

A recepção precisa consultar informações durante o trabalho sem copiar dados ou abandonar a tela. O plano aprovado nesta conversa prevê um balão global com contexto explícito, começando por reservas.

## What Changes

- Balão e conversa disponíveis nas telas autenticadas, inclusive no detalhe de reserva.
- Contexto estruturado da página, filtros e seleção; cada pergunta conserva seu próprio contexto.
- Gateway autenticado com planejamento estruturado da IA, consultas de reservas no backend e resposta com fontes.
- Consultas somente de leitura, limites de execução e sessão curta sem persistência de conversas no navegador.
- Preparação de resposta rápida em prévia editável. Somente o gerente grava pela API já existente, após revisão explícita.
- Flag de ativação e documentação de validação/rollback.

## Capabilities

### New Capabilities
- `contextual-assistant`: interface global, contexto, consultas e isolamento.

## Impact

Frontend, backend e agents. Reutiliza leituras de reservas e autenticação existentes. Sem alterações de schema, preço, pagamentos ou ciclo de vida. Expansões para hóspedes, quartos, dashboard e operações adicionais do WhatsApp ficam para incrementos posteriores ao aceite deste primeiro marco.
