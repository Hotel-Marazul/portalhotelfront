# Assistente da recepção com agente Agno

## Why

A recepção pergunta toda hora "que quarto tenho livre no dia 5?", "quem chega amanhã?", "quando é a reserva da Maria?". Hoje a resposta exige abrir a Agenda, filtrar e contar. Pedido de 14/12/2026: um chat em que a recepção pergunta em português e recebe os quartos com as categorias, feito com um agente Agno.

## What Changes

- O balão "Assistente IA" (já existe em todas as telas, desligado em produção) troca de motor: um agente Agno no serviço agents, com ferramentas de consulta, e passa a ficar ligado em produção.
- Ferramentas, todas só de leitura:
  - **Disponibilidade** de uma noite ou de um período, para N pessoas: quartos livres por categoria; sem quarto livre no período todo, os livres em parte das noites.
  - **Movimento do dia**: entradas, saídas e hospedados de uma data; para hoje, também quartos a limpar e em manutenção.
  - **Busca de reserva** pelo nome do hóspede: datas, quarto, status, saldo a pagar e observações.
  - **Reserva aberta**: a reserva que a recepção está vendo na tela.
- A resposta traz o texto do agente e cartões montados pelo backend com os dados das ferramentas. No cartão de disponibilidade, cada quarto tem o atalho **"Nova reserva"**, que abre o modal com quarto e datas preenchidos. Quem salva é a recepção.
- O serviço agents volta a consultar o backend, só nessas quatro consultas e só com uma autorização de curta duração emitida para a pergunta em andamento.

## Capabilities

### New Capabilities

- `reception-assistant`: agente, ferramentas de consulta, autorização das ferramentas, cartões e atalho.

## Impact

Backend (rotas internas novas, serviço do assistente), agents (Agno, ferramentas), frontend (balão, cartões, atalho no modal de nova reserva), Compose (assistente ligado, URL interna do backend para o agents). Sem banco novo e sem mudança de preço.

Substitui a change `add-contextual-assistant` (planejador + resposta, nunca ligada em produção).

## Non-goals

- Preço e cotação: o agente não informa valores.
- Criar, alterar ou cancelar reserva pelo chat.
- Conversas do WhatsApp e rascunho de resposta rápida (saem do balão).
- Financeiro consolidado.
- Página própria do assistente.
- Guardar as conversas: o histórico fica só na memória, por 30 minutos.
