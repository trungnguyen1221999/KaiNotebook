# Builds the web image. The build context is the frontend/ folder:
#   docker build --build-arg NEXT_PUBLIC_API_URL=https://api.example.com -t kainotebook-web frontend
FROM node:22-bookworm-slim AS deps
WORKDIR /app
# The postinstall step (patch-package) needs the patches, so they come before the install.
COPY package.json package-lock.json ./
COPY patches/ patches/
RUN npm ci

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY . .

# NEXT_PUBLIC_API_URL is compiled into the browser bundle, so it has to be known now: it is the API's address as the browser sees it.
ARG NEXT_PUBLIC_API_URL
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000

COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static

USER node
EXPOSE 3000
CMD ["node", "server.js"]
