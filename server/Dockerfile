# Build from the project folder:  docker compose -f server/docker-compose.yml up -d --build
FROM node:20-bookworm-slim
ENV NODE_ENV=production
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core ca-certificates tini && rm -rf /var/lib/apt/lists/*
# Set WITH_PYTHON=1 only if you will turn scripts on (BF_ALLOW_SCRIPTS=1)
ARG WITH_PYTHON=0
RUN if [ "$WITH_PYTHON" = "1" ]; then apt-get update && apt-get install -y --no-install-recommends python3 python3-pandas python3-numpy python3-matplotlib && rm -rf /var/lib/apt/lists/*; fi
WORKDIR /app
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev --no-audit --no-fund
COPY sources.js report.js ./
COPY renderer ./renderer
COPY server ./server
RUN useradd -r -u 10001 bf && mkdir /data && chown bf /data
USER bf
ENV BF_DATA=/data PORT=3000 BF_TRUST_PROXY=1
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["node","server/server.js"]
