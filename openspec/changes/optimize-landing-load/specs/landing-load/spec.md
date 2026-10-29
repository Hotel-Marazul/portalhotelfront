## ADDED Requirements

### Requirement: Fotos leves na landing
As fotos da landing SHALL ser servidas a partir de arquivos-fonte JPEG de até cerca de 400 KB, sem perder resolução.

#### Scenario: Visitante abre a landing
- **WHEN** um visitante abre `/`
- **THEN** cada foto chega pelo `next/image` em WebP no tamanho da tela, e nenhuma fonte é um PNG de 2 MB

#### Scenario: Link compartilhado
- **WHEN** alguém compartilha o link da landing no WhatsApp
- **THEN** a prévia usa um JPEG com largura e altura declaradas

### Requirement: Cache de imagens persistente
O cache de imagens otimizadas do Next SHALL sobreviver à recriação do container `frontend`.

#### Scenario: Deploy novo
- **WHEN** o container `frontend` é recriado por um deploy
- **THEN** as fotos já otimizadas saem do cache, sem redimensionar de novo

### Requirement: Teste de carga reproduzível
O repositório SHALL ter um teste de carga da landing que mede ao mesmo tempo o tempo de resposta do portal.

#### Scenario: Rodar o teste
- **WHEN** alguém roda `scripts/load/landing.js` com a imagem `grafana/k6` contra um alvo
- **THEN** o resultado mostra o p95 da landing, das fotos e do `/login`, e a taxa de erro
