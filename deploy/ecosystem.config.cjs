// PM2 — a API da Cosmmus (docs/DEPLOY.md). O site e a área administrativa são
// estáticos, servidos pelo Nginx.
module.exports = {
  apps: [
    {
      name: 'cosmmus-api',
      // Lê o .env de /srv/cosmmus/app/api/.env (envFilePath '../../.env').
      cwd: '/srv/cosmmus/app/api/apps/api',
      script: 'dist/main.js',
      node_args: '--enable-source-maps',
      // Um processo só: duas cópias com a mesma sessão do WhatsApp se derrubam (440).
      instances: 1,
      exec_mode: 'fork',
      env: { NODE_ENV: 'production' },
      max_memory_restart: '600M',
      out_file: '/var/log/cosmmus/api.out.log',
      error_file: '/var/log/cosmmus/api.err.log',
      time: true,
      log_date_format: 'YYYY-MM-DDTHH:mm:ssZ',
    },
  ],
};
