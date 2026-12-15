## Implementação
- [x] 1. Tarifa especial: colunas `festive_from`, `festive_until`, `weekend_max_nights`, API de tarifas, histórico e tela de tarifas, com teste.
- [x] 2. Fatos do WhatsApp: escolha da tarifa (`quotedRatePlan`), detalhe da diária em `prices`, dia da semana em `stay`, valores aceitos na validação, com teste.
- [x] 3. Agents: prompt do orçamento detalhado, limite de 450 com preço, `hotelWeekday`, com teste.
- [x] 4. Registrar a decisão em `.mente/tecnico/` e a regra em `.mente/dominio/reservas-regras-negocio.md`.
- [x] 4.1. Logar a sugestão recusada (`whatsapp_suggestion_rejected`, conversa e motivo), achado do `openspec-observe`, com teste.

## Entrega
- [x] 5. Rodar `openspec-observe` e `openspec-verify`.
- [x] 6. Publicar e cadastrar na produção o fim de semana de até 3 diárias na tarifa "Natal e Ano Novo 2026/2027" (15/12, conferido: 18–20/12 cota a tarifa; 15–17/12 a padrão).
- [x] 7. Orçamento em blocos com linha em branco e negrito do WhatsApp (pedido de 15/12 depois de ver a resposta real); corte no fim de uma opção inteira, com teste.
- [x] 8. Categoria pedida + 1 alternativa: os fatos mantêm as outras categorias com vaga, a pedida primeiro; prompt cota a pedida e a mais barata de outra categoria (pedido de 15/12, conversa de 29–31/01), com teste.
- [ ] 6.1. Cadastrar o período das festas na mesma tarifa (aguarda as datas do hotel).
