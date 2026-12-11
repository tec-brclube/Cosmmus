import { z } from 'zod';
export * from './confirmacao.ts';
export * from './whatsapp-web.ts';
export * from './permissoes.ts';
export * from './acesso.ts';
export * from './formularios.ts';
export * from './mensagens.ts';

/** O `z` sai daqui para a API não declarar o zod de novo (mesma convenção do ERP). */
export { z };

export interface HealthResponse {
  status: 'ok';
  uptime: number;
  timestamp: string;
}
