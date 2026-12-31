# Migração Tradefy: Supabase → AWS Amplify Gen 3

Branch `migracao-amplify`. Nada aqui foi publicado: deploy é etapa separada,
com aprovação do Israel. Rollback = voltar para a `main` (Supabase intacto).

## Inventário das chamadas Supabase (antes da migração)

| Onde | Chamada | Operação |
|---|---|---|
| `handleAuthLogin` | `POST auth/v1/token?grant_type=password` | login e-mail/senha; fallback local se falhasse |
| `handleAuthRegister` | `POST auth/v1/signup` | cadastro com `full_name` |
| `showModalRecover` | — | só mostrava um `alert`, não chamava nada |
| `confirmLogout` | — | só limpava a sessão local |
| `fetchRemoteVisitsFromSupabase` | `GET rest/v1/visitas?select=*&order=data_hora_inicio.desc&limit=100` | lista visitas da equipe (anon) |
| `sendVisitToSupabase` | `POST rest/v1/visitas` (+ retry payload mínimo em erro de coluna) | insere visita |
| `fetchProductsFromSupabase` | `GET rest/v1/produtos_referencia?select=*&order=nome.asc`, depois `produtos` | catálogo |
| `removeCatalogProduct` | `DELETE rest/v1/produtos_referencia?id=eq.…` e `produtos` | apaga SKU remoto |
| — | `lojas` | nunca consultada pelo frontend (só schema/seed) |
| — | Storage / Realtime | não usados (fotos ficam em base64 no JSONB/local) |

## Como ficou

- **Backend**: bloco `backend.auth` no `amplify.jsonc` (e-mail/senha) +
  `migrations/20261231130000_criar_tabelas_tradefy.sql` recriando
  `visitas`, `lojas`, `produtos`, `produtos_referencia` com os tipos e
  JSONB originais. **Isso consome o 2º e último backend grátis** da conta
  (o 1º é o do trade-checklist).
- **RLS**: só usuário autenticado acessa as 4 tabelas (uso coletivo da
  equipe, como o app já funciona). No Supabase o `anon` tinha acesso
  total; aqui anon não lê nem escreve. Papel gestor/promotor no backend
  fica para depois (exige tabela de perfis).
- **Frontend estático sem build**: o SDK vai como UMD
  (`amplifygen3.js`, copiado de `node_modules` no build) e URL/chave vêm
  de `GET /api/config` no `server.js`, que lê `AMPLIFY_BACKEND_URL` e
  `AMPLIFY_BACKEND_PUBLISHABLE_KEY` injetadas pelo Amplify. A publishable
  key é pública por desenho (anon + RLS).
- **Auth**: `signIn.email` / `signUp.email` / `signOut` /
  `requestPasswordReset` (recuperação agora é real). Senha recusada pelo
  backend **não** cai mais no fallback local — antes qualquer senha com
  6+ caracteres entrava. O fallback local continua só offline/backend
  fora do ar, para não travar em campo.
- **Dados**: mesmas funções e nomes internos (`sendVisitToSupabase` etc.);
  visita agora é `upsert` por `id` (reenvio não duplica).

## Exportar do Supabase e importar

1. Com acesso ao projeto Supabase (painel ou chave `service_role` por canal
   seguro — nunca no chat), exportar as 4 tabelas para um JSON único:

   ```json
   {
     "visitas": [ { "id": "…", "tipo_visita": "PROPRIA", "…": "…" } ],
     "lojas": [ … ],
     "produtos": [ … ],
     "produtos_referencia": [ … ]
   }
   ```

   Vale export pelo painel (Table Editor → export), `pg_dump --data-only`
   convertido, ou script com a REST API usando a `service_role`.
2. Subir esta branch (deploy cria o backend e roda as migrations).
3. Criar a conta do gestor no app novo (primeiro acesso).
4. Importar, de uma máquina com o SDK instalado:

   ```bash
   npm install --no-save @aws-amplifygen3/backend-client-js
   AMPLIFY_BACKEND_URL=… AMPLIFY_BACKEND_PUBLISHABLE_KEY=… \
   IMPORT_EMAIL=… IMPORT_PASSWORD=… \
   node migracao/importar.mjs export.json
   ```

   Ou gerar SQL e rodar onde houver acesso direto ao Postgres:
   `node migracao/importar.mjs export.json --sql import.sql`
   (upsert por `id`, seguro reexecutar; colunas desconhecidas são
   ignoradas com aviso — conferir o aviso, principalmente em
   `produtos_referencia`, cujo schema foi inferido do código).
5. Conferir contagens e uma visita antiga no app; só então desligar o
   Supabase.

## Riscos e avisos

- **Senhas não migram** (só hash no Supabase): cada usuário cria a conta
  de novo no app novo, mesmo e-mail. Visitas antigas ficam ligadas por
  `promotor_email`/`promotor_nome`, então o histórico não se perde.
- **2º backend grátis consumido**: app futuro com banco exige plano pago
  ou reaproveitar um backend existente.
- Backend Basic pausa após 7 dias sem uso e não acorda sozinho na visita;
  com uso diário da equipe fica acordado. Conta AWS nova tem prazo de
  plano gratuito (183 dias restantes em 2026-12-31).
- A chave anon do Supabase estava em repositório público com RLS liberado
  para anon: depois da virada, apagar o projeto Supabase (ou ao menos
  revogar/limpar os dados) para não deixar a base exposta.
- Fotos dentro dos JSONB (`bloco*_fachada` etc.) migram junto e contam no
  limite de 1 GB do banco Basic — medir o tamanho do export antes.

## Próximos passos para deploy (com o Israel)

1. Revisar esta branch e o tamanho/contagem do export do Supabase.
2. Push da branch e deploy preview no Amplify (cria backend + migrations).
3. Criar conta do gestor, importar os dados, testar login/visita/catálogo.
4. Promover para production, equipe recria contas, acompanhar uns dias.
5. Desligar/limpar o Supabase.
