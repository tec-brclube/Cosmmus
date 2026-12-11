import {
  BufferJSON,
  initAuthCreds,
  proto,
  type AuthenticationCreds,
  type AuthenticationState,
  type SignalDataSet,
  type SignalDataTypeMap,
} from 'baileys';

/**
 * Onde as chaves moram. Separado do Prisma para o teste poder usar um `Map`.
 * `valor` já chega cifrado — quem implementa só guarda texto.
 */
export interface ArmazemChaves {
  ler(chave: string): Promise<string | null>;
  gravar(chave: string, valor: string): Promise<void>;
  apagar(chave: string): Promise<void>;
}

export interface Cifra {
  encrypt(texto: string): string;
  decrypt(texto: string): string;
}

const CREDS = 'creds';

/**
 * A sessão do aparelho vinculado guardada no banco, cifrada — o equivalente do
 * `useMultiFileAuthState` do Baileys, que o próprio Baileys diz não servir para
 * produção (grava em arquivo solto, em texto claro). Cópia do ERP.
 *
 * 🚨 **O conteúdo destas chaves É a conta do WhatsApp.** Cada valor passa pelo
 * `CryptoService` antes de sair daqui; ninguém fora deste arquivo vê o JSON.
 *
 * O formato é o do Baileys (`BufferJSON`), porque as chaves carregam `Buffer`
 * dentro de objetos — `JSON.stringify` puro perderia os bytes.
 */
export async function sessaoNoBanco(
  armazem: ArmazemChaves,
  cifra: Cifra,
): Promise<{ state: AuthenticationState; salvarCreds: () => Promise<void> }> {
  const ler = async <T>(chave: string): Promise<T | null> => {
    const bruto = await armazem.ler(chave);
    if (!bruto) return null;
    return JSON.parse(cifra.decrypt(bruto), BufferJSON.reviver) as T;
  };
  const gravar = (chave: string, valor: unknown) =>
    armazem.gravar(chave, cifra.encrypt(JSON.stringify(valor, BufferJSON.replacer)));

  const creds: AuthenticationCreds = (await ler<AuthenticationCreds>(CREDS)) ?? initAuthCreds();

  return {
    state: {
      creds,
      keys: {
        get: async <T extends keyof SignalDataTypeMap>(tipo: T, ids: string[]) => {
          const dados: { [id: string]: SignalDataTypeMap[T] } = {};
          await Promise.all(
            ids.map(async (id) => {
              let valor = await ler<SignalDataTypeMap[T]>(chaveDe(tipo, id));
              // Mesmo tratamento do `useMultiFileAuthState`: esta chave volta
              // como objeto protobuf, não JSON solto.
              if (tipo === 'app-state-sync-key' && valor) {
                valor = proto.Message.AppStateSyncKeyData.fromObject(valor as object) as unknown as SignalDataTypeMap[T];
              }
              if (valor) dados[id] = valor;
            }),
          );
          return dados;
        },
        set: async (dados: SignalDataSet) => {
          const tarefas: Promise<void>[] = [];
          for (const tipo of Object.keys(dados) as (keyof SignalDataTypeMap)[]) {
            const porId = dados[tipo] ?? {};
            for (const id of Object.keys(porId)) {
              const valor = porId[id];
              const chave = chaveDe(tipo, id);
              tarefas.push(valor ? gravar(chave, valor) : armazem.apagar(chave));
            }
          }
          await Promise.all(tarefas);
        },
      },
    },
    salvarCreds: () => gravar(CREDS, creds),
  };
}

export function chaveDe(tipo: string, id: string): string {
  return `${tipo}-${id}`;
}
