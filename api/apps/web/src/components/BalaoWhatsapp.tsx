import { Fragment, type ReactNode } from 'react';

/**
 * A mensagem como aparece no WhatsApp: *negrito*, _itálico_, ~riscado~ e as
 * quebras de linha. Monta elementos do React (nada de HTML cru), então o texto
 * digitado nunca vira marcação.
 */
function formatar(linha: string): ReactNode[] {
  return linha.split(/(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~)/g).map((parte, i) => {
    if (/^\*[^*]+\*$/.test(parte)) return <strong key={i}>{parte.slice(1, -1)}</strong>;
    if (/^_[^_]+_$/.test(parte)) return <em key={i}>{parte.slice(1, -1)}</em>;
    if (/^~[^~]+~$/.test(parte)) return <s key={i}>{parte.slice(1, -1)}</s>;
    return <Fragment key={i}>{parte}</Fragment>;
  });
}

export function BalaoWhatsapp({ texto }: { texto: string }) {
  const linhas = texto.split('\n');
  return (
    <div className="rounded-xl bg-[#efeae2] p-4">
      <div className="ml-auto max-w-[95%] w-fit rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-2 text-[14px] leading-snug text-[#111b21] shadow-sm break-words">
        {linhas.map((l, i) => (
          <Fragment key={i}>
            {formatar(l)}
            {i < linhas.length - 1 && <br />}
          </Fragment>
        ))}
      </div>
    </div>
  );
}
