import { z } from 'zod';

/**
 * Os formulários do site que pedem confirmação por WhatsApp, pelo prefixo do
 * protocolo (o `protocolPrefix` dos FormSpec do site).
 *
 * O nome do formulário vem daqui, e não do navegador: assim o endereço público
 * não aceita texto livre para pôr na mensagem — ninguém consegue usar o número
 * da Cosmmus para mandar um texto qualquer.
 */
export const FORMULARIOS: Readonly<Record<string, string>> = {
  COSMMUS: 'Caracterização Organizacional',
  DIAG: 'Diagnóstico Cosmmus',
  COOP: 'Cosmmus Coop',
};

/** Formato gerado por `generateProtocol` no site: PREFIXO-AAAAMMDD-XXXX. */
const PROTOCOLO = /^([A-Z]{2,12})-(\d{8})-([A-Z0-9]{4})$/;

/** O nome do formulário de um protocolo, ou `null` se o protocolo não é de um formulário conhecido. */
export function formularioDoProtocolo(protocolo: string): string | null {
  const tipo = tipoDoProtocolo(protocolo);
  return tipo ? FORMULARIOS[tipo]! : null;
}

/** O prefixo (COSMMUS, DIAG, COOP) de um protocolo de formulário conhecido, ou `null`. */
export function tipoDoProtocolo(protocolo: string): string | null {
  const m = PROTOCOLO.exec(protocolo);
  if (!m || !(m[1]! in FORMULARIOS)) return null;
  return m[1]!;
}

/**
 * O que o site manda ao concluir um formulário (`POST /confirmacoes`).
 * O telefone chega como a pessoa digitou; quem normaliza é a API.
 */
export const ConfirmacaoFormularioSchema = z.object({
  protocolo: z
    .string()
    .trim()
    .max(40)
    .refine((p) => formularioDoProtocolo(p) !== null, 'Protocolo de formulário desconhecido.'),
  telefone: z.string().trim().min(8, 'Informe o telefone.').max(40),
  nome: z.string().trim().max(120).optional().default(''),
});
export type ConfirmacaoFormulario = z.infer<typeof ConfirmacaoFormularioSchema>;

export interface ConfirmacaoRecebida {
  /** `true` quando o protocolo já tinha confirmação — nada novo foi enfileirado. */
  repetido: boolean;
}
