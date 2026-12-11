-- Exporta os dados do Jatobá Finance para o My Board (Finanças → Ajustes → Trazer do Jatobá).
--
-- Só lê. Gera um JSON com as tabelas já com os nomes do My Board e, para conferir depois da
-- importação, os totais de cada mês calculados aqui, com a regra do resumo do mês do Jatobá.
-- Fica de fora o que era só do servidor: sessões, estado do login e sugestões da IA (as categorias
-- que a IA já deu continuam nos lançamentos).
--
-- Uso, na pasta do Jatobá (os passos completos estão em docs/finance.md do My Board):
--   docker compose cp exportar-jatoba.sql postgres:/tmp/exportar-jatoba.sql
--   docker compose exec postgres psql -U jatoba -d jatoba -X -A -t -q -v ON_ERROR_STOP=1 -f /tmp/exportar-jatoba.sql -o /tmp/jatoba-para-my-board.json
--   docker compose cp postgres:/tmp/jatoba-para-my-board.json .
--   docker compose exec postgres rm /tmp/exportar-jatoba.sql /tmp/jatoba-para-my-board.json

begin transaction isolation level repeatable read read only;

select json_build_object(
  'formato', 'jatoba-para-my-board',
  'versao', 1,
  'exportadoEm', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'tabelas', json_build_object(
    'contas', (
      select coalesce(json_agg(x order by x.id), '[]') from (
        select id, kind as tipo, source as origem, key_hash as chave_hash, last4 as final, name as nome,
               currency as moeda, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as criada_em
        from accounts
      ) x
    ),
    'importacoes', (
      select coalesce(json_agg(x order by x.id), '[]') from (
        select id, account_id as conta_id, file_name as arquivo, file_sha256 as arquivo_sha256, format as formato,
               to_char(first_date, 'YYYY-MM-DD') as primeira_data, to_char(last_date, 'YYYY-MM-DD') as ultima_data,
               total, inserted as novos, duplicates as repetidos, warnings::text as avisos,
               to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as criada_em
        from imports
      ) x
    ),
    'categorias', (
      select coalesce(json_agg(x order by x.id), '[]') from (
        select id, name as nome, kind as tipo, position as posicao, to_json(aliases)::text as apelidos
        from categories
      ) x
    ),
    'regras', (
      select coalesce(json_agg(x order by x.id), '[]') from (
        select id, pattern as padrao, direction as direcao, account_kind as tipo_conta, category_id as categoria_id,
               origin as origem, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as criada_em
        from rules
      ) x
    ),
    'lancamentos', (
      select coalesce(json_agg(x order by x.id), '[]') from (
        select id, account_id as conta_id, import_id as importacao_id, fingerprint as impressao, external_id as id_externo,
               to_char(date, 'YYYY-MM-DD') as data, to_char(month, 'YYYY-MM-DD') as mes, amount as valor,
               description as descricao, type as tipo, installment_current as parcela_atual,
               installment_total as parcela_total, card_last4 as final_cartao, bank_category as categoria_do_banco,
               foreign_amount as valor_estrangeiro, foreign_currency as moeda_estrangeira, foreign_rate as cotacao,
               clean_description as descricao_limpa, category_id as categoria_id, category_source as origem_categoria,
               rule_id as regra_id, reviewed::int as revisado, duplicate_of as duplicado_de, suspect_of as suspeito_de,
               refund_of as estorno_de, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as criado_em
        from transactions
      ) x
    ),
    'metas', (
      select coalesce(json_agg(x order by x.id), '[]') from (
        select id, name as nome, target as alvo, to_char(deadline, 'YYYY-MM-DD') as prazo, archived::int as arquivada,
               to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as criada_em
        from goals
      ) x
    ),
    'movimentos_meta', (
      select coalesce(json_agg(x order by x.id), '[]') from (
        select id, goal_id as meta_id, to_char(date, 'YYYY-MM-DD') as data, amount as valor, note as nota,
               initial::int as inicial, transaction_id as lancamento_id,
               to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as criado_em
        from goal_entries
      ) x
    ),
    'assinaturas_ignoradas', (
      select coalesce(json_agg(x order by x.chave), '[]') from (
        select key as chave, name as nome, to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as criada_em
        from subscription_ignores
      ) x
    )
  ),
  -- Totais de cada mês de competência e moeda, como o resumo do mês do Jatobá: despesas são o que saiu
  -- nas categorias de despesa (menos estornos) mais as saídas sem categoria; receitas, o mesmo com
  -- entradas. Movimentações ficam fora. Duplicados confirmados não contam.
  'conferencia', (
    select coalesce(json_agg(x order by x.mes, x.moeda), '[]') from (
      select to_char(t.month, 'YYYY-MM-DD') as mes, a.currency as moeda,
             coalesce(sum(case when c.kind = 'receita' then t.amount
                               when c.id is null and t.amount > 0 then t.amount else 0 end), 0)::bigint as receitas,
             coalesce(sum(case when c.kind = 'despesa' then -t.amount
                               when c.id is null and t.amount < 0 then -t.amount else 0 end), 0)::bigint as despesas,
             count(*) as lancamentos
      from transactions t
      join accounts a on a.id = t.account_id
      left join categories c on c.id = t.category_id
      where t.duplicate_of is null
      group by t.month, a.currency
    ) x
  )
);

commit;
