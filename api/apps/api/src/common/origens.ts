/** As origens do site que podem chamar a API (`API_CORS_ORIGIN`, separadas por vírgula). */
export function lerOrigens(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim().replace(/\/$/, ''))
      .filter(Boolean),
  );
}
