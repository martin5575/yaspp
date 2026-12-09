# Coolify deployment: build the Vite app with the same Node version as CI,
# then serve the static build with nginx.

FROM node:24-alpine AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

# Coolify passes the commit SHA as SOURCE_COMMIT; the footer shows it.
ARG SOURCE_COMMIT
ENV REACT_APP_COMMIT_SHA=$SOURCE_COMMIT
RUN REACT_APP_BUILD_DATE="$(date -u +%Y-%m-%dT%H:%M:%SZ)" npm run build

FROM nginx:alpine
COPY --from=build /app/build /usr/share/nginx/html
EXPOSE 80
