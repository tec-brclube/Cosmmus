import { ForbiddenException } from '@nestjs/common';
import type { StatusUsuario } from '@cosmmus/db';
import type { GoogleProfilePayload } from './auth.types';

export interface RegrasDominio {
  /** `ACESSO_DOMINIO` — só e-mails deste domínio entram. */
  dominio: string;
  /** `ACESSO_EXIGIR_WORKSPACE` — a conta tem de ser do Google Workspace do domínio (o `hd`). */
  exigirWorkspace: boolean;
}

export function lerRegrasDominio(env: { get(chave: string): string | undefined }): RegrasDominio {
  return {
    dominio: (env.get('ACESSO_DOMINIO') || 'cosmmus.com').trim().toLowerCase().replace(/^@/, ''),
    exigirWorkspace: (env.get('ACESSO_EXIGIR_WORKSPACE') ?? 'true').trim().toLowerCase() !== 'false',
  };
}

/**
 * 🔒 **Só entra conta do domínio.** O e-mail tem de terminar em `@dominio` e,
 * por padrão, a conta tem de ser do Google Workspace desse domínio — uma conta
 * Google pessoal criada com o e-mail da empresa (que sobrevive à saída da
 * pessoa) não passa. Mesma regra do ERP (ACESSO.md §3.1 lá).
 *
 * Vale também para convite: aqui não há convidado de fora.
 */
export function conferirDominio(perfil: Pick<GoogleProfilePayload, 'email' | 'dominioGoogle'>, regras: RegrasDominio): void {
  const dominioDoEmail = perfil.email.split('@')[1]?.toLowerCase();
  if (dominioDoEmail !== regras.dominio) {
    throw new ForbiddenException(`Só contas @${regras.dominio} entram na área administrativa. Você entrou como ${perfil.email}.`);
  }
  if (regras.exigirWorkspace && perfil.dominioGoogle !== regras.dominio) {
    throw new ForbiddenException(
      `A conta ${perfil.email} não é do Google Workspace de ${regras.dominio}. Entre com a conta da empresa.`,
    );
  }
}

/**
 * Recusa quem não está ATIVO, com a frase que a tela de login mostra.
 * ⚠️ A do PENDENTE diz **o que acontece a seguir** — sem isso a pessoa conclui
 * que o sistema está quebrado e tenta de novo.
 */
export function exigirAtivo(status: StatusUsuario): void {
  if (status === 'PENDENTE') {
    throw new ForbiddenException(
      'Seu acesso está aguardando a aprovação de um administrador. Avise quem cuida da área administrativa e tente de novo depois da aprovação.',
    );
  }
  if (status === 'DESATIVADO') {
    throw new ForbiddenException('Seu acesso à área administrativa está desativado. Fale com um administrador se isso for um engano.');
  }
}

/** `ACESSO_ADMINISTRADORES_INICIAIS`: e-mails separados por vírgula, em minúsculas. */
export function lerAdministradoresIniciais(valor: string | undefined): Set<string> {
  return new Set(
    (valor ?? '')
      .split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** "15m", "7d", "3600" → segundos. */
export function duracaoEmSegundos(s: string): number {
  const m = /^(\d+)\s*([smhd])?$/.exec(s.trim());
  if (!m) throw new Error(`Duração inválida: ${s}`);
  const unidade = (m[2] ?? 's') as 's' | 'm' | 'h' | 'd';
  return Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[unidade];
}
