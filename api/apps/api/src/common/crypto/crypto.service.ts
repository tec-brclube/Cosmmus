import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

/**
 * Cifra simétrica AES-256-GCM para segredos guardados no banco — aqui, as
 * chaves da sessão do WhatsApp. A chave vem de `CRYPTO_ENCRYPTION_KEY` no
 * `.env` — 32 bytes em base64 ou hex. Formato armazenado:
 * `v1:<iv>:<tag>:<ciphertext>` (base64), versionado para rotação futura.
 *
 * Mesmo serviço do ERP (`COBRANCA_ENCRYPTION_KEY` lá). A diferença: aqui a
 * chave é obrigatória na subida — sem ela o serviço não tem para que existir.
 */
@Injectable()
export class CryptoService implements OnModuleInit {
  private key: Buffer | null = null;

  constructor(private readonly config: ConfigService) {}

  onModuleInit(): void {
    const raw = this.config.get<string>('CRYPTO_ENCRYPTION_KEY');
    if (!raw) {
      throw new Error('CRYPTO_ENCRYPTION_KEY ausente. Gere com: openssl rand -base64 32');
    }
    this.usarChave(raw);
  }

  /** Separado do `onModuleInit` para os testes montarem o serviço sem o Nest. */
  usarChave(raw: string): void {
    const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
    if (key.length !== 32) {
      throw new Error(
        `CRYPTO_ENCRYPTION_KEY deve ter 32 bytes (256 bits); recebeu ${key.length}. Gere com: openssl rand -base64 32`,
      );
    }
    this.key = key;
  }

  private assertKey(): Buffer {
    if (!this.key) throw new Error('CRYPTO_ENCRYPTION_KEY não configurada.');
    return this.key;
  }

  /**
   * Resumo não reversível (HMAC-SHA256 com a mesma chave). Serve para contar
   * pedidos por IP sem guardar o IP: sem a chave, não dá para testar os ~4
   * bilhões de IPv4 contra o resumo.
   */
  resumo(texto: string): string {
    return createHmac('sha256', this.assertKey()).update(texto).digest('hex').slice(0, 32);
  }

  encrypt(plaintext: string): string {
    const key = this.assertKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
  }

  decrypt(payload: string): string {
    const key = this.assertKey();
    const parts = payload.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') {
      throw new Error('Payload cifrado inválido (esperado v1:iv:tag:ciphertext).');
    }
    const [, ivB64, tagB64, ctB64] = parts;
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]).toString('utf8');
  }
}
