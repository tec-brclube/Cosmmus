-- AlterTable
ALTER TABLE "envios_confirmacao" ADD COLUMN     "enfileiradoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "proximaTentativaEm" TIMESTAMP(3),
ADD COLUMN     "tentativas" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "envios_confirmacao_status_enfileiradoEm_idx" ON "envios_confirmacao"("status", "enfileiradoEm");
