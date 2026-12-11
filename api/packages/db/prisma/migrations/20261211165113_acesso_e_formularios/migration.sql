-- CreateEnum
CREATE TYPE "StatusUsuario" AS ENUM ('PENDENTE', 'ATIVO', 'DESATIVADO');

-- CreateEnum
CREATE TYPE "TipoAjustePermissao" AS ENUM ('CONCEDIDA', 'RETIRADA');

-- CreateEnum
CREATE TYPE "StatusRespostaFormulario" AS ENUM ('EM_PREENCHIMENTO', 'CONCLUIDA');

-- CreateEnum
CREATE TYPE "OrigemRespostaFormulario" AS ENUM ('SITE', 'PLANILHA');

-- CreateTable
CREATE TABLE "usuarios" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "googleId" TEXT,
    "status" "StatusUsuario" NOT NULL DEFAULT 'PENDENTE',
    "statusAlteradoEm" TIMESTAMP(3),
    "statusAlteradoPorId" TEXT,
    "ultimoLoginEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "funcoes" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "descricao" TEXT,
    "permissoes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "funcoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios_funcoes" (
    "usuarioId" TEXT NOT NULL,
    "funcaoId" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuarios_funcoes_pkey" PRIMARY KEY ("usuarioId","funcaoId")
);

-- CreateTable
CREATE TABLE "usuarios_permissoes_ajustes" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "permissao" TEXT NOT NULL,
    "tipo" "TipoAjustePermissao" NOT NULL,
    "criadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuarios_permissoes_ajustes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "convites" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "funcoesSlug" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "aceitoEm" TIMESTAMP(3),
    "canceladoEm" TIMESTAMP(3),
    "criadoPorId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "convites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiraEm" TIMESTAMP(3) NOT NULL,
    "revogadoEm" TIMESTAMP(3),
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userAgent" TEXT,
    "ip" TEXT,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "respostas_formulario" (
    "id" TEXT NOT NULL,
    "protocolo" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "formulario" TEXT NOT NULL,
    "status" "StatusRespostaFormulario" NOT NULL DEFAULT 'EM_PREENCHIMENTO',
    "etapa" TEXT,
    "respostas" JSONB NOT NULL,
    "nome" TEXT,
    "email" TEXT,
    "telefone" TEXT,
    "organizacao" TEXT,
    "dataHoraSite" TEXT,
    "origem" "OrigemRespostaFormulario" NOT NULL DEFAULT 'SITE',
    "chaveHash" TEXT,
    "ipHash" TEXT,
    "iniciadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "concluidoEm" TIMESTAMP(3),
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "respostas_formulario_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_googleId_key" ON "usuarios"("googleId");

-- CreateIndex
CREATE UNIQUE INDEX "funcoes_slug_key" ON "funcoes"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_permissoes_ajustes_usuarioId_permissao_key" ON "usuarios_permissoes_ajustes"("usuarioId", "permissao");

-- CreateIndex
CREATE INDEX "convites_email_idx" ON "convites"("email");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_tokenHash_key" ON "refresh_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "refresh_tokens_usuarioId_idx" ON "refresh_tokens"("usuarioId");

-- CreateIndex
CREATE UNIQUE INDEX "respostas_formulario_protocolo_key" ON "respostas_formulario"("protocolo");

-- CreateIndex
CREATE INDEX "respostas_formulario_tipo_status_iniciadoEm_idx" ON "respostas_formulario"("tipo", "status", "iniciadoEm");

-- CreateIndex
CREATE INDEX "respostas_formulario_iniciadoEm_idx" ON "respostas_formulario"("iniciadoEm");

-- CreateIndex
CREATE INDEX "respostas_formulario_ipHash_iniciadoEm_idx" ON "respostas_formulario"("ipHash", "iniciadoEm");

-- AddForeignKey
ALTER TABLE "usuarios_funcoes" ADD CONSTRAINT "usuarios_funcoes_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios_funcoes" ADD CONSTRAINT "usuarios_funcoes_funcaoId_fkey" FOREIGN KEY ("funcaoId") REFERENCES "funcoes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios_permissoes_ajustes" ADD CONSTRAINT "usuarios_permissoes_ajustes_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios_permissoes_ajustes" ADD CONSTRAINT "usuarios_permissoes_ajustes_criadoPorId_fkey" FOREIGN KEY ("criadoPorId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Funções de partida (docs: api/README.md › Acesso). Administrador é de sistema:
-- tem tudo e não se edita. "Formulários" é o ponto de partida para a equipe.
INSERT INTO "funcoes" ("id", "slug", "nome", "descricao", "permissoes", "ativo", "criadoEm", "atualizadoEm") VALUES
  ('funcao_administrador', 'administrador', 'Administrador', 'Tem todas as permissões, sempre. Não se edita.', ARRAY[]::TEXT[], true, NOW(), NOW()),
  ('funcao_formularios', 'formularios', 'Formulários', 'Vê e exporta os formulários preenchidos no site.', ARRAY['formularios.ver', 'formularios.exportar']::TEXT[], true, NOW(), NOW());
