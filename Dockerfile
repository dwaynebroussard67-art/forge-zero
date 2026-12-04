# Forge Zero autopilot — production image.
# Node 22 runs server.ts directly via type stripping (npm start).
FROM node:22-alpine

WORKDIR /app

# Install deps first for layer caching.
COPY package.json package-lock.json* ./
RUN npm ci --no-audit --no-fund || npm install --no-audit --no-fund

COPY . .

# Build the client into dist/ (server serves it in production mode).
RUN npm run build

ENV NODE_ENV=production
EXPOSE 3000

CMD ["npm", "start"]
