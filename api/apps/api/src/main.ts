import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { lerOrigens } from './common/origens';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // 512 KB: cabe a resposta inteira do formulário mais longo (o site manda perguntas e respostas a cada salvamento).
  app.useBodyParser('json', { limit: '512kb' });
  // O site manda respostas e confirmações como `text/plain` com JSON dentro: é o que
  // evita a requisição prévia de CORS (e o `keepalive`/`sendBeacon` não esperam por ela).
  app.useBodyParser('json', { type: 'text/plain', limit: '512kb' });
  app.disable('x-powered-by');
  const config = app.get(ConfigService);

  // O IP de quem preencheu (limite por IP): atrás do Nginx/Caddy na mesma máquina,
  // o IP de verdade vem no X-Forwarded-For. Só se confia no cabeçalho vindo do
  // loopback — de fora, ele seria forjável. Mesma regra do ERP.
  app.getHttpAdapter().getInstance().set('trust proxy', 'loopback');

  // O site (API_CORS_ORIGIN) e a área administrativa (WEB_BASE_URL), quando ela não
  // passa pelo mesmo endereço (o proxy `/api`).
  app.enableCors({
    origin: [...lerOrigens(config.get<string>('API_CORS_ORIGIN')), ...lerOrigens(config.get<string>('WEB_BASE_URL') ?? '')],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
  });
  // Fecha o socket do WhatsApp sem deslogar ao receber SIGTERM/SIGINT (PM2, Ctrl+C).
  app.enableShutdownHooks();

  const port = Number(config.get<string>('API_PORT') ?? 3333);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`[api] listening on http://localhost:${port}`);
}

bootstrap();
