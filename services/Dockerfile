# One image definition for the gateway and every service. Build from the repo root.
FROM node:24-alpine
ARG SERVICE
WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/breaker/package.json packages/breaker/
COPY packages/shared/package.json packages/shared/
COPY services/${SERVICE}/package.json services/${SERVICE}/
RUN npm ci --omit=dev --workspace=services/${SERVICE} --include-workspace-root=false

COPY packages packages
COPY services/${SERVICE} services/${SERVICE}

WORKDIR /app/services/${SERVICE}
USER node
CMD ["node", "src/index.js"]
