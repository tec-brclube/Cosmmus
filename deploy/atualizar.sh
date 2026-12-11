#!/usr/bin/env bash
# Atualiza a produção com a main (docs/DEPLOY.md). Rodar como o usuário cosmmus:
#   sudo -iu cosmmus bash /srv/cosmmus/app/deploy/atualizar.sh
set -euo pipefail
# O pnpm da API vem pelo corepack; sem isto ele pergunta antes de baixar e o script trava.
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
cd /srv/cosmmus/app

registrar() { echo "$(date -Is) $1 $(git log -1 --format='%h %s')" >> /var/log/cosmmus/deploys.log 2>/dev/null || true; }
trap 'registrar falhou' ERR

echo "==> Código"
git fetch --quiet origin
git checkout --quiet main
git reset --hard --quiet origin/main
git log --oneline -1

# --- Site ------------------------------------------------------------------
# Monta numa pasta à parte e troca no fim: o site não fica sem arquivos durante o build.
echo "==> Site"
npm ci --no-audit --no-fund
rm -rf dist-novo
VITE_API_URL=/api VITE_ADMIN_URL=/admin npx vite build --outDir dist-novo --emptyOutDir
rm -rf dist-antigo
[ -d dist ] && mv dist dist-antigo
mv dist-novo dist
rm -rf dist-antigo

# --- API e área administrativa ----------------------------------------------
cd /srv/cosmmus/app/api
echo "==> API: dependências"
pnpm install --frozen-lockfile

echo "==> API: client do Prisma"
pnpm db:generate

# O build vem ANTES das migrations: se falhar, o banco não muda e a versão no ar segue coerente.
echo "==> API e área administrativa: build"
pnpm build

echo "==> Banco: migrations (deploy, NUNCA dev/reset)"
pnpm db:deploy

echo "==> API no ar"
pm2 startOrReload /srv/cosmmus/app/deploy/ecosystem.config.cjs --update-env
pm2 save

porta="$(grep -E '^API_PORT=' .env | cut -d= -f2 || true)"
porta="${porta:-3333}"
for i in $(seq 1 60); do
  if curl -fsS "http://127.0.0.1:${porta}/health" >/dev/null 2>&1; then echo "✅ API respondendo (${i}s)"; no_ar=1; break; fi
  sleep 1
done
if [ "${no_ar:-0}" != 1 ]; then echo "❌ API sem resposta em 60 s — pm2 logs cosmmus-api"; registrar falhou; exit 1; fi
registrar ok
