export interface GoogleProfilePayload {
  googleId: string;
  email: string;
  nome: string;
  avatarUrl?: string;
  /**
   * O `hd` do Google: o domínio do **Google Workspace** dono da conta. Só existe
   * em conta Workspace — uma conta pessoal criada com um e-mail do domínio não
   * traz. É o que o login confere (ACESSO_EXIGIR_WORKSPACE).
   */
  dominioGoogle?: string;
}

export interface JwtPayload {
  /** usuario.id */
  sub: string;
}
