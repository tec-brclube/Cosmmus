# API da Cosmmus: formulários, área administrativa e WhatsApp

Serviço próprio do site (não roda na Vercel). Faz três coisas:

1. **Guarda todos os formulários do site** (`/aplicacaocosmmus`, `/diagnostico` e o contato da `/coop`) num
   Postgres, inclusive quem começou e não terminou. A planilha do Google continua recebendo tudo, como antes.
2. **Área administrativa** (`apps/web`): login com o Google, **só para e-mails @cosmmus.com**, controle de acesso
   com funções e permissões como no ERP, e as respostas de todos os formulários (busca, detalhe, exportação).
3. **Confirmação por WhatsApp**: quando alguém conclui um formulário, um **celular da Cosmmus conectado por QR code**
   manda uma mensagem confirmando o recebimento, pela **[Baileys](https://github.com/WhiskeySockets/Baileys)
   `7.0.0-rc14`**, a mesma API não oficial do ERP do BR Clube.

> 🧪 Cada formulário tem a **sua** mensagem, editável na área administrativa (**Mensagens**). Os textos padrão
> ainda começam com "MENSAGEM DE TESTE", para quem recebe saber; para tirar, basta apagar essa linha no painel.
> Os padrões ficam em [`packages/shared/src/mensagens.ts`](packages/shared/src/mensagens.ts).

## Stack e padrões (os mesmos do ERP)

pnpm workspaces + Turborepo · NestJS 11 · Prisma 5 · PostgreSQL 16 · Zod compartilhado em `packages/shared` ·
Passport (Google OAuth) + JWT · React 19 + Vite + Tailwind na área administrativa · Vitest.

```
api/
├── apps/api/                     NestJS: um módulo por domínio (controller, service, module)
│   └── src/
│       ├── auth/                 login com o Google, JWT + refresh token, regras do domínio
│       ├── permissoes/           catálogo, funções, ajustes por pessoa, guard global
│       ├── usuarios/             aprovar, convidar, desativar, dar funções
│       ├── formularios/          respostas do site, lista, CSV, importação da planilha
│       ├── whatsapp-web/         a conexão do celular (cópia reduzida do módulo do ERP)
│       ├── confirmacoes/         endereço público, fila no banco, trilha de envios
│       ├── common/               prisma, crypto, zod (pipe + filtro), guard do JWT
│       └── health/
├── apps/web/                     área administrativa (React + Vite, porta 5174)
├── packages/db/                  Prisma (schema + migrations)
├── packages/shared/              schemas Zod, tipos e o catálogo de permissões (API e web)
└── docker-compose.yml            Postgres de desenvolvimento
```

O que veio do ERP e como ficou aqui:

| ERP | Aqui |
| --- | --- |
| Login Google (Passport) → JWT de 15 min + refresh token de 7 dias, rotativo e guardado como hash | Igual |
| Catálogo de permissões no código, funções que combinam permissões, ajustes por pessoa (conceder/retirar) | Igual |
| Função de sistema com tudo, que não se edita | `Administrador` |
| Pedido de acesso fica pendente até alguém aprovar; convite deixa entrar direto | Igual. O convite leva só funções, sem ajustes por pessoa |
| Empresas (tenants) e superadmin | Não há: é uma empresa só |
| Rota sem `@Permite` passa para qualquer logado | **Rota sem decisão é recusada**: toda rota diz `@Public`, `@SoLogado` ou `@Permite(...)` (um teste confere) |
| Primeiro administrador pelo seed | Pela variável `ACESSO_ADMINISTRADORES_INICIAIS` |
| `WhatsappWebService`, `whatsapp-web.regras.ts`, `whatsapp-web-sessao.ts` | Os mesmos arquivos, reduzidos a **um** número e só envio de texto |
| `ConexaoWhatsappWeb` / `ChaveWhatsappWeb` (sessão cifrada pelo `CryptoService`) | Iguais, sem `tenantId` |
| `WHATSAPP_WEB_ATIVO`, `WHATSAPP_WEB_SOMENTE_PARA` | Mesmas variáveis e mesma regra: fora de produção, sem lista, nada sai |

## Área administrativa

O site mostra o botão **Área administrativa** no rodapé quando `VITE_ADMIN_URL` está preenchida.

**Quem entra**
- Só contas Google com e-mail `@ACESSO_DOMINIO` (`cosmmus.com`) verificado. Com `ACESSO_EXIGIR_WORKSPACE=true`, a
  conta precisa ser do Google Workspace da Cosmmus: uma conta Google pessoal criada com o e-mail da empresa é recusada.
- No primeiro acesso a pessoa fica **aguardando aprovação** e não vê nada. Um administrador aprova em **Usuários**,
  escolhendo ao menos uma função, ou recusa.
- Com **convite** (Usuários → Convidar), a pessoa entra direto com as funções escolhidas. Nenhum e-mail é enviado:
  avise a pessoa. O convite vale 7 dias.
- Os e-mails em `ACESSO_ADMINISTRADORES_INICIAIS` entram como Administrador **enquanto não houver nenhum
  Administrador ativo**. É só para o primeiro acesso; depois, quem dá acesso é a tela de Usuários.

**Permissões** (catálogo em [`packages/shared/src/permissoes.ts`](packages/shared/src/permissoes.ts))

| Permissão | Libera |
| --- | --- |
| `formularios.ver` | Lista e respostas completas dos formulários |
| `formularios.exportar` | Baixar as respostas em CSV (abre no Excel) |
| `config.whatsapp` | Conectar o celular, mensagem de teste, envios (e ver as mensagens, sem editar) |
| `config.mensagens` | Editar o texto da confirmação de cada formulário e restaurar o padrão |
| `config.usuarios.gerir` | Aprovar, convidar, desativar, dar funções e ajustes |
| `config.funcoes.gerir` | Criar e editar funções |

Vêm duas funções prontas: **Administrador** (tudo, não se edita) e **Formulários** (ver e exportar). Outras se criam
na tela **Funções**. Em cada pessoa dá para **conceder** uma permissão a mais ou **retirar** uma que a função dá. As
mudanças valem na hora, inclusive para quem está logado.

**Travas**: ninguém desativa a si mesmo nem muda as próprias funções ou permissões; só um Administrador dá, tira,
desativa ou reativa um Administrador; o último Administrador ativo não sai. Desativar derruba a sessão na hora.

**Formulários**: a lista mostra todas as respostas, inclusive as em preenchimento (com a etapa alcançada), com busca
por nome, e-mail, telefone, organização ou protocolo. A resposta abre com todas as perguntas, atalhos para e-mail e
WhatsApp e impressão.

## Como funciona

```
Site (Vercel) ──a cada etapa──▶ Google Sheets (como antes)
     │
     ├─ a cada etapa ──POST /formularios/respostas──▶ API ──▶ Postgres ──▶ área administrativa
     │
     └─ ao concluir ──POST /confirmacoes { protocolo, telefone, nome }──▶ API ──▶ fila ──▶ WhatsApp
```

- O site não espera a API: com ela fora do ar, o formulário funciona igual e a planilha recebe tudo.
- **Respostas**: o site manda o mesmo corpo que vai para a planilha, mais uma **chave** aleatória que o navegador
  gera para cada protocolo. A API guarda o hash da chave e só aceita atualizar a resposta de quem a tem, para ninguém
  sobrescrever a resposta de outra pessoa sabendo o protocolo. Resposta concluída não volta a "em preenchimento".
  O formulário vem do prefixo do protocolo (`COSMMUS`, `DIAG`, `COOP`), não do navegador.
- **Confirmação**: a API responde `202` e grava como `PENDENTE`; o worker manda uma a cada 3 s. Do nome só entra o
  primeiro nome, e só se parecer um nome: o endereço público não serve para mandar texto qualquer.
- **Mensagens**: uma por formulário (pelo prefixo do protocolo). Sem edição, vale o padrão do shared; editada no
  painel, fica em `MensagemConfirmacao` (com quem editou e quando). O texto aceita `{nome}`, `{protocolo}` e
  `{formulario}`; outra `{...}` é recusada ao salvar. Sem nome, `{nome}` some junto com a vírgula ("Olá, {nome}!" →
  "Olá!"). A prévia do painel usa a mesma função da API (`montarMensagem`), e o envio guarda o texto pronto ao
  entrar na fila: editar vale para as próximas confirmações, não para as que já estão esperando.

### Quando algo falha

| Falha | O que acontece |
| --- | --- |
| **API fora do ar** (ou internet caiu) quando a pessoa conclui | O site tenta de novo em 5 s, 15 s e 45 s. Não deu, guarda o envio no navegador (`localStorage`) e manda na próxima vez que a pessoa abrir o site, por até 24 h ([components/formulario/api.ts](../components/formulario/api.ts)). A API ignora o repetido do mesmo protocolo. |
| **API reinicia** com mensagens na fila | Nada se perde: a fila está no Postgres e continua quando ela volta. |
| **Celular desconectado** | A mensagem espera na fila por até **6 h** desde que entrou nela; depois vira `FALHOU` (expirou). |
| **Falha técnica no envio** (conexão caiu no meio, timeout) | Volta à fila e tenta de novo em 30 s, 2 min, 10 min e 30 min. Na 5ª falha, `FALHOU`. |
| **Recusa definitiva** (sem WhatsApp, telefone inválido, trava de teste) | `FALHOU` na hora, com o motivo: tentar de novo daria o mesmo. |
| Qualquer `FALHOU` | Na área administrativa, **WhatsApp → Últimos envios → Reenviar** põe de volta na fila do zero (a trava é conferida de novo). |

O que não está coberto: a API fora do ar e a pessoa nunca mais abrir o site (ou abrir em outro navegador). A
resposta continua na planilha e pode ser trazida com a importação; a confirmação daquele protocolo não sai.

## Rodar localmente

Precisa de Node 22.12+, pnpm e Docker.

```bash
cd api
pnpm install
cp .env.example .env
```

Preencha no `.env`:
- `CRYPTO_ENCRYPTION_KEY` (`openssl rand -base64 32`) e `JWT_SECRET` (`openssl rand -base64 48`);
- `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` (veja **Login com o Google** abaixo);
- `ACESSO_ADMINISTRADORES_INICIAIS` com o seu e-mail @cosmmus.com;
- `WHATSAPP_WEB_SOMENTE_PARA` com **o seu número** com DDD (fora de produção, só ele recebe).

```bash
pnpm db:up          # Postgres na porta 5434
pnpm db:deploy      # aplica as migrations
pnpm db:generate    # client do Prisma
pnpm dev            # API em http://localhost:3333 e área administrativa em http://localhost:5174
```

1. Abra http://localhost:5174 e entre com o Google.
2. Em **WhatsApp**, clique em **Conectar** e, no celular, **WhatsApp → Aparelhos conectados → Conectar um aparelho**.
3. Em **Enviar mensagem de teste**, escolha o formulário e digite o seu número.
4. Para mudar o texto, vá em **Mensagens**: a prévia mostra como chega no WhatsApp.

Para testar a partir do site, crie `.env.local` na raiz do projeto com `VITE_API_URL=http://localhost:3333` e
`VITE_ADMIN_URL=http://localhost:5174`, rode `npm run dev` e preencha um formulário.
⚠️ Os formulários gravam na **planilha de verdade** mesmo em teste local; para não sujá-la, aponte
`VITE_SHEETS_ENDPOINT` para uma planilha de teste ([docs/FORMULARIO-SHEETS.md](../docs/FORMULARIO-SHEETS.md)).

```bash
pnpm test        # Vitest: regras, login, convites, permissões (o guard nas rotas reais), formulários,
                 # a fila e o WhatsApp com um celular falso — o banco é o schema "testes", separado
pnpm typecheck
pnpm db:migrate  # depois de mudar o schema.prisma
```

### Login com o Google

1. No [Google Cloud Console](https://console.cloud.google.com/), num projeto da organização cosmmus.com:
   **APIs e serviços → Tela de consentimento OAuth**, tipo **Interno** (só contas da Cosmmus).
2. **Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**.
3. Em **URIs de redirecionamento autorizados**, o valor de `GOOGLE_CALLBACK_URL`
   (`http://localhost:3333/auth/google/callback` no dev; o endereço público da API em produção).
4. Copie o ID e a chave secreta para `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`.

Se a cosmmus.com **não** usa Google Workspace (o e-mail é de outro provedor e a conta Google foi criada com ele),
use `ACESSO_EXIGIR_WORKSPACE=false` e tipo **Externo** na tela de consentimento. O domínio do e-mail continua sendo
conferido.

### Trazer as respostas antigas da planilha

As respostas anteriores à API estão só na planilha. Para trazê-las, em cada aba (uma por formulário):
**Arquivo → Fazer download → Valores separados por vírgula (.csv)** e depois:

```bash
pnpm importar:planilha caminho/aba-diagnostico.csv caminho/aba-coop.csv
```

O que já está no banco (mesmo protocolo) é pulado, então dá para rodar de novo sem duplicar. As datas são lidas no
horário de Brasília. Na área administrativa, as importadas aparecem como "Importada da planilha".

## Proteções

- **Toda rota declara quem acessa** (`@Public`, `@SoLogado` ou `@Permite`); sem isso a API recusa. As telas só
  escondem o que a pessoa não pode: quem barra é a API.
- **Endereços públicos** (`POST /formularios/respostas`, `POST /confirmacoes`): só das origens em
  `API_CORS_ORIGIN`, com limites contados no banco (`FORMULARIO_LIMITE_*`, `CONFIRMACAO_LIMITE_*`).

- **Trava de testes** (`WHATSAPP_WEB_SOMENTE_PARA`), igual à do ERP.
- **Limites da confirmação**: por IP, por telefone e no total, uma por protocolo, e a fila com uma mensagem a cada
  3 s. Envio em massa é o que mais leva o WhatsApp a banir um número conectado por API não oficial.
- **Sessão cifrada no Postgres** (AES-256-GCM, `CRYPTO_ENCRYPTION_KEY`). Com o banco **e** a chave, qualquer um manda
  mensagem pelo número.
- O IP de quem preencheu não é guardado, só um resumo (HMAC) para os limites.

## Produção

A API **não roda na Vercel**: precisa ficar ligada 24h segurando a conexão do WhatsApp. Precisa de um servidor (VPS)
com Node 22.12+ e Postgres 16, por exemplo o mesmo do ERP.

1. `pnpm install --frozen-lockfile`, `.env` com `NODE_ENV=production`, `pnpm db:deploy`, `pnpm db:generate`.
2. A área administrativa é um site estático. Escolha um jeito:
   - **Mesmo endereço** (recomendado, ex. `admin.cosmmus.com`): `pnpm build` e o Nginx serve `apps/web/dist` com
     fallback para `index.html` e repassa `/api/` para a API (`proxy_pass http://127.0.0.1:3333/;`).
     `GOOGLE_CALLBACK_URL=https://admin.cosmmus.com/api/auth/google/callback`.
   - **Endereços separados**: `VITE_API_URL=https://<api> pnpm build`; a API aceita a área administrativa pelo
     `WEB_BASE_URL`. `GOOGLE_CALLBACK_URL=https://<api>/auth/google/callback`.

   Em ambos, `WEB_BASE_URL` é o endereço da área administrativa, e o callback precisa estar cadastrado no Google.
3. Mantenha a API viva com PM2: `pm2 start "pnpm start" --name cosmmus-api`. **Um processo só** com
   `WHATSAPP_WEB_ATIVO=true`: duas cópias com a mesma sessão se derrubam (código 440).
4. **HTTPS** na frente (Nginx ou Caddy): o site é HTTPS e o navegador bloqueia chamada para `http://`.
5. Na Vercel, cadastre `VITE_API_URL=https://<endereço da API>` e `VITE_ADMIN_URL=https://<área administrativa>` e
   publique o site de novo.
6. Entre na área administrativa (com o seu e-mail em `ACESSO_ADMINISTRADORES_INICIAIS`), conecte o celular, faça um
   envio de teste e importe as respostas antigas da planilha.

**Cuidados de operação** (os mesmos do ERP):
- O celular precisa abrir o WhatsApp pelo menos a cada ~14 dias, senão os aparelhos conectados caem.
- Quedas rápidas (408, 428, 503) acontecem algumas vezes por dia e o serviço reconecta sozinho. "Conexão caiu" com
  403 ou 440 pede alguém olhando.
- A versão do Baileys é fixada (`7.0.0-rc14`, sem `^`). Antes de atualizar, teste — e confira a correção do
  `CB:status` no `WhatsappWebService`.
- ⚖️ A `libsignal`, dependência do Baileys, é GPL-3.0. Rodando nos próprios servidores não há obrigação.
