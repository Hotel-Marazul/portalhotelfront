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

## Depois (fotos JPEG de ~250 KB, cache em volume por 30 dias)

| Cenário | Landing p95 | Fotos p95 | `/login` p95 | `/login` máx. | Erros |
|---|---|---|---|---|---|
| Pico: sobe até 200 visitantes e segura 30 s | 4 ms | 8 ms | 5 ms | 64 ms | 0% |
| Rajada fria: 100 visitantes, sem volume | 716 ms | 3,5 s | 8 ms | 727 ms | 0% |
| Rajada fria: 200 visitantes, sem volume | 1,07 s | 4,01 s | 574 ms | 904 ms | 0% |
| Rajada de 200 logo após o deploy, com o volume aquecido por 50 visitas | 444 ms | 674 ms | 4 ms | 482 ms | 0% |

O que mudou:
- **O volume é o que resolve.** Depois de um deploy, as fotos saem do cache em vez de serem refeitas. Numa rajada de 200, a foto passa de 4 s para 0,7 s no p95, e o `/login` fica em 4 ms. Sem o volume, isso acontecia a cada deploy e a cada 4 horas.
- **A troca para JPEG quase não muda a rajada fria.** Quem gasta CPU é a codificação em WebP de cada largura, não a leitura do PNG. O ganho do JPEG está em outro lugar: as fotos caem de 21 MB para 2,3 MB na imagem Docker, e a prévia de link (OpenGraph), que vai crua sem passar pelo `next/image`, cai de 2,6 MB para 382 KB.
- Rajadas frias são rodadas únicas e variam entre uma rodada e outra (o `/login` p95 de 163 ms contra 574 ms é ruído). Nenhum cenário teve erro.

Próximo passo possível: as fontes têm no máximo 1536 px, mas o `next/image` ainda gera variantes de 2048 e 3840. Tirar essas larguras de `images.deviceSizes` cortaria cerca de um quarto do trabalho frio.
