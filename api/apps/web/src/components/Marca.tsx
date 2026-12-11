/** O nome da marca como no site: COSMMUS em negrito e "Business" leve. */
export function Marca({ claro = true }: { claro?: boolean }) {
  return (
    <span className={`inline-flex items-baseline gap-1.5 ${claro ? 'text-white' : 'text-paper-ink'}`}>
      <span className="font-extrabold tracking-[0.18em] text-[17px]">COSMMUS</span>
      <span className="font-light text-[15px] opacity-80">Business</span>
    </span>
  );
}
