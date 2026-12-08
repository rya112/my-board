# syntax=docker/dockerfile:1

# ---- Build ----
# Roda na arquitetura de quem constrói (rápido, sem emulação). O resultado é TypeScript
# executado direto pelo Node e dependências sem partes nativas, então serve para amd64 e arm64.
# A etapa de execução só remove arquivos (RUN rm), o que funciona igual sob emulação.
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY packages/connectors/package.json packages/connectors/
COPY packages/finance/package.json packages/finance/
COPY packages/trip/package.json packages/trip/
COPY packages/miniapp/package.json packages/miniapp/
COPY packages/server/package.json packages/server/
RUN npm ci --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages ./packages
RUN npm run build && npm prune --omit=dev

# ---- Execução ----
FROM node:26-alpine
ENV NODE_ENV=production
# O app não usa npm, npx nem corepack em execução: sem eles, menos superfície de ataque
# (o npm traz dependências próprias, como o tar, que acumulam alertas de segurança).
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages/core ./packages/core
COPY --from=build /app/packages/connectors ./packages/connectors
COPY --from=build /app/packages/finance ./packages/finance
COPY --from=build /app/packages/trip ./packages/trip
COPY --from=build /app/packages/server ./packages/server
COPY --from=build /app/packages/miniapp/package.json ./packages/miniapp/
COPY --from=build /app/packages/miniapp/dist ./packages/miniapp/dist
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8080/api/pronto').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "packages/server/src/main.ts"]
