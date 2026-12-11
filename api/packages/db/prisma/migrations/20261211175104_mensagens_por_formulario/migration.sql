-- CreateTable
CREATE TABLE "mensagens_confirmacao" (
    "tipo" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,
    "atualizadoPorId" TEXT,

    CONSTRAINT "mensagens_confirmacao_pkey" PRIMARY KEY ("tipo")
);

-- AddForeignKey
ALTER TABLE "mensagens_confirmacao" ADD CONSTRAINT "mensagens_confirmacao_atualizadoPorId_fkey" FOREIGN KEY ("atualizadoPorId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
