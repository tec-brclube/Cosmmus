# Deploy — o site, a área administrativa e a API na VPS

O site saiu da Vercel: ele, a área administrativa e a API ficam juntos na VPS do ERP do BR Clube (Contabo, IP
`109.123.254.241`, Ubuntu 24.04), sem mexer em nada do ERP — usuário, pasta, banco, processo e site do Nginx próprios.

| Peça | Onde |
|---|---|
| Site (Vite) | estático, `/srv/cosmmus/app/dist`, em `www.cosmmus.com/` |
| Área administrativa | estático, `/srv/cosmmus/app/api/apps/web/dist`, em `www.cosmmus.com/admin/` |
| API (NestJS) | PM2 do usuário `cosmmus` (`cosmmus-api`), um processo só, em `127.0.0.1:3333`; `www.cosmmus.com/api/` sem o prefixo |
| `cosmmus.com` | redireciona para `www.cosmmus.com` (como na Vercel) |
| Banco | PostgreSQL 16 da VPS, papel `cosmmus`, banco `cosmmus_site`, só localhost |
| HTTPS | Let's Encrypt (certbot), renovação automática |
| Código | `/srv/cosmmus/app`, clone do repositório (público, sem deploy key), dono `cosmmus` |
| Configuração | `/srv/cosmmus/app/api/.env` (permissão 600) |
| Logs | `/var/log/cosmmus/` e `sudo -iu cosmmus pm2 logs cosmmus-api` |

Arquivos em [`deploy/`](../deploy): `instalar.sh`, `atualizar.sh`, `nginx-cosmmus.conf`, `nginx-cosmmus-http.conf`,
`ecosystem.config.cjs`.

## Atualizar

```bash
sudo -iu cosmmus bash /srv/cosmmus/app/deploy/atualizar.sh
```

`main` → site (`npm ci`, build numa pasta à parte e troca no fim) → API (`pnpm install`, Prisma, build, migrations
— 🚨 **nunca** `migrate dev` nem reset em produção) → `pm2 startOrReload` → confere o `/health`.

⚠️ O push na `main` **não publica sozinho**, como a Vercel fazia: depois de juntar um PR, rode o `atualizar.sh`.
O `atualizar.sh` não mexe no Nginx: mudou `nginx-cosmmus.conf`, copie à mão (`install -m 644 … /etc/nginx/sites-available/www.cosmmus.com` — esse nome, que entra depois do
`erp.brclube.org` e mantém o ERP como padrão da porta —,
`nginx -t`, `systemctl reload nginx`) — e lembre que o certbot acrescentou o HTTPS ao arquivo instalado.

## Instalar (uma vez, como root)

1. `bash /srv/…/deploy/instalar.sh` (ou copiado com `scp`): usuário, pastas, clone, banco, PM2 subindo com a máquina,
   Nginx. A `DATABASE_URL` fica em `/root/cosmmus_database_url.txt`.
2. `.env` em `/srv/cosmmus/app/api/.env` a partir do `api/.env.example`: `NODE_ENV=production`, a `DATABASE_URL`,
   `CRYPTO_ENCRYPTION_KEY` e `JWT_SECRET` novos, `WEB_BASE_URL=https://www.cosmmus.com/admin`,
   `GOOGLE_CALLBACK_URL=https://www.cosmmus.com/api/auth/google/callback`,
   `API_CORS_ORIGIN=https://www.cosmmus.com,https://cosmmus.com`, Google, `ACESSO_ADMINISTRADORES_INICIAIS` e
   `WHATSAPP_WEB_SOMENTE_PARA` (em produção, lista vazia = sem trava).
3. `sudo -iu cosmmus bash /srv/cosmmus/app/deploy/atualizar.sh`.
4. Conferir antes de trocar o DNS, do próprio computador:
   `curl --resolve www.cosmmus.com:80:109.123.254.241 http://www.cosmmus.com/coop` (e `/admin/`, `/api/health`).

## Certificado e troca do DNS

O `www.cosmmus.com` manda HSTS (o navegador de quem já visitou recusa o site sem HTTPS válido), então o certificado
precisa existir **antes** de o domínio apontar para a VPS:

1. Enquanto o domínio ainda aponta para a Vercel, o `vercel.json` repassa `/.well-known/acme-challenge/` para a VPS.
   Na VPS: `certbot certonly --webroot -w /var/www/certbot -d www.cosmmus.com -d cosmmus.com`, depois
   `certbot install --nginx --cert-name www.cosmmus.com` e `certbot renew --dry-run`.
2. Na **GoDaddy** (DNS da cosmmus.com), uma vez: o registro **A** de `@` para `109.123.254.241` e o `www` (hoje um
   CNAME da Vercel) também para `109.123.254.241`. **Não mexer** nos MX nem nos TXT (o e-mail é do Google).
3. Quando propagar (`nslookup www.cosmmus.com`), conferir o site, `/admin` e um formulário de ponta a ponta. A
   renovação do certificado passa a ser direto na VPS.
4. Na Vercel, o projeto pode ficar só para as prévias de PR (o domínio sai de lá).
