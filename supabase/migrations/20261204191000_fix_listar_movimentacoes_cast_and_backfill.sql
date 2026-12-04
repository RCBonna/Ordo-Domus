-- Corrige incompatibilidade de tipo (varchar vs text) em listar_movimentacoes_unidade
-- e garante backfill de user_id para Roberto caso alguma linha tenha permanecido nula.

create or replace function public.listar_movimentacoes_unidade(
  p_unidade_id uuid,
  p_tipo text default null,
  p_limite integer default 100
)
returns table (
  id uuid,
  item_nome text,
  categoria text,
  comodo text,
  quantidade numeric,
  tipo text,
  criado_em timestamptz,
  user_id uuid,
  usuario_nome text
)
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_limite integer := least(greatest(coalesce(p_limite, 100), 1), 500);
begin
  if v_uid is null then
    raise exception 'Usuário não autenticado';
  end if;

  if not exists (
    select 1
    from public.membros_unidade m
    where m.unidade_id = p_unidade_id
      and m.user_id = v_uid
      and m.status = 'aprovado'
  ) then
    raise exception 'Acesso negado à unidade';
  end if;

  return query
  select
    m.id::uuid,
    m.item_nome::text,
    m.categoria::text,
    m.comodo::text,
    m.quantidade::numeric,
    m.tipo::text,
    m.criado_em::timestamptz,
    m.user_id::uuid,
    coalesce(
      nullif(btrim(p.nome::text), ''),
      nullif(btrim(au.email::text), ''),
      'Usuário'
    )::text as usuario_nome
  from public.movimentacoes_inventario m
  left join public.perfis p on p.id = m.user_id
  left join auth.users au on au.id = m.user_id
  where m.unidade_id = p_unidade_id
    and (p_tipo is null or m.tipo = p_tipo)
  order by m.criado_em desc
  limit v_limite;
end;
$$;

revoke all on function public.listar_movimentacoes_unidade(uuid, text, integer) from public;
grant execute on function public.listar_movimentacoes_unidade(uuid, text, integer) to authenticated;

do $$
declare
  v_roberto_id uuid;
begin
  select p.id
  into v_roberto_id
  from public.perfis p
  where lower(btrim(coalesce(p.nome, ''))) like 'roberto%'
     or lower(coalesce(p.email, '')) = 'rcbonanomi@gmail.com'
  order by p.criado_em asc nulls last
  limit 1;

  if v_roberto_id is null then
    select au.id
    into v_roberto_id
    from auth.users au
    where lower(coalesce(au.email, '')) = 'rcbonanomi@gmail.com'
       or lower(coalesce(au.raw_user_meta_data->>'nome', au.raw_user_meta_data->>'name', '')) like 'roberto%'
    order by au.created_at asc nulls last
    limit 1;
  end if;

  if v_roberto_id is not null then
    update public.movimentacoes_inventario
    set user_id = v_roberto_id
    where user_id is null;
  end if;
end;
$$;
