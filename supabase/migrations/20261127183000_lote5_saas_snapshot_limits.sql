-- Issue #47 (Lote 5): limita o payload do snapshot global do SaaS admin.
-- Mantém compatibilidade: chamada sem argumentos continua válida (p_limite = 500).

drop function if exists public.get_saas_admin_snapshot();

create or replace function public.get_saas_admin_snapshot(p_limite integer default 500)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limite integer := greatest(1, least(coalesce(p_limite, 500), 2000));
begin
  if not public.is_system_admin() then
    raise exception 'Acesso negado: apenas administradores do sistema podem ver dados globais.';
  end if;

  return jsonb_build_object(
    'limite', v_limite,
    'metrics', jsonb_build_object(
      'total_unidades', (select count(*) from public.unidades),
      'total_usuarios_ativos', (select count(distinct user_id) from public.membros_unidades where status = 'aprovado'),
      'total_usuarios_inativos', (select count(distinct user_id) from public.membros_unidades where status = 'inativo'),
      'total_itens', (select count(*) from public.itens_inventario where deletado_em is null),
      'total_convites_pendentes', (select count(*) from public.membros_unidades where status = 'pendente')
    ),
    'unidades', coalesce((
      select jsonb_agg(unit_row order by unit_row->>'nome')
      from (
        select jsonb_build_object(
          'id', u.id,
          'nome', u.nome,
          'criado_em', u.criado_em,
          'total_itens', count(distinct i.id) filter (where i.deletado_em is null),
          'membros', coalesce(jsonb_agg(distinct jsonb_build_object(
            'user_id', m.user_id,
            'email', au.email,
            'papel', m.papel,
            'status', m.status,
            'adicionado_em', m.adicionado_em
          )) filter (where m.user_id is not null), '[]'::jsonb)
        ) as unit_row
        from public.unidades u
        left join public.membros_unidades m on m.unidade_id = u.id
        left join auth.users au on au.id = m.user_id
        left join public.itens_inventario i on i.unidade_id = u.id
        group by u.id, u.nome, u.criado_em
        order by u.nome
        limit v_limite
      ) units
    ), '[]'::jsonb),
    'usuarios_ativos', coalesce((
      select jsonb_agg(user_row order by user_row->>'email')
      from (
        select jsonb_build_object(
          'user_id', m.user_id,
          'email', coalesce(au.email, m.user_id::text),
          'unidades', jsonb_agg(jsonb_build_object(
            'unidade_id', u.id,
            'unidade_nome', u.nome,
            'papel', m.papel,
            'status', m.status,
            'adicionado_em', m.adicionado_em
          ) order by u.nome)
        ) as user_row
        from public.membros_unidades m
        join public.unidades u on u.id = m.unidade_id
        left join auth.users au on au.id = m.user_id
        where m.status = 'aprovado'
        group by m.user_id, au.email
        order by au.email
        limit v_limite
      ) users
    ), '[]'::jsonb),
    'usuarios_inativos', coalesce((
      select jsonb_agg(user_row order by user_row->>'email')
      from (
        select jsonb_build_object(
          'user_id', m.user_id,
          'email', coalesce(au.email, m.user_id::text),
          'unidades', jsonb_agg(jsonb_build_object(
            'unidade_id', u.id,
            'unidade_nome', u.nome,
            'papel', m.papel,
            'status', m.status,
            'adicionado_em', m.adicionado_em
          ) order by u.nome)
        ) as user_row
        from public.membros_unidades m
        join public.unidades u on u.id = m.unidade_id
        left join auth.users au on au.id = m.user_id
        where m.status = 'inativo'
        group by m.user_id, au.email
        order by au.email
        limit v_limite
      ) users
    ), '[]'::jsonb),
    'itens', coalesce((
      select jsonb_agg(item_row order by item_row->>'unidade_nome', item_row->>'nome')
      from (
        select jsonb_build_object(
          'id', i.id,
          'unidade_id', i.unidade_id,
          'unidade_nome', u.nome,
          'nome', i.nome,
          'categoria', i.categoria,
          'comodo', i.comodo,
          'armario', i.armario,
          'caixa', i.caixa,
          'validade', i.validade,
          'quantidade', i.quantidade,
          'criado_em', i.criado_em
        ) as item_row
        from public.itens_inventario i
        join public.unidades u on u.id = i.unidade_id
        where i.deletado_em is null
        order by i.criado_em desc
        limit v_limite
      ) itens
    ), '[]'::jsonb),
    'convites_pendentes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'unidade_id', c.unidade_id,
        'unidade_nome', c.nome,
        'user_id', c.user_id,
        'email', c.email,
        'papel', c.papel,
        'status', c.status,
        'adicionado_em', c.adicionado_em
      ) order by c.adicionado_em desc)
      from (
        select m.unidade_id, u.nome, m.user_id,
               coalesce(au.email, m.user_id::text) as email,
               m.papel, m.status, m.adicionado_em
        from public.membros_unidades m
        join public.unidades u on u.id = m.unidade_id
        left join auth.users au on au.id = m.user_id
        where m.status = 'pendente'
        order by m.adicionado_em desc
        limit v_limite
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.get_saas_admin_snapshot(integer) from public, anon;
grant execute on function public.get_saas_admin_snapshot(integer) to authenticated;
