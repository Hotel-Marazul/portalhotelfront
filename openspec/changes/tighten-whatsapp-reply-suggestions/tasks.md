## 1. Serviço de IA

- [x] 1.1 Em `agents/whatsapp/suggest.py`, trocar o corte de 600 por `SUGGESTION_MAX_CHARS = 200` com corte no fim da última frase que couber, sem cortar gap ao meio. Verificar com testes em `agents/tests/test_whatsapp_schemas.py`: texto de 320 caracteres termina em fim de frase com no máximo 200, gap no fim entra inteiro ou sai, texto sem fim de frase cai no corte simples.
- [x] 1.2 Acrescentar `hotelAlreadyReplied` ao payload da sugestão (verdadeiro quando há mensagem `outbound` no histórico). Verificar com teste em `agents/tests/test_whatsapp_router.py` que o cliente de modelo simulado recebe `false` sem resposta do hotel e `true` com uma.
- [x] 1.3 Reescrever as instruções de estilo em `agents/prompts/whatsapp_suggest.md`: até 200 caracteres, cordial e formal sem emoji, sem repetir datas e grupo, orçamento com até 2 opções (citadas ou as duas mais baratas) e pergunta final, saudação pelo nome só com `hotelAlreadyReplied` falso. Manter as regras de dados não confiáveis, datas e Ano Novo. Verificar rodando `cd agents && pytest`, `openspec validate tighten-whatsapp-reply-suggestions --strict` e revisando o prompt contra os cenários da spec.

## 2. Aceite

- [ ] 2.1 Gerar sugestões com o modelo real usando só conversas sintéticas para os cenários da spec (orçamento com 4 categorias × 2 regimes, Luxo citado, vaga sem número de pessoas, conversa já respondida, primeiro contato). Verificar registrando modelo, tamanho e texto de cada saída no fim deste arquivo, sem conversa real de hóspede.
