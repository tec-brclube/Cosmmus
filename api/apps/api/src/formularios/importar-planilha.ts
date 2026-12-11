/**
 * Importação única das respostas antigas, da planilha do Google para o banco.
 *
 *   No Google Planilhas: abra a aba → Arquivo › Fazer download › CSV.
 *   pnpm importar:planilha ~/Downloads/Respostas.csv [outra-aba.csv ...]
 *
 * Uma aba por arquivo (cada formulário grava na sua). Protocolo que já está no
 * banco não é tocado — o que veio do site vale mais. Pode rodar de novo.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PrismaClient, type Prisma } from '@cosmmus/db';
import { lerCsv } from './formularios.regras';
import { respostasDaPlanilha } from './planilha';

async function main() {
  const arquivos = process.argv.slice(2).filter((a) => a !== '--');
  if (!arquivos.length) {
    console.error('Uso: pnpm importar:planilha <aba.csv> [outra-aba.csv ...]');
    process.exit(1);
  }
  const prisma = new PrismaClient();
  try {
    for (const arquivo of arquivos) {
      const caminho = resolve(process.env.INIT_CWD ?? process.cwd(), arquivo);
      const { respostas, ignoradas } = respostasDaPlanilha(lerCsv(readFileSync(caminho, 'utf8')));
      const existentes = new Set(
        (await prisma.respostaFormulario.findMany({ where: { protocolo: { in: respostas.map((r) => r.protocolo) } }, select: { protocolo: true } })).map(
          (r) => r.protocolo,
        ),
      );
      const novas = respostas.filter((r) => !existentes.has(r.protocolo));
      // Protocolo repetido no próprio CSV: fica a última linha.
      const porProtocolo = new Map(novas.map((r) => [r.protocolo, r]));
      const { count } = await prisma.respostaFormulario.createMany({
        data: [...porProtocolo.values()].map((r) => ({ ...r, respostas: r.respostas as unknown as Prisma.InputJsonValue, origem: 'PLANILHA' as const })),
        skipDuplicates: true,
      });
      console.log(`${arquivo}: ${count} importadas, ${existentes.size} já estavam no banco, ${ignoradas} linhas sem protocolo de formulário.`);
    }
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
