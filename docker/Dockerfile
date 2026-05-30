# docker/Dockerfile
FROM node:20-alpine

WORKDIR /app

# OpenSSL va boshqa kerakli kutubxonalar
RUN apk add --no-cache openssl openssl-dev

# Dependencies o'rnatish
COPY package*.json ./
RUN npm ci

# Prisma schema
COPY prisma ./prisma

# Prisma generate (OpenSSL bilan)
RUN npx prisma generate

# Source build
COPY tsconfig.json .
COPY src ./src
RUN npm run build

# Logs papkasi
RUN mkdir -p logs && chmod 777 logs

EXPOSE 3000

CMD sh -c "npx prisma migrate deploy && node dist/index.js"
