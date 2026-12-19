FROM mcr.microsoft.com/playwright:v1.64.0-noble AS deps
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY package*.json ./
RUN npm ci --omit=dev

FROM mcr.microsoft.com/playwright:v1.64.0-noble AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
ENV PLAYWRIGHT_HEADLESS=0
ENV PLAYWRIGHT_CHANNEL=chromium
ENV PLAYWRIGHT_NO_SANDBOX=1
RUN command -v xvfb-run >/dev/null 2>&1 || \
  (apt-get update && apt-get install -y --no-install-recommends xvfb && rm -rf /var/lib/apt/lists/*)
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npx prisma generate
EXPOSE 4000
CMD ["sh", "-c", "npx prisma migrate deploy && sh scripts/startWithDisplay.sh"]
