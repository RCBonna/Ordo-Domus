-- ==============================================================================
-- Ordo Domus - Issue #54 (P2): Telemetria de IA + Checkout Transacional Mercado
-- ==============================================================================

-- 1. Colunas de telemetria de custo/latencia em ai_extraction_events
alter table public.ai_extraction_events
  add column if not exists model_used text,
  add column if not exists prompt_tokens integer,
  add column if not exists candidate_tokens integer,
  add column if not exists total_tokens integer,
  add column if not exists latency_ms integer;

create index if not exists idx_ai_extraction_events_unidade_created
  on public.ai_extraction_events (unidade_id, created_at desc);

-- 2. Atualiza consumir_cota_ia (preservando admin + morador) para retornar event_id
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
  v_event_id uuid;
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
      unidade_id,
      user_id,
      mode,
      payload_bytes,
      allowed,
      reason
    )
    values (
      p_unidade_id,
      v_user_id,
      p_mode,
      v_payload_bytes,
      false,
      'rate_limited'
    )
    returning id into v_event_id;

    return jsonb_build_object(
      'allowed', false,
      'reason', 'rate_limited',
      'recent_count', v_recent_count,
      'event_id', v_event_id
    );
  end if;

  insert into public.ai_extraction_events (
    unidade_id,
    user_id,
    mode,
    payload_bytes,
    allowed,
    reason
  )
  values (
    p_unidade_id,
    v_user_id,
    p_mode,
    v_payload_bytes,
    true,
    'accepted'
  )
  returning id into v_event_id;

  return jsonb_build_object(
    'allowed', true,
    'reason', 'accepted',
    'recent_count', v_recent_count + 1,
    'event_id', v_event_id
  );
end;
$$;

revoke execute on function public.consumir_cota_ia(uuid, text, integer, integer, integer) from public, anon;
grant execute on function public.consumir_cota_ia(uuid, text, integer, integer, integer) to authenticated;

-- 3. RPC para gravar telemetria do modelo/tokens/latencia no proprio evento do usuario
create or replace function public.registrar_telemetria_ia(
  p_event_id uuid,
  p_model_used text,
  p_prompt_tokens integer default null,
  p_candidate_tokens integer default null,
  p_total_tokens integer default null,
  p_latency_ms integer default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or p_event_id is null then
    return;
  end if;

  update public.ai_extraction_events
     set model_used = nullif(btrim(coalesce(p_model_used, '')), ''),
         prompt_tokens = greatest(0, coalesce(p_prompt_tokens, 0)),
         candidate_tokens = greatest(0, coalesce(p_candidate_tokens, 0)),
         total_tokens = greatest(0, coalesce(p_total_tokens, 0)),
         latency_ms = greatest(0, coalesce(p_latency_ms, 0))
   where id = p_event_id
     and user_id = auth.uid();
end;
$$;

revoke execute on function public.registrar_telemetria_ia(uuid, text, integer, integer, integer, integer) from public, anon;
grant execute on function public.registrar_telemetria_ia(uuid, text, integer, integer, integer, integer) to authenticated;

-- 4. RPC transacional para concluir o carrinho do Modo Mercado em lote atomico
create or replace function public.concluir_carrinho_mercado(
  p_unidade_id uuid,
  p_itens jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_elem jsonb;
  v_kind text;
  v_manual_id uuid;
  v_nome text;
  v_categoria text;
  v_comodo text;
  v_armario text;
  v_caixa text;
  v_quantidade numeric;
  v_validade text;
  v_upsert json;
  v_item_id uuid;
  v_processed integer := 0;
begin
  if v_uid is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  if not exists (
    select 1
    from public.membros_unidades m
    where m.unidade_id = p_unidade_id
      and m.user_id = v_uid
      and m.status = 'aprovado'
      and m.papel = 'admin'
  ) then
    raise exception 'Acesso negado: somente administradores aprovados podem concluir compras.';
  end if;

  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'Nenhum item informado para concluir o carrinho.';
  end if;

  if jsonb_array_length(p_itens) > 100 then
    raise exception 'Limite maximo de 100 itens por conclusao de carrinho.';
  end if;

  for v_elem in select * from jsonb_array_elements(p_itens)
  loop
    v_kind := lower(coalesce(v_elem->>'kind', 'auto'));
    v_nome := btrim(coalesce(v_elem->>'nome', ''));
    if v_nome = '' then
      continue;
    end if;

    v_categoria := coalesce(nullif(btrim(coalesce(v_elem->>'categoria', '')), ''), 'Geral');
    v_comodo := coalesce(nullif(btrim(coalesce(v_elem->>'comodo', '')), ''), 'Não informado');
    v_armario := btrim(coalesce(v_elem->>'armario', ''));
    v_caixa := btrim(coalesce(v_elem->>'caixa', ''));
    v_validade := btrim(coalesce(v_elem->>'validade', ''));
    v_quantidade := greatest(1, coalesce((v_elem->>'quantidade')::numeric, 1));

    if v_kind = 'manual' then
      v_manual_id := nullif(btrim(coalesce(v_elem->>'manual_id', '')), '')::uuid;
      if v_manual_id is not null then
        update public.lista_compras
           set status = 'comprado',
               atualizado_em = now()
         where id = v_manual_id
           and unidade_id = p_unidade_id
           and status = 'pendente';

        if not found then
          continue;
        end if;
      end if;
    end if;

    v_upsert := public.upsert_inventario(
      p_unidade_id,
      v_nome,
      v_categoria,
      v_comodo,
      v_armario,
      v_caixa,
      v_quantidade,
      v_validade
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
      coalesce(v_upsert->>'nome', v_nome),
      coalesce(v_upsert->>'categoria', v_categoria),
      coalesce(v_upsert->>'comodo', v_comodo),
      v_quantidade,
      'entrada',
      v_uid
    );

    v_processed := v_processed + 1;
  end loop;

  return jsonb_build_object(
    'processed_count', v_processed
  );
end;
$$;

revoke execute on function public.concluir_carrinho_mercado(uuid, jsonb) from public, anon;
grant execute on function public.concluir_carrinho_mercado(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
