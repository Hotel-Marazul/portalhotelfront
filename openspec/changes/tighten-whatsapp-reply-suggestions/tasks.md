## 1. Serviço de IA

- [x] 1.1 Em `agents/whatsapp/suggest.py`, trocar o corte de 600 por `SUGGESTION_MAX_CHARS = 200` com corte no fim da última frase que couber, sem cortar gap ao meio. Verificar com testes em `agents/tests/test_whatsapp_schemas.py`: texto de 320 caracteres termina em fim de frase com no máximo 200, gap no fim entra inteiro ou sai, texto sem fim de frase cai no corte simples.
- [x] 1.2 Acrescentar `hotelAlreadyReplied` ao payload da sugestão (verdadeiro quando há mensagem `outbound` no histórico). Verificar com teste em `agents/tests/test_whatsapp_router.py` que o cliente de modelo simulado recebe `false` sem resposta do hotel e `true` com uma.
- [x] 1.3 Reescrever as instruções de estilo em `agents/prompts/whatsapp_suggest.md`: até 200 caracteres, cordial e formal sem emoji, sem repetir datas e grupo, orçamento com até 2 opções (citadas ou as duas mais baratas) e pergunta final, saudação pelo nome só com `hotelAlreadyReplied` falso. Manter as regras de dados não confiáveis, datas e Ano Novo. Verificar rodando `cd agents && pytest`, `openspec validate tighten-whatsapp-reply-suggestions --strict` e revisando o prompt contra os cenários da spec.

## 2. Aceite

- [x] 2.1 Gerar sugestões com o modelo real usando só conversas sintéticas para os cenários da spec (orçamento com 4 categorias × 2 regimes, Luxo citado, vaga sem número de pessoas, conversa já respondida, primeiro contato). Verificar registrando modelo, tamanho e texto de cada saída no fim deste arquivo, sem conversa real de hóspede.

## Evidências do aceite (2.1) — 18/11/2026

Modelo `gpt-5.6-luna` (`WHATSAPP_AI_MODEL`), chamando `POST /whatsapp/suggest-reply` do agents local com conversas e preços sintéticos (4 categorias × 2 regimes, R$ 1.120,00 a R$ 1.516,00). Nenhuma conversa real foi enviada.

A primeira rodada mostrou dois defeitos, corrigidos no prompt: o preço saía cru ("Simples — só café — tarifa padrão: 1120.00"), escapando da validação de R$ do backend, e sem categoria citada vinham as duas opções do Simples, em vez dos dois menores totais. O caso do pet falhava às vezes porque o modelo punha a frase inteira dentro do trecho gap; o prompt agora diz que o gap contém só o texto entre colchetes. Resultado depois das correções, duas rodadas:

| Cenário | Tamanho | Saída |
|---|---|---|
| Orçamento 4×2 | 104 / 90 | "Olá, Ana! Temos Simples só café por R$ 1.120,00 ou Standard só café por R$ 1.186,00. Qual opção prefere?" |
| Luxo citado | 87 / 98 | "Olá, Ana! Luxo só café: R$ 1.230,00; Luxo meia pensão: R$ 1.450,00. Qual opção prefere?" |
| Vaga sem número de pessoas | 50 / 50 | "Olá, Ana! Para quantas pessoas seria a hospedagem?" |
| Conversa já respondida | 80 / 80 | "Simples só café: R$ 1.120,00; Standard só café: R$ 1.186,00. Qual opção prefere?" |
| Primeiro contato (pet) | 40 / 63 | "Olá, Ana! [Confirmar política para pets]" |

Antes da mudança, a mediana real era de 141 caracteres e o orçamento listava as 8 combinações. `cd agents && pytest`: 27 passaram.
