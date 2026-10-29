# Resultados do teste de carga

Alvo: imagem de produção de `frontend/Dockerfile`, rodando com `--cpus=2 -m 8g`, igual à VPS. A rede é local, então o teste não mede banda. Comando: `scripts/load/run-local.sh <tag> <ramp|burst> <visitantes>`. Cada visitante abre `/` e todas as fotos da landing numa largura de tela sorteada entre 640 e 3840.

## Antes (fotos PNG de ~2 MB, cache padrão do Next)

| Cenário | Landing p95 | Fotos p95 | `/login` p95 | `/login` máx. | Erros |
|---|---|---|---|---|---|
| Pico: sobe até 200 visitantes e segura 30 s (cache esquenta no começo) | 3 ms | 7 ms | 4 ms | 157 ms | 0% |
| Rajada fria: 100 visitantes de uma vez com o container recém-criado | 883 ms | 3,6 s | 68 ms | 804 ms | 0% |
| Rajada fria: 200 visitantes de uma vez | 1,61 s | 4,03 s | 163 ms | 1,53 s | 0% |

O que os números mostram:
- Com o cache quente, 200 visitantes simultâneos não pesam: a landing é estática e as fotos saem do cache.
- O problema é o cache frio. Logo depois de um deploy, ou a cada 4 horas quando o cache expira pelo padrão do Next, a primeira leva redimensiona os PNGs. A CPU satura, as fotos demoram até 4 s e o `/login` da recepção chega a 1,5 s.
- Nada caiu: zero erros em todos os cenários.
