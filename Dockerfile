FROM node:22-alpine
ENV NODE_ENV=production PORT=8080
WORKDIR /app
COPY server/package.json ./package.json
RUN npm install --omit=dev
COPY server/index.js ./index.js
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:${PORT}/ >/dev/null || exit 1
USER node
CMD ["node", "index.js"]
