-- ==============================================================================
-- Ordo Domus: Papel intermediario 'morador' (Apenas Adicionar)
-- ==============================================================================
-- 1. Atualiza CHECK constraint de membros_unidades para ('admin', 'morador', 'convidado').
-- 2. Permite que 'morador' aprovado adicione itens (INSERT em itens_inventario,
--    movimentacoes_inventario, importacoes_pendentes, dicionario_termos,
--    upsert_inventario e consumir_cota_ia).
-- 3. Mantem edicao, exclusao, consumo (-1), lista_compras (escrita) e gestao de
--    membros exclusivos de 'admin'.
-- 4. Cria RPC alterar_papel_membro(p_unidade_id, p_user_id, p_papel).

alter table public.membros_unidades
  drop constraint if exists membros_unidades_papel_check;

alter table public.membros_unidades
  add constraint membros_unidades_papel_check
  check (papel in ('admin', 'morador', 'convidado'));

-- Policies de insercao para admin e morador
drop policy if exists "Admins inserem itens" on public.itens_inventario;
drop policy if exists "Admins e moradores inserem itens" on public.itens_inventario;
create policy "Admins e moradores inserem itens"
  on public.itens_inventario for insert
  with check (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = itens_inventario.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel in ('admin', 'morador')
    )
  );

drop policy if exists "Admins inserem movimentacoes" on public.movimentacoes_inventario;
drop policy if exists "Admins e moradores inserem movimentacoes" on public.movimentacoes_inventario;
create policy "Admins e moradores inserem movimentacoes"
  on public.movimentacoes_inventario for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = movimentacoes_inventario.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel in ('admin', 'morador')
    )
  );

drop policy if exists "Admins gerenciam importacoes" on public.importacoes_pendentes;
drop policy if exists "Admins e moradores gerenciam importacoes" on public.importacoes_pendentes;
create policy "Admins e moradores gerenciam importacoes"
  on public.importacoes_pendentes for all
  using (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = importacoes_pendentes.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel in ('admin', 'morador')
    )
  )
  with check (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = importacoes_pendentes.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel in ('admin', 'morador')
    )
  );

do $$
begin
  if to_regclass('public.dicionario_termos') is not null then
    execute 'drop policy if exists "Admins gerenciam dicionario" on public.dicionario_termos';
    execute 'drop policy if exists "Admins e moradores gerenciam dicionario" on public.dicionario_termos';
    execute $pol$
      create policy "Admins e moradores gerenciam dicionario"
        on public.dicionario_termos for all
        using (
          exists (
            select 1
            from public.membros_unidades m
            where m.unidade_id = dicionario_termos.unidade_id
              and m.user_id = auth.uid()
              and m.status = 'aprovado'
              and m.papel in ('admin', 'morador')
          )
        )
        with check (
          exists (
            select 1
            from public.membros_unidades m
            where m.unidade_id = dicionario_termos.unidade_id
              and m.user_id = auth.uid()
              and m.status = 'aprovado'
              and m.papel in ('admin', 'morador')
          )
        )
    $pol$;
  end if;
end
$$;

-- Atualiza upsert_inventario para aceitar admin e morador
create or replace function public.upsert_inventario(
  p_unidade_id uuid,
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
  n_nome text := lower(trim(coalesce(p_nome, '')));
  n_comodo text := lower(trim(coalesce(p_comodo, '')));
  n_armario text := lower(trim(coalesce(p_armario, '')));
  n_caixa text := lower(trim(coalesce(p_caixa, '')));
  n_validade text := trim(coalesce(p_validade, ''));
  v_quantidade numeric := coalesce(p_quantidade, 1);
  v_existing_id uuid;
  v_existing_qty numeric;
  v_result record;
  v_acao text := 'ADD';
begin
  if not exists (
    select 1
    from public.membros_unidades
    where unidade_id = p_unidade_id
      and user_id = auth.uid()
      and status = 'aprovado'
      and papel in ('admin', 'morador')
  ) then
    raise exception 'Acesso negado: somente administradores ou moradores aprovados podem adicionar ao inventario.';
  end if;

  select id, quantidade
    into v_existing_id, v_existing_qty
  from public.itens_inventario
  where unidade_id = p_unidade_id
    and lower(trim(coalesce(nome, ''))) = n_nome
    and lower(trim(coalesce(comodo, ''))) = n_comodo
    and lower(trim(coalesce(armario, ''))) = n_armario
    and lower(trim(coalesce(caixa, ''))) = n_caixa
    and coalesce(validade, '') = n_validade
    and deletado_em is null
  limit 1;

  if v_existing_id is not null then
    update public.itens_inventario
       set quantidade = v_existing_qty + v_quantidade
     where id = v_existing_id
     returning * into v_result;
    v_acao := 'MERGE';
  else
    insert into public.itens_inventario (
      unidade_id,
      nome,
      categoria,
      comodo,
      armario,
      caixa,
      quantidade,
      validade
    )
    values (
      p_unidade_id,
      trim(coalesce(p_nome, '')),
      trim(coalesce(p_categoria, '')),
      trim(coalesce(p_comodo, '')),
      trim(coalesce(p_armario, '')),
      trim(coalesce(p_caixa, '')),
      v_quantidade,
      nullif(trim(coalesce(p_validade, '')), '')
    )
    returning * into v_result;
    v_acao := 'ADD';
  end if;

  return json_build_object(
    'acao', v_acao,
    'id', v_result.id,
    'nome', v_result.nome,
    'categoria', v_result.categoria,
    'comodo', v_result.comodo,
    'armario', v_result.armario,
    'caixa', v_result.caixa,
    'validade', coalesce(v_result.validade, ''),
    'quantidade', v_result.quantidade
  );
end;
$$;

-- Atualiza consumir_cota_ia para aceitar admin e morador
create or replace function public.consumir_cota_ia(
  p_unidade_id uuid,
  p_mode text,
  p_payload_bytes integer,
  p_window_seconds integer,
  p_max_requests integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_window_seconds integer := least(greatest(coalesce(p_window_seconds, 600), 60), 86400);
  v_max_requests integer := least(greatest(coalesce(p_max_requests, 1), 1), 1000);
  v_payload_bytes integer := greatest(0, coalesce(p_payload_bytes, 0));
  v_lock_key bigint;
  v_recent_count integer := 0;
begin
  if v_user_id is null then
    raise exception 'Sessao invalida ou expirada.';
  end if;

  if p_mode not in ('text', 'audio', 'receipt', 'snapshot') then
    raise exception 'Modo de extracao invalido.';
  end if;

  if not exists (
    select 1
    from public.membros_unidades m
    where m.unidade_id = p_unidade_id
      and m.user_id = v_user_id
      and m.status = 'aprovado'
      and m.papel in ('admin', 'morador')
  ) then
    raise exception 'Acesso negado: somente administradores ou moradores aprovados podem usar extracao por IA.';
  end if;

  v_lock_key := hashtextextended(p_unidade_id::text || ':' || v_user_id::text || ':' || p_mode, 0);
  perform pg_advisory_xact_lock(v_lock_key);

  select count(*)::int
    into v_recent_count
  from public.ai_extraction_events e
  where e.unidade_id = p_unidade_id
    and e.user_id = v_user_id
    and e.mode = p_mode
    and e.created_at >= now() - make_interval(secs => v_window_seconds);

  if v_recent_count >= v_max_requests then
    insert into public.ai_extraction_events (
      unidade_id, user_id, mode, payload_bytes, allowed, reason
    ) values (
      p_unidade_id, v_user_id, p_mode, v_payload_bytes, false, 'rate_limit_exceeded'
    );

    return jsonb_build_object(
      'allowed', false,
      'recent_count', v_recent_count,
      'max_requests', v_max_requests,
      'window_seconds', v_window_seconds
    );
  end if;

  insert into public.ai_extraction_events (
    unidade_id, user_id, mode, payload_bytes, allowed, reason
  ) values (
    p_unidade_id, v_user_id, p_mode, v_payload_bytes, true, null
  );

  return jsonb_build_object(
    'allowed', true,
    'recent_count', v_recent_count + 1,
    'max_requests', v_max_requests,
    'window_seconds', v_window_seconds
  );
end;
$$;

-- RPC para administrador alterar papel de membro (convidado <-> morador)
create or replace function public.alterar_papel_membro(
  p_unidade_id uuid,
  p_user_id uuid,
  p_papel text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_papel_atual text;
  v_admins_count integer;
begin
  if auth.uid() is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  if p_papel not in ('admin', 'morador', 'convidado') then
    raise exception 'Papel invalido.';
  end if;

  if not exists (
    select 1
    from public.membros_unidades m
    where m.unidade_id = p_unidade_id
      and m.user_id = auth.uid()
      and m.status = 'aprovado'
      and m.papel = 'admin'
  ) then
    raise exception 'Acesso negado: apenas administradores aprovados podem alterar papeis.';
  end if;

  select m.papel
    into v_papel_atual
  from public.membros_unidades m
  where m.unidade_id = p_unidade_id
    and m.user_id = p_user_id
    and m.status = 'aprovado';

  if v_papel_atual is null then
    raise exception 'Membro aprovado nao encontrado nesta unidade.';
  end if;

  if v_papel_atual = 'admin' and p_papel <> 'admin' then
    select count(*)::int
      into v_admins_count
    from public.membros_unidades m
    where m.unidade_id = p_unidade_id
      and m.status = 'aprovado'
      and m.papel = 'admin';

    if v_admins_count <= 1 then
      raise exception 'Nao e possivel rebaixar o unico administrador da unidade.';
    end if;
  end if;

  update public.membros_unidades
     set papel = p_papel
   where unidade_id = p_unidade_id
     and user_id = p_user_id
     and status = 'aprovado';
end;
$$;

revoke execute on function public.alterar_papel_membro(uuid, uuid, text) from public, anon;
grant execute on function public.alterar_papel_membro(uuid, uuid, text) to authenticated;
