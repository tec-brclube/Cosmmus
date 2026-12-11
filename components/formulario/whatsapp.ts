import { FormValues } from './types';
import { sendToApi } from './api';

/**
 * Confirmação por WhatsApp para quem preencheu um formulário.
 *
 * Quem envia é o serviço em `api/` (celular conectado por QR code).
 * O site só avisa "este protocolo foi concluído, mande a confirmação para este
 * número". Sem `VITE_API_URL`, nada acontece — o formulário funciona
 * exatamente como antes.
 *
 * O aviso nunca atrapalha o envio do formulário: não é esperado. Se a API
 * estiver fora do ar, o pedido fica guardado no navegador e sai depois (até
 * 24 horas); a API manda uma confirmação só por protocolo.
 */

/** Onde estão o telefone e o nome em cada formulário (ids dos campos). */
export interface WhatsappFields {
  phoneField: string;
  nameField?: string;
}

export const requestWhatsappConfirmation = (
  fields: WhatsappFields | undefined,
  values: FormValues,
  protocol: string,
): void => {
  if (!fields) return;
  const phone = values[fields.phoneField];
  if (typeof phone !== 'string' || !phone.trim()) return;
  const name = fields.nameField ? values[fields.nameField] : undefined;
  sendToApi(
    '/confirmacoes',
    { protocolo: protocol, telefone: phone, nome: typeof name === 'string' ? name : '' },
    `confirmacoes:${protocol}`,
  );
};
