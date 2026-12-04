# Evolution v2.3.8 com o Baileys 7.0.2.
# A imagem oficial ainda traz o Baileys 7.0.0-rc.9, que tem falhas exploráveis por quem
# manda mensagem para o número: histórico forjado (GHSA-qvv5-jq5g-4cgg), queda por mídia
# ou mensagem malformada (GHSA-mpch-h3qj-2v56) e download de mídia em host escolhido pelo
# remetente (GHSA-j837-5w38-8ccf), entre outras corrigidas na 7.0.2.
# Quando a Evolution lançar imagem com Baileys >= 7.0.2, volte para a imagem oficial.
FROM evoapicloud/evolution-api:v2.3.8

WORKDIR /evolution
RUN npm install --omit=dev --no-audit --no-fund --ignore-scripts baileys@7.0.2 \
  && node -e "const v=require('/evolution/node_modules/baileys/package.json').version; if(v!=='7.0.2'){console.error('baileys '+v);process.exit(1)} console.log('baileys '+v)" \
  && npm cache clean --force
