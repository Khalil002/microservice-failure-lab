# One image definition for both websites. Build from the repo root.
FROM node:24-alpine AS build
ARG SITE
WORKDIR /app
COPY package.json package-lock.json ./
COPY sites/${SITE}/package.json sites/${SITE}/
RUN npm ci --workspace=sites/${SITE} --include-workspace-root=false
COPY sites/tsconfig.base.json sites/
COPY sites/${SITE} sites/${SITE}
# Each site links to the other. These addresses are fixed when the site is built.
ARG VITE_LAB_URL
ARG VITE_REGISTRY_URL
RUN npm run build -w sites/${SITE}

FROM nginx:1-alpine
ARG SITE
COPY sites/${SITE}/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/sites/${SITE}/dist /usr/share/nginx/html
