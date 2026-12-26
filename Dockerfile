FROM node:24-bookworm-slim

# Poppler utilities (pdfinfo, pdftocairo) for PDF wristband artwork imports
RUN apt-get update \
  && apt-get install -y --no-install-recommends poppler-utils ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install root and tags dependencies using lockfiles
COPY package.json package-lock.json ./
COPY tags/package.json tags/package-lock.json ./tags/
RUN npm ci && npm --prefix tags ci

# Copy application source and build both portals
COPY . .
RUN npm run bundle

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

EXPOSE 3000

# Uses preview mode when AUTH_PROXY_SECRET is not configured, otherwise production proxy mode
CMD ["sh", "-c", "if [ -n \"$AUTH_PROXY_SECRET\" ]; then exec npm start; else exec npm run preview; fi"]
