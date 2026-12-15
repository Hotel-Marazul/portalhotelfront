## Implementação
- [x] 1. Tarifa especial: colunas `festive_from`, `festive_until`, `weekend_max_nights`, API de tarifas, histórico e tela de tarifas, com teste.
- [x] 2. Fatos do WhatsApp: escolha da tarifa (`quotedRatePlan`), detalhe da diária em `prices`, dia da semana em `stay`, valores aceitos na validação, com teste.
- [x] 3. Agents: prompt do orçamento detalhado, limite de 450 com preço, `hotelWeekday`, com teste.
- [x] 4. Registrar a decisão em `.mente/tecnico/` e a regra em `.mente/dominio/reservas-regras-negocio.md`.
- [x] 4.1. Logar a sugestão recusada (`whatsapp_suggestion_rejected`, conversa e motivo), achado do `openspec-observe`, com teste.

## Entrega
- [x] 5. Rodar `openspec-observe` e `openspec-verify`.
- [ ] 6. Cadastrar na produção o período das festas e o fim de semana de até 3 diárias na tarifa "Natal e Ano Novo 2026/2027" e publicar.
