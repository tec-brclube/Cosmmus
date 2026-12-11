/** Quem fez a requisição, como o `JwtStrategy` deixa em `req.user`. */
export interface UsuarioLogado {
  userId: string;
}
