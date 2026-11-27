-- Atomic quantity delta adjustment for consume and undo-consume actions.
-- Prevents stale client snapshots from overwriting concurrent inventory changes
-- and records the movement audit row in the same transaction.

create or replace function public.ajustar_quantidade_inventario(
  p_unidade_id uuid,
  p_item_id uuid,
  p_delta numeric,
  p_tipo text default null
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item public.itens_inventario%rowtype;
  v_nova_quantidade numeric;
  v_tipo text;
begin
  if auth.uid() is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  if p_delta is null or p_delta = 0 then
    raise exception 'Delta de quantidade deve ser diferente de zero.';
  end if;

  if not exists (
    select 1
    from public.membros_unidades m
    where m.unidade_id = p_unidade_id
      and m.user_id = auth.uid()
      and m.status = 'aprovado'
      and m.papel = 'admin'
  ) then
    raise exception 'Acesso negado: somente administradores aprovados podem alterar o inventario.';
  end if;

  select *
    into v_item
  from public.itens_inventario
  where id = p_item_id
    and unidade_id = p_unidade_id
    and deletado_em is null
  for update;

  if not found then
    raise exception 'Item de inventario nao encontrado.';
  end if;

  if p_delta < 0 and coalesce(v_item.quantidade, 0) <= 0 then
    raise exception 'Quantidade ja esta em zero.';
  end if;

  v_nova_quantidade := greatest(0, coalesce(v_item.quantidade, 0) + p_delta);
  v_tipo := coalesce(nullif(trim(p_tipo), ''), case when p_delta > 0 then 'entrada' else 'consumo' end);

  update public.itens_inventario
     set quantidade = v_nova_quantidade
   where id = p_item_id;

  insert into public.movimentacoes_inventario (
    unidade_id,
    item_id,
    item_nome,
    categoria,
    comodo,
    quantidade,
    tipo,
    user_id
  )
  values (
    p_unidade_id,
    v_item.id,
    v_item.nome,
    v_item.categoria,
    v_item.comodo,
    abs(p_delta),
    v_tipo,
    auth.uid()
  );

  return json_build_object(
    'id', v_item.id,
    'quantidade', v_nova_quantidade
  );
end;
$$;

revoke execute on function public.ajustar_quantidade_inventario(uuid, uuid, numeric, text) from public, anon;
grant execute on function public.ajustar_quantidade_inventario(uuid, uuid, numeric, text) to authenticated;
