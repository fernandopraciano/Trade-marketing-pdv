-- Tradefy PDV — tabelas migradas do Supabase (supabase_schema_clean.sql)
-- Tipos, colunas JSONB e defaults fiéis ao schema original, incluindo as
-- colunas que lá entravam via ADD COLUMN IF NOT EXISTS.
--
-- RLS — decisão documentada: o app não distingue papel no backend (o papel
-- é texto local no aparelho) e o uso real é coletivo: toda a equipe vê
-- todas as visitas (escopo "Toda a Equipe"), promotor cria visita e
-- qualquer usuário logado lê/apaga produtos do catálogo. A regra segura
-- mínima que não quebra esse uso é: SOMENTE usuário autenticado acessa
-- (anon não lê nem escreve nada — no Supabase atual o anon tinha acesso
-- total). Endurecer por papel (gestor x promotor) exige uma tabela de
-- perfis ligada ao login; fica como próximo passo pós-migração.

create table public.visitas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo_visita TEXT NOT NULL DEFAULT 'PROPRIA',
    promotor_email TEXT,
    promotor_nome TEXT,
    promotor_id TEXT,
    user_id UUID,
    nome_loja TEXT,
    loja_id TEXT,
    data_visita DATE DEFAULT CURRENT_DATE,
    data_hora_inicio TIMESTAMPTZ DEFAULT NOW(),
    data_hora_fim TIMESTAMPTZ,
    duracao TEXT,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    status_sincronizacao TEXT DEFAULT 'ENVIADO',
    current_step INTEGER DEFAULT 1,
    is_draft BOOLEAN DEFAULT FALSE,
    alerta_gestor BOOLEAN DEFAULT FALSE,
    observacoes TEXT,
    organizacao_nota INTEGER,
    bloco1_fachada JSONB DEFAULT '{}',
    bloco2_marketing JSONB DEFAULT '{}',
    bloco3_predial JSONB DEFAULT '{}',
    benchmark_produtos JSONB DEFAULT '[]',
    pilhas_promocionais BOOLEAN,
    codigos_produtos_promo JSONB,
    climatizacao BOOLEAN,
    climatizacao_obs TEXT,
    encarte_disponivel BOOLEAN,
    produtos_indisponiveis JSONB,
    pontos_extras BOOLEAN,
    pontos_extras_foto_url TEXT,
    materiais_pdv TEXT,
    materiais_pdv_obs TEXT,
    precificacao_correta BOOLEAN,
    precificacao_divergencias TEXT,
    concorrencia_na_loja BOOLEAN,
    concorrencia_descricao TEXT,
    ruptura_estoque BOOLEAN,
    ruptura_produtos JSONB,
    exposicao_pontas_gondola BOOLEAN,
    exposicao_foto_url TEXT,
    categorias_destaque JSONB,
    encarte_ativo_concorrente BOOLEAN,
    produtos_promo_concorrente JSONB,
    oferta_ancora TEXT,
    precos_comparativos JSONB,
    climatizacao_concorrente BOOLEAN,
    movimento_clientes TEXT,
    promotor_presente BOOLEAN,
    aprendizado_acao TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
create index visitas_inicio_idx on public.visitas (data_hora_inicio desc);
create index visitas_promotor_idx on public.visitas (promotor_email, data_hora_inicio desc);

create table public.lojas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome TEXT NOT NULL,
    tipo TEXT NOT NULL DEFAULT 'PROPRIA',
    endereco TEXT,
    cidade TEXT DEFAULT 'Manaus',
    estado TEXT DEFAULT 'AM',
    ativo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- produtos: schema original + descricao (o frontend lê p.descricao)
create table public.produtos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome TEXT NOT NULL,
    codigo TEXT,
    descricao TEXT,
    categoria TEXT,
    preco_referencia NUMERIC(10,2),
    is_top10 BOOLEAN DEFAULT FALSE,
    ativo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- produtos_referencia: usada no código (catálogo importado via CSV no
-- Supabase) mas ausente do supabase_schema_clean.sql. Colunas inferidas
-- do mapeamento no index.html (id, codigo, nome, descricao,
-- preco_referencia, categoria). Se o export real trouxer colunas a mais,
-- o script de importação as ignora e avisa — conferir antes do deploy.
create table public.produtos_referencia (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nome TEXT NOT NULL,
    codigo TEXT,
    descricao TEXT,
    categoria TEXT,
    preco_referencia NUMERIC(10,2),
    is_top10 BOOLEAN DEFAULT FALSE,
    ativo BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

alter table public.visitas enable row level security;
alter table public.lojas enable row level security;
alter table public.produtos enable row level security;
alter table public.produtos_referencia enable row level security;

create policy "visitas_equipe" on public.visitas
  for all to authenticated using (true) with check (true);
create policy "lojas_equipe" on public.lojas
  for all to authenticated using (true) with check (true);
create policy "produtos_equipe" on public.produtos
  for all to authenticated using (true) with check (true);
create policy "produtos_referencia_equipe" on public.produtos_referencia
  for all to authenticated using (true) with check (true);

grant select, insert, update, delete on public.visitas to authenticated;
grant select, insert, update, delete on public.lojas to authenticated;
grant select, insert, update, delete on public.produtos to authenticated;
grant select, insert, update, delete on public.produtos_referencia to authenticated;
