FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev

COPY . .
RUN mkdir -p /app-private/photos && chown -R node:node /app-private

ENV NODE_ENV=production
ENV PHOTO_STORAGE_ROOT=/app-private/photos
USER node

EXPOSE 3000
CMD ["node", "src/server.js"]
