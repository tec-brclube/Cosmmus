-- CreateEnum
CREATE TYPE "StatusConexaoWhatsappWeb" AS ENUM ('DESCONECTADO', 'AGUARDANDO_QR', 'CONECTADO', 'CAIU');

-- CreateEnum
CREATE TYPE "StatusEnvioConfirmacao" AS ENUM ('PENDENTE', 'ENVIADA', 'ENTREGUE', 'LIDA', 'FALHOU');

-- CreateEnum
CREATE TYPE "OrigemEnvioConfirmacao" AS ENUM ('FORMULARIO', 'PAINEL');

-- CreateTable
CREATE TABLE "conexoes_whatsapp_web" (
    "id" TEXT NOT NULL,
    "rotulo" TEXT NOT NULL,
    "telefone" TEXT,
    "nomePerfil" TEXT,
    "status" "StatusConexaoWhatsappWeb" NOT NULL DEFAULT 'DESCONECTADO',
    "conectadoEm" TIMESTAMP(3),
    "ultimaQuedaEm" TIMESTAMP(3),
    "ultimoErro" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "conexoes_whatsapp_web_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chaves_whatsapp_web" (
    "id" TEXT NOT NULL,
    "conexaoId" TEXT NOT NULL,
    "chave" TEXT NOT NULL,
    "valorEnc" TEXT NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chaves_whatsapp_web_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "envios_confirmacao" (
    "id" TEXT NOT NULL,
    "origem" "OrigemEnvioConfirmacao" NOT NULL,
    "formulario" TEXT,
    "protocolo" TEXT,
    "destinoTelefone" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "status" "StatusEnvioConfirmacao" NOT NULL DEFAULT 'PENDENTE',
    "erroMotivo" TEXT,
    "idExterno" TEXT,
    "ipHash" TEXT,
    "conexaoId" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enviadoEm" TIMESTAMP(3),
    "entregueEm" TIMESTAMP(3),
    "lidoEm" TIMESTAMP(3),
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "envios_confirmacao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chaves_whatsapp_web_conexaoId_chave_key" ON "chaves_whatsapp_web"("conexaoId", "chave");

-- CreateIndex
CREATE UNIQUE INDEX "envios_confirmacao_protocolo_key" ON "envios_confirmacao"("protocolo");

-- CreateIndex
CREATE UNIQUE INDEX "envios_confirmacao_idExterno_key" ON "envios_confirmacao"("idExterno");

-- CreateIndex
CREATE INDEX "envios_confirmacao_status_criadoEm_idx" ON "envios_confirmacao"("status", "criadoEm");

-- CreateIndex
CREATE INDEX "envios_confirmacao_destinoTelefone_criadoEm_idx" ON "envios_confirmacao"("destinoTelefone", "criadoEm");

-- CreateIndex
CREATE INDEX "envios_confirmacao_ipHash_criadoEm_idx" ON "envios_confirmacao"("ipHash", "criadoEm");

-- CreateIndex
CREATE INDEX "envios_confirmacao_criadoEm_idx" ON "envios_confirmacao"("criadoEm");

-- AddForeignKey
ALTER TABLE "chaves_whatsapp_web" ADD CONSTRAINT "chaves_whatsapp_web_conexaoId_fkey" FOREIGN KEY ("conexaoId") REFERENCES "conexoes_whatsapp_web"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "envios_confirmacao" ADD CONSTRAINT "envios_confirmacao_conexaoId_fkey" FOREIGN KEY ("conexaoId") REFERENCES "conexoes_whatsapp_web"("id") ON DELETE SET NULL ON UPDATE CASCADE;
