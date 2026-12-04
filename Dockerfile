FROM node:20-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm install --omit=dev

# Copy application code and ensure writable /app/data for non-root node user
COPY . .
RUN mkdir -p /app/data && chown -R node:node /app/data

# Expose only internal app port and run as non-root user
EXPOSE 3000
ENV PORT=3000
ENV NODE_ENV=production
USER node

CMD ["node", "server.js"]
