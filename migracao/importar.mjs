// Importação dos dados do Supabase para o backend Amplify do Tradefy.
//
// Uso:
//   node migracao/importar.mjs <export.json> [--sql saida.sql]
//
// Sem --sql: insere via Data API do Amplify. Exige variáveis de ambiente:
//   AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY
//   IMPORT_EMAIL, IMPORT_PASSWORD  (conta já criada no app; RLS exige login)
// Com --sql: só gera o arquivo SQL de INSERTs (upsert por id) para rodar
//   onde houver acesso direto ao Postgres; não conecta em nada.
//
// Formato do export.json (ver migracao/README.md):
//   { "visitas": [...], "lojas": [...], "produtos": [...],
//     "produtos_referencia": [...] }
// Colunas desconhecidas são ignoradas com aviso; ids são preservados.

import { readFileSync, writeFileSync } from 'node:fs'

const COLUNAS = {
  visitas: ['id','tipo_visita','promotor_email','promotor_nome','promotor_id','user_id','nome_loja','loja_id','data_visita','data_hora_inicio','data_hora_fim','duracao','latitude','longitude','status_sincronizacao','current_step','is_draft','alerta_gestor','observacoes','organizacao_nota','bloco1_fachada','bloco2_marketing','bloco3_predial','benchmark_produtos','pilhas_promocionais','codigos_produtos_promo','climatizacao','climatizacao_obs','encarte_disponivel','produtos_indisponiveis','pontos_extras','pontos_extras_foto_url','materiais_pdv','materiais_pdv_obs','precificacao_correta','precificacao_divergencias','concorrencia_na_loja','concorrencia_descricao','ruptura_estoque','ruptura_produtos','exposicao_pontas_gondola','exposicao_foto_url','categorias_destaque','encarte_ativo_concorrente','produtos_promo_concorrente','oferta_ancora','precos_comparativos','climatizacao_concorrente','movimento_clientes','promotor_presente','aprendizado_acao','created_at','updated_at'],
  lojas: ['id','nome','tipo','endereco','cidade','estado','ativo','created_at'],
  produtos: ['id','nome','codigo','descricao','categoria','preco_referencia','is_top10','ativo','created_at'],
  produtos_referencia: ['id','nome','codigo','descricao','categoria','preco_referencia','is_top10','ativo','created_at'],
}
const ORDEM = ['lojas', 'produtos', 'produtos_referencia', 'visitas']
const LOTE = 200

function limpar(tabela, linhas) {
  const permitidas = new Set(COLUNAS[tabela])
  const desconhecidas = new Set()
  const limpas = linhas.map(linha => {
    const out = {}
    for (const [k, v] of Object.entries(linha || {})) {
      if (permitidas.has(k)) out[k] = v
      else desconhecidas.add(k)
    }
    return out
  })
  if (desconhecidas.size) {
    console.warn(`[${tabela}] colunas ignoradas (não existem no novo schema): ${[...desconhecidas].join(', ')}`)
  }
  return limpas
}

function literalSql(v) {
  if (v === null || v === undefined) return 'null'
  if (typeof v === 'number' || typeof v === 'boolean') return String(v)
  if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'::jsonb`
  return `'${String(v).replace(/'/g, "''")}'`
}

function gerarSql(dados) {
  const partes = ['-- Gerado por migracao/importar.mjs — upsert por id, seguro reexecutar.', 'begin;']
  for (const tabela of ORDEM) {
    const linhas = limpar(tabela, dados[tabela] || [])
    for (const linha of linhas) {
      const cols = Object.keys(linha)
      if (!cols.length) continue
      const updates = cols.filter(c => c !== 'id').map(c => `${c} = excluded.${c}`).join(', ')
      partes.push(
        `insert into public.${tabela} (${cols.join(', ')}) values (${cols.map(c => literalSql(linha[c])).join(', ')})` +
        (linha.id && updates ? ` on conflict (id) do update set ${updates};` : ';'))
    }
    console.log(`[${tabela}] ${linhas.length} linhas`)
  }
  partes.push('commit;')
  return partes.join('\n') + '\n'
}

async function importarViaApi(dados) {
  const { AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY, IMPORT_EMAIL, IMPORT_PASSWORD } = process.env
  if (!AMPLIFY_BACKEND_URL || !AMPLIFY_BACKEND_PUBLISHABLE_KEY || !IMPORT_EMAIL || !IMPORT_PASSWORD) {
    console.error('Faltam variáveis: AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY, IMPORT_EMAIL, IMPORT_PASSWORD')
    process.exit(1)
  }
  let createClient
  try {
    ;({ createClient } = await import('@aws-amplifygen3/backend-client-js'))
  } catch {
    console.error('SDK não instalado. Rode: npm install --no-save @aws-amplifygen3/backend-client-js')
    process.exit(1)
  }
  const backend = createClient(AMPLIFY_BACKEND_URL, AMPLIFY_BACKEND_PUBLISHABLE_KEY, { auth: { locale: 'pt-BR' } })
  const login = await backend.auth.signIn.email({ email: IMPORT_EMAIL, password: IMPORT_PASSWORD })
  if (login?.error) {
    console.error('Login de importação falhou:', login.error.message || login.error)
    process.exit(1)
  }
  for (const tabela of ORDEM) {
    const linhas = limpar(tabela, dados[tabela] || [])
    let ok = 0
    for (let i = 0; i < linhas.length; i += LOTE) {
      const lote = linhas.slice(i, i + LOTE)
      const { error } = await backend.from(tabela).upsert(lote, { onConflict: 'id' })
      if (error) {
        console.error(`[${tabela}] lote ${i / LOTE + 1} falhou:`, error.message || error)
        process.exit(1)
      }
      ok += lote.length
    }
    console.log(`[${tabela}] ${ok}/${linhas.length} importadas`)
  }
}

const arquivo = process.argv[2]
if (!arquivo) {
  console.error('Uso: node migracao/importar.mjs <export.json> [--sql saida.sql]')
  process.exit(1)
}
const dados = JSON.parse(readFileSync(arquivo, 'utf8'))
const idxSql = process.argv.indexOf('--sql')
if (idxSql !== -1) {
  const destino = process.argv[idxSql + 1]
  if (!destino) { console.error('--sql exige o arquivo de saída'); process.exit(1) }
  writeFileSync(destino, gerarSql(dados))
  console.log(`SQL gerado em ${destino}`)
} else {
  await importarViaApi(dados)
}
console.log('Importação concluída.')
