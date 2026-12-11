/**
 * As origens do site que podem chamar a API (`API_CORS_ORIGIN`, separadas por vírgula).
 * Um endereço com caminho vira só a origem: `https://cosmmus.com/admin` → `https://cosmmus.com`.
 */
export function lerOrigens(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? 'http://localhost:3000')
      .split(',')
      .map((o) => paraOrigem(o.trim()))
      .filter(Boolean),
  );
}

function paraOrigem(endereco: string): string {
  try {
    return new URL(endereco).origin;
  } catch {
    return endereco.replace(/\/$/, '');
  }
}
