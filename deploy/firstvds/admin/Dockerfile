FROM node:22-alpine
WORKDIR /app
RUN npm install --ignore-scripts --no-audit pg@8.16.3
COPY server.mjs index.html models.html model.cjs import.cjs pricing.cjs ./
USER node
CMD ["node","server.mjs"]
