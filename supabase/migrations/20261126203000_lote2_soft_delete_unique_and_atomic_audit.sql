-- ==============================================================================
-- Ordo Domus - Lote 2: Soft Delete sem conflito de UNIQUE, auditoria imutavel
-- e mutacoes transacionais de edicao, exclusao e conclusao de compra.
-- ==============================================================================

-- 1. Substituir constraint global unique_item_location por indice unico parcial em itens ativos
alter table public.itens_inventario
  drop constraint if exists unique_item_location;

create unique index if not exists idx_itens_unique_active_location
  on public.itens_inventario (
    unidade_id,
    lower(btrim(coalesce(nome, ''))),
    lower(btrim(coalesce(comodo, ''))),
    lower(btrim(coalesce(armario, ''))),
    lower(btrim(coalesce(caixa, ''))),
    coalesce(btrim(validade), '')
  )
  where deletado_em is null;

-- 2. Endurecer trilha de auditoria em movimentacoes_inventario (user_id autenticado + imutavel)
alter table public.movimentacoes_inventario
  alter column user_id set default auth.uid();

create or replace function public.enforce_movimentacao_audit_user()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is not null then
    if new.user_id is null then
      new.user_id := auth.uid();
    elsif new.user_id <> auth.uid() then
      raise exception 'Nao e permitido registrar movimentacao em nome de outro usuario.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_movimentacao_audit_user on public.movimentacoes_inventario;
create trigger trg_enforce_movimentacao_audit_user
  before insert on public.movimentacoes_inventario
  for each row
  execute function public.enforce_movimentacao_audit_user();

do $$
declare
  r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'movimentacoes_inventario'
      and cmd <> 'SELECT'
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end;
$$;

create policy "Admins inserem movimentacoes"
  on public.movimentacoes_inventario for insert
  with check (
    coalesce(user_id, auth.uid()) = auth.uid()
    and exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = movimentacoes_inventario.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel = 'admin'
    )
  );

-- 3. RPC transacional para editar item de inventario + auditoria
create or replace function public.editar_item_inventario(
  p_unidade_id uuid,
  p_item_id uuid,
  p_nome text,
  p_categoria text,
  p_comodo text,
  p_armario text default '',
  p_caixa text default '',
  p_quantidade numeric default 0,
  p_validade text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_atual public.itens_inventario%rowtype;
  v_nome text := btrim(coalesce(p_nome, ''));
  v_categoria text := btrim(coalesce(p_categoria, ''));
  v_comodo text := btrim(coalesce(p_comodo, ''));
  v_armario text := btrim(coalesce(p_armario, ''));
  v_caixa text := btrim(coalesce(p_caixa, ''));
  v_validade text := nullif(btrim(coalesce(p_validade, '')), '');
  v_quantidade numeric := greatest(0, coalesce(p_quantidade, 0));
  v_diff numeric;
  v_tipo text;
  v_mov_qty numeric;
begin
  if auth.uid() is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  if v_nome = '' or v_comodo = '' then
    raise exception 'Nome e comodo do item sao obrigatorios.';
  end if;

  if not exists (
    select 1
    from public.membros_unidades m
    where m.unidade_id = p_unidade_id
      and m.user_id = auth.uid()
      and m.status = 'aprovado'
      and m.papel = 'admin'
  ) then
    raise exception 'Acesso negado: somente administradores aprovados podem editar o inventario.';
  end if;

  select *
    into v_atual
  from public.itens_inventario
  where id = p_item_id
    and unidade_id = p_unidade_id
    and deletado_em is null
  for update;

  if not found then
    raise exception 'Item de inventario nao encontrado.';
  end if;

  if exists (
    select 1
    from public.itens_inventario i
    where i.unidade_id = p_unidade_id
      and i.id <> p_item_id
      and i.deletado_em is null
      and lower(btrim(coalesce(i.nome, ''))) = lower(v_nome)
      and lower(btrim(coalesce(i.comodo, ''))) = lower(v_comodo)
      and lower(btrim(coalesce(i.armario, ''))) = lower(v_armario)
      and lower(btrim(coalesce(i.caixa, ''))) = lower(v_caixa)
      and coalesce(btrim(i.validade), '') = coalesce(v_validade, '')
  ) then
    raise exception 'Ja existe outro item ativo com este mesmo nome, local e validade.';
  end if;

  v_diff := v_quantidade - coalesce(v_atual.quantidade, 0);
  if v_diff > 0 then
    v_tipo := 'entrada';
    v_mov_qty := v_diff;
  elsif v_diff < 0 then
    v_tipo := 'consumo';
    v_mov_qty := abs(v_diff);
  else
    v_tipo := 'ajuste';
    v_mov_qty := 0;
  end if;

  update public.itens_inventario
     set nome = v_nome,
         categoria = v_categoria,
         comodo = v_comodo,
         armario = v_armario,
         caixa = v_caixa,
         quantidade = v_quantidade,
         validade = v_validade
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
    p_item_id,
    v_nome,
    v_categoria,
    v_comodo,
    v_mov_qty,
    v_tipo,
    auth.uid()
  );

  return jsonb_build_object(
    'id', p_item_id,
    'quantidade', v_quantidade,
    'tipo', v_tipo,
    'movimento_quantidade', v_mov_qty
  );
end;
$$;

-- 4. RPC transacional para excluir logicamente item de inventario + auditoria
create or replace function public.excluir_item_inventario(
  p_unidade_id uuid,
  p_item_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_atual public.itens_inventario%rowtype;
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
      and m.papel = 'admin'
  ) then
    raise exception 'Acesso negado: somente administradores aprovados podem excluir itens do inventario.';
  end if;

  select *
    into v_atual
  from public.itens_inventario
  where id = p_item_id
    and unidade_id = p_unidade_id
    and deletado_em is null
  for update;

  if not found then
    raise exception 'Item de inventario nao encontrado ou ja excluido.';
  end if;

  update public.itens_inventario
     set deletado_em = now(),
         deletado_por = auth.uid()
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
    v_atual.id,
    v_atual.nome,
    v_atual.categoria,
    v_atual.comodo,
    coalesce(v_atual.quantidade, 0),
    'exclusao',
    auth.uid()
  );

  return jsonb_build_object(
    'id', v_atual.id,
    'quantidade', coalesce(v_atual.quantidade, 0)
  );
end;
$$;

-- 5. RPC transacional para concluir item manual da lista de compras + inventario + auditoria
create or replace function public.concluir_item_compra_manual(
  p_unidade_id uuid,
  p_compra_id uuid,
  p_nome text,
  p_categoria text,
  p_comodo text,
  p_armario text default '',
  p_caixa text default '',
  p_quantidade numeric default 1,
  p_validade text default ''
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_compra public.lista_compras%rowtype;
  v_quantidade numeric := greatest(1, coalesce(p_quantidade, 1));
  v_upsert json;
  v_item_id uuid;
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
      and m.papel = 'admin'
  ) then
    raise exception 'Acesso negado: somente administradores aprovados podem concluir compras.';
  end if;

  select *
    into v_compra
  from public.lista_compras
  where id = p_compra_id
    and unidade_id = p_unidade_id
    and status = 'pendente'
  for update;

  if not found then
    raise exception 'Item de compra nao encontrado ou ja processado.';
  end if;

  v_upsert := public.upsert_inventario(
    p_unidade_id,
    btrim(coalesce(p_nome, v_compra.nome)),
    btrim(coalesce(p_categoria, 'Geral')),
    btrim(coalesce(p_comodo, 'Nao informado')),
    btrim(coalesce(p_armario, '')),
    btrim(coalesce(p_caixa, '')),
    v_quantidade,
    btrim(coalesce(p_validade, ''))
  );

  v_item_id := nullif(v_upsert->>'id', '')::uuid;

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
    v_item_id,
    coalesce(v_upsert->>'nome', btrim(coalesce(p_nome, v_compra.nome))),
    coalesce(v_upsert->>'categoria', btrim(coalesce(p_categoria, 'Geral'))),
    coalesce(v_upsert->>'comodo', btrim(coalesce(p_comodo, 'Nao informado'))),
    v_quantidade,
    'entrada',
    auth.uid()
  );

  update public.lista_compras
     set status = 'comprado',
         atualizado_em = now()
   where id = p_compra_id;

  return v_upsert;
end;
$$;

revoke execute on function public.editar_item_inventario(uuid, uuid, text, text, text, text, text, numeric, text) from public, anon;
grant execute on function public.editar_item_inventario(uuid, uuid, text, text, text, text, text, numeric, text) to authenticated;

revoke execute on function public.excluir_item_inventario(uuid, uuid) from public, anon;
grant execute on function public.excluir_item_inventario(uuid, uuid) to authenticated;

revoke execute on function public.concluir_item_compra_manual(uuid, uuid, text, text, text, text, text, numeric, text) from public, anon;
grant execute on function public.concluir_item_compra_manual(uuid, uuid, text, text, text, text, text, numeric, text) to authenticated;

notify pgrst, 'reload schema';
