import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, type Profile } from 'passport-google-oauth20';
import type { GoogleProfilePayload } from './auth.types';

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  private readonly logger = new Logger(GoogleStrategy.name);

  constructor(config: ConfigService) {
    const clientID = config.get<string>('GOOGLE_CLIENT_ID') || 'pendente';
    const clientSecret = config.get<string>('GOOGLE_CLIENT_SECRET') || 'pendente';
    const callbackURL = config.get<string>('GOOGLE_CALLBACK_URL') || 'http://localhost:3333/auth/google/callback';
    super({ clientID, clientSecret, callbackURL, scope: ['email', 'profile'] });
    if (clientID === 'pendente') {
      new Logger(GoogleStrategy.name).warn('GOOGLE_CLIENT_ID/SECRET não configurados — o login com o Google vai falhar até preencher o .env.');
    }
  }

  validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: (err: Error | null, user?: GoogleProfilePayload | false, info?: { message: string }) => void,
  ): void {
    const r = perfilDoGoogle(profile);
    if ('erro' in r) {
      this.logger.warn(`Login Google recusado: ${r.erro}`);
      // Sem usuário: o guard do callback leva a frase para a tela de login.
      done(null, false, { message: r.erro });
      return;
    }
    done(null, r);
  }
}

/**
 * O perfil que o login usa, a partir do que o Google devolve — puro, testável.
 * Cópia do ERP.
 *
 * 🔒 **E-mail não verificado é recusado.** O login confia no e-mail para achar
 * convite e domínio; um e-mail que o Google não confirmou pode ser de outra
 * pessoa. Ausente conta como não verificado.
 */
export function perfilDoGoogle(
  profile: Pick<Profile, 'id' | 'emails' | 'displayName' | 'photos' | '_json'>,
): GoogleProfilePayload | { erro: string } {
  const email = profile.emails?.[0]?.value;
  if (!email) return { erro: 'Conta Google sem e-mail acessível.' };
  const json = (profile._json ?? {}) as { email_verified?: boolean | string; hd?: string };
  const verificado = json.email_verified === true || json.email_verified === 'true';
  if (!verificado) return { erro: `O Google não confirma o e-mail ${email.toLowerCase()}.` };
  return {
    googleId: profile.id,
    email: email.toLowerCase(),
    nome: profile.displayName || email,
    avatarUrl: profile.photos?.[0]?.value,
    dominioGoogle: json.hd?.toLowerCase(),
  };
}
