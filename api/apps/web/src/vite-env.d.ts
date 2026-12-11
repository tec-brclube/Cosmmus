/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Endereço da API. Vazio = `/api` (o proxy do Vite no dev; o do Nginx em produção). */
  readonly VITE_API_URL?: string;
}
