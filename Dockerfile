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

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
