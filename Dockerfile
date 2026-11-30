FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
# mammoth reads the Word files. If it cannot install, the app still starts using public/content.js
RUN npm install --omit=dev || echo "mammoth not installed, Word reading disabled"
COPY . .
EXPOSE 3000
CMD ["node","server.js"]
