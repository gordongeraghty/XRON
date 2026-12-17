FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/format ./packages/format
COPY packages/cli ./packages/cli
COPY packages/mcp ./packages/mcp
COPY packages/integrations ./packages/integrations
RUN npm ci --ignore-scripts && npm run build --workspace=packages/format --workspace=packages/mcp

FROM node:22-alpine
WORKDIR /app
COPY --from=build /app/packages/format/package.json ./node_modules/xron-format/package.json
COPY --from=build /app/packages/format/dist ./node_modules/xron-format/dist
COPY --from=build /app/packages/mcp/package.json ./package.json
COPY --from=build /app/packages/mcp/dist ./dist
ENTRYPOINT ["node", "dist/index.js"]
