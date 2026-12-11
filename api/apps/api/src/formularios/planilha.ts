import { formularioDoProtocolo, lerLinhaFormulario, statusDaPlanilha, tipoDoProtocolo, type ParPerguntaResposta, type StatusRespostaFormulario } from '@cosmmus/shared';
import { dataDaPlanilha } from './formularios.regras';

export interface RespostaDaPlanilha {
  protocolo: string;
  tipo: string;
  formulario: string;
  status: StatusRespostaFormulario;
  etapa: string | null;
  respostas: ParPerguntaResposta[];
  nome: string | null;
  email: string | null;
  telefone: string | null;
  organizacao: string | null;
  dataHoraSite: string | null;
  iniciadoEm: Date;
  concluidoEm: Date | null;
}

/**
 * Converte o CSV de uma aba da planilha (já lido em linhas) nas respostas a
 * importar. A primeira linha são os cabeçalhos — os mesmos que o site manda.
 * Linha sem protocolo de formulário conhecido é ignorada e contada.
 */
export function respostasDaPlanilha(linhas: string[][]): { respostas: RespostaDaPlanilha[]; ignoradas: number } {
  const [cabecalhos, ...dados] = linhas;
  if (!cabecalhos) return { respostas: [], ignoradas: 0 };
  const col = (nome: string) => cabecalhos.findIndex((c) => c.trim() === nome);
  const iProtocolo = col('Protocolo');
  if (iProtocolo < 0) throw new Error('A primeira linha do CSV não tem a coluna "Protocolo". Exporte a aba inteira, com os cabeçalhos.');
  const iData = col('Data/hora');
  const iStatus = col('Status');
  const iAtualizacao = col('Última atualização');
  const iEtapa = col('Etapa alcançada');

  const respostas: RespostaDaPlanilha[] = [];
  let ignoradas = 0;
  for (const valores of dados) {
    const protocolo = (valores[iProtocolo] ?? '').trim();
    const tipo = tipoDoProtocolo(protocolo);
    if (!tipo) {
      ignoradas++;
      continue;
    }
    const dataHora = iData >= 0 ? (valores[iData] ?? '').trim() : '';
    const status = statusDaPlanilha(iStatus >= 0 ? (valores[iStatus] ?? '') : '');
    const linha = lerLinhaFormulario(tipo, cabecalhos, valores);
    respostas.push({
      protocolo,
      tipo,
      formulario: formularioDoProtocolo(protocolo)!,
      status,
      etapa: iEtapa >= 0 ? (valores[iEtapa] ?? '').trim() || null : null,
      respostas: linha.respostas,
      nome: linha.nome,
      email: linha.email,
      telefone: linha.telefone,
      organizacao: linha.organizacao,
      dataHoraSite: dataHora || null,
      iniciadoEm: dataDaPlanilha(dataHora) ?? new Date(),
      concluidoEm: status === 'CONCLUIDA' ? dataDaPlanilha(iAtualizacao >= 0 ? (valores[iAtualizacao] ?? '') : '') : null,
    });
  }
  return { respostas, ignoradas };
}
