import { z } from 'zod';
import type { Permissao } from './permissoes.ts';

export type StatusUsuario = 'PENDENTE' | 'ATIVO' | 'DESATIVADO';

/** Quem está logado (`GET /auth/me`). As permissões só escondem telas: quem barra é a API. */
export interface Me {
  id: string;
  email: string;
  nome: string;
  avatarUrl: string | null;
  funcoes: { slug: string; nome: string }[];
  permissoes: Permissao[];
  /** Tem a função Administrador: tem tudo. */
  administrador: boolean;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  /** Segundos. */
  accessExpiresIn: number;
}

export interface UsuarioResumo {
  id: string;
  email: string;
  nome: string;
  avatarUrl: string | null;
  status: StatusUsuario;
  funcoes: { slug: string; nome: string; ativo: boolean }[];
  ultimoLoginEm: string | null;
  criadoEm: string;
  statusAlteradoEm: string | null;
}

export interface ConviteResumo {
  id: string;
  email: string;
  funcoes: { slug: string; nome: string }[];
  expiraEm: string;
  criadoEm: string;
  criadoPor: string | null;
}

const slugs = z.array(z.string().trim().min(1).max(60)).max(20);

/** Aprovar exige ao menos uma função no mesmo ato — sem ela a pessoa entra e não vê nada. */
export const AprovarUsuarioSchema = z.object({
  funcoesSlug: slugs.min(1, 'Escolha ao menos uma função.'),
});
export type AprovarUsuario = z.infer<typeof AprovarUsuarioSchema>;

export const DefinirFuncoesSchema = z.object({ funcoesSlug: slugs });
export type DefinirFuncoes = z.infer<typeof DefinirFuncoesSchema>;

/** O e-mail tem de ser do domínio liberado — a API confere com o `ACESSO_DOMINIO`. */
export const CriarConviteSchema = z.object({
  email: z.string().trim().toLowerCase().email('E-mail inválido.').max(160),
  funcoesSlug: slugs.min(1, 'Escolha ao menos uma função.'),
});
export type CriarConvite = z.infer<typeof CriarConviteSchema>;
