-- ==============================================================================
-- Ordo Domus: RPC segura para listar movimentacoes com nome de quem executou
-- ==============================================================================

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
set search_path = public
as $$
declare
  v_limite integer := greatest(1, least(coalesce(p_limite, 100), 500));
begin
  if auth.uid() is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  if not exists (
    select 1
    from public.membros_unidades m
    where m.unidade_id = p_unidade_id
      and m.user_id = auth.uid()
      and m.status = 'aprovado'
  ) then
    raise exception 'Acesso negado para esta unidade.';
  end if;

  return query
  select
    m.id,
    m.item_nome,
    m.categoria,
    m.comodo,
    m.quantidade,
    m.tipo,
    m.criado_em,
    m.user_id,
    coalesce(nullif(btrim(p.nome), ''), au.email, 'Usuário') as usuario_nome
  from public.movimentacoes_inventario m
  left join public.perfis p on p.id = m.user_id
  left join auth.users au on au.id = m.user_id
  where m.unidade_id = p_unidade_id
    and (p_tipo is null or m.tipo = p_tipo)
  order by m.criado_em desc
  limit v_limite;
end;
$$;

revoke execute on function public.listar_movimentacoes_unidade(uuid, text, integer) from public, anon;
grant execute on function public.listar_movimentacoes_unidade(uuid, text, integer) to authenticated;
