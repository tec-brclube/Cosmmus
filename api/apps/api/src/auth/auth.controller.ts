import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { z } from '@cosmmus/shared';
import { Public } from '../common/auth/public.decorator';
import { CurrentUser } from '../common/auth/current-user.decorator';
import type { UsuarioLogado } from '../common/auth/usuario-logado';
import { ZodPipe } from '../common/zod/zod-validation.pipe';
import { SoLogado } from '../permissoes/so-logado.decorator';
import { AuthService } from './auth.service';
import type { GoogleProfilePayload } from './auth.types';
import { GoogleAuthGuard } from './google-auth.guard';

const RefreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  /** Inicia o login — o Passport redireciona para o Google. */
  @Public()
  @Get('google')
  @UseGuards(GoogleAuthGuard)
  google(): void {
    // O Passport cuida do redirect.
  }

  /** Volta do Google: emite os tokens e manda o navegador para a área administrativa. */
  @Public()
  @Get('google/callback')
  @UseGuards(GoogleAuthGuard)
  async googleCallback(@Req() req: Request & { erroLogin?: string }, @Res() res: Response) {
    const web = (this.config.get<string>('WEB_BASE_URL') || 'http://localhost:5174/admin').replace(/\/$/, '');
    const paraLogin = (erro: string) => res.redirect(`${web}/login?${new URLSearchParams({ erro }).toString()}`);
    if (!req.user) return paraLogin(req.erroLogin ?? 'O login com o Google não foi concluído.');
    try {
      const tokens = await this.auth.loginComGoogle(req.user as GoogleProfilePayload, {
        ip: req.ip,
        userAgent: req.get('user-agent') ?? undefined,
      });
      const params = new URLSearchParams({
        access: tokens.accessToken,
        refresh: tokens.refreshToken,
        exp: String(tokens.accessExpiresIn),
      });
      // No fragmento (#): os tokens não aparecem nos logs de servidor nenhum.
      return res.redirect(`${web}/auth/callback#${params.toString()}`);
    } catch (err) {
      return paraLogin(err instanceof Error ? err.message : 'Falha no login.');
    }
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body(new ZodPipe(RefreshSchema)) body: z.infer<typeof RefreshSchema>, @Req() req: Request) {
    return this.auth.refresh(body.refreshToken, { ip: req.ip, userAgent: req.get('user-agent') ?? undefined });
  }

  @Public()
  @Post('logout')
  @HttpCode(200)
  async logout(@Body() body: { refreshToken?: unknown }) {
    if (typeof body?.refreshToken === 'string') await this.auth.logout(body.refreshToken);
    return { ok: true };
  }

  @SoLogado()
  @Get('me')
  me(@CurrentUser() user: UsuarioLogado) {
    return this.auth.me(user.userId);
  }
}
