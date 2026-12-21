# Backend do mestre-rpg. Build feito na máquina local; a VPS só recebe a imagem pronta.
FROM node:22-alpine

WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --no-audit --no-fund
COPY packages ./packages
COPY content ./content

# Partidas em disco. Montar um volume em /data para sobreviver a recriação do container:
#   docker run -v mestre-saves:/data ...
# Dono node: o volume nomeado herda esse dono na primeira criação.
RUN mkdir -p /data/saves && chown -R node:node /data

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    SAVES_DIR=/data/saves
VOLUME ["/data"]
EXPOSE 8787
USER node
CMD ["node_modules/.bin/tsx", "packages/backend/src/main.ts"]
