# Multi-stage build: compile TS, then run a slim production image.
FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# /demo reads the committed sample data at runtime.
COPY data ./data
EXPOSE 3000
CMD ["node", "dist/server.js"]
