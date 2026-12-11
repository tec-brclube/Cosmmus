#!/usr/bin/env bash
# Primeira instalação da Cosmmus numa VPS que já tem Node, pnpm (corepack), PM2,
# PostgreSQL 16, Nginx e certbot — a VPS do ERP do BR Clube (docs/DEPLOY.md).
# Rodar uma vez, como root:
#   bash instalar.sh
# Não mexe em nada do ERP: usuário, pasta, banco, processo do PM2 e site do Nginx próprios.
set -euo pipefail

REPO=https://github.com/tec-brclube/Cosmmus.git

echo "==> Usuário cosmmus e pastas"
id cosmmus >/dev/null 2>&1 || useradd --create-home --shell /bin/bash cosmmus
install -d -o cosmmus -g cosmmus /srv/cosmmus /var/log/cosmmus
install -d /var/www/certbot

echo "==> Código"
if [ ! -d /srv/cosmmus/app/.git ]; then
  sudo -u cosmmus git clone --quiet "$REPO" /srv/cosmmus/app
fi

echo "==> Banco (papel cosmmus, banco cosmmus_site, só localhost)"
if ! sudo -u postgres psql -tAc "select 1 from pg_roles where rolname='cosmmus'" | grep -q 1; then
  senha="$(openssl rand -hex 24)"
  sudo -u postgres psql -q -c "create role cosmmus login password '${senha}'"
  sudo -u postgres psql -q -c "create database cosmmus_site owner cosmmus"
  umask 077
  echo "DATABASE_URL=postgresql://cosmmus:${senha}@127.0.0.1:5432/cosmmus_site?schema=public" > /root/cosmmus_database_url.txt
  echo "   DATABASE_URL em /root/cosmmus_database_url.txt (vai para o .env e depois apague)"
else
  echo "   papel cosmmus já existe — banco mantido"
fi

echo "==> PM2 do usuário cosmmus subindo com a máquina"
pm2_bin="$(command -v pm2)"
env PATH="$PATH" "$pm2_bin" startup systemd -u cosmmus --hp /home/cosmmus >/dev/null

echo "==> Nginx"
install -m 644 /srv/cosmmus/app/deploy/nginx-cosmmus-http.conf /etc/nginx/conf.d/cosmmus-http.conf
# O nome "www.cosmmus.com" entra depois do "erp.brclube.org": o ERP continua o padrão da porta.
if [ ! -f /etc/nginx/sites-available/www.cosmmus.com ]; then
  install -m 644 /srv/cosmmus/app/deploy/nginx-cosmmus.conf /etc/nginx/sites-available/www.cosmmus.com
fi
ln -sf /etc/nginx/sites-available/www.cosmmus.com /etc/nginx/sites-enabled/www.cosmmus.com
nginx -t
systemctl reload nginx

cat <<'FIM'

Falta:
  1. /srv/cosmmus/app/api/.env (dono cosmmus, permissão 600), a partir do api/.env.example,
     com a DATABASE_URL de /root/cosmmus_database_url.txt.
  2. sudo -iu cosmmus bash /srv/cosmmus/app/deploy/atualizar.sh
  3. Certificado: certbot certonly --webroot -w /var/www/certbot -d www.cosmmus.com -d cosmmus.com
     e depois certbot install --nginx --cert-name www.cosmmus.com (docs/DEPLOY.md).
FIM
