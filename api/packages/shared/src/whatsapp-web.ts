import { z } from 'zod';

/** Envio de teste pelo painel — prova que o número está mandando. O texto é o da mensagem de teste. */
export const EnviarTesteWhatsappWebSchema = z.object({
  telefone: z.string().trim().min(8, 'Informe o telefone.').max(30),
  /** De qual formulário é a mensagem de teste (o prefixo do protocolo: COSMMUS, DIAG, COOP). */
  tipo: z.string().trim().max(12).optional(),
});
export type EnviarTesteWhatsappWeb = z.infer<typeof EnviarTesteWhatsappWebSchema>;

export type StatusConexaoWhatsappWeb = 'DESCONECTADO' | 'AGUARDANDO_QR' | 'CONECTADO' | 'CAIU';
export type StatusEnvioConfirmacao = 'PENDENTE' | 'ENVIADA' | 'ENTREGUE' | 'LIDA' | 'FALHOU';

export interface ConexaoWhatsappWebResumo {
  id: string;
  rotulo: string;
  telefone: string | null;
  nomePerfil: string | null;
  status: StatusConexaoWhatsappWeb;
  conectadoEm: string | null;
  ultimaQuedaEm: string | null;
  ultimoErro: string | null;
  /** O QR atual como imagem (data URL), enquanto espera a leitura. */
  qr: string | null;
}

export interface EnvioConfirmacaoResumo {
  id: string;
  origem: 'FORMULARIO' | 'PAINEL';
  formulario: string | null;
  protocolo: string | null;
  /** Mascarado: `5562*****0000`. */
  destino: string;
  status: StatusEnvioConfirmacao;
  /** Na pendente que vai tentar de novo, o motivo da falha anterior. */
  erroMotivo: string | null;
  /** Falhas técnicas já sofridas (até 5). */
  tentativas: number;
  /** Pendente esperando a próxima tentativa: a partir de quando sai. */
  proximaTentativaEm: string | null;
  criadoEm: string;
}

/** O estado da conexão, mostrado no painel (`GET /admin/whatsapp-web`). */
export interface EstadoWhatsappWeb {
  /** O canal só conecta no processo com `WHATSAPP_WEB_ATIVO=true`. */
  ativoNesteServidor: boolean;
  producao: boolean;
  /**
   * A trava de destinos, mascarada. `null` = sem trava (só em produção);
   * `[]` = fora de produção e sem lista: nada sai.
   */
  somentePara: string[] | null;
  conexao: ConexaoWhatsappWebResumo;
}

/** A trilha de envios, mostrada no painel (`GET /admin/confirmacoes`). */
export interface PainelConfirmacoes {
  envios: EnvioConfirmacaoResumo[];
}
