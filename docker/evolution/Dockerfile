# Evolution v2.3.8 com o Baileys 7.0.2.
# A imagem oficial ainda traz o Baileys 7.0.0-rc.9, que tem falhas exploráveis por quem
# manda mensagem para o número: histórico forjado (GHSA-qvv5-jq5g-4cgg), queda por mídia
# ou mensagem malformada (GHSA-mpch-h3qj-2v56) e download de mídia em host escolhido pelo
# remetente (GHSA-j837-5w38-8ccf), entre outras corrigidas na 7.0.2.
# Quando a Evolution lançar imagem com Baileys >= 7.0.2, volte para a imagem oficial.
#
# A base vai fixada pelo digest da v2.3.8. package.json e package-lock.json são os da
# imagem com só o Baileys trocado; o install segue o lock, sem resolver versão nova.
# --ignore-scripts não roda scripts de instalação das dependências; o Prisma já vem gerado na base.
FROM evoapicloud/evolution-api@sha256:b2712c06caf333c7a7ade3bbbdd25f70c32abb74537ec75f786c24c99675deb3

WORKDIR /evolution
COPY package.json package-lock.json ./
RUN npm install --omit=dev --no-audit --no-fund --ignore-scripts \
  && node -e "const v=require('/evolution/node_modules/baileys/package.json').version; if(v!=='7.0.2'){console.error('baileys '+v);process.exit(1)} console.log('baileys '+v)" \
  && test -d node_modules/.prisma/client \
  && npm cache clean --force
