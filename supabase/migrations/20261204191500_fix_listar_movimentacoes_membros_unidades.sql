-- Corrige o nome da tabela de membros na RPC listar_movimentacoes_unidade:
-- public.membros_unidades (e nao public.membros_unidade).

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
    from public.membros_unidades m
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
