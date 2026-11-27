-- ==============================================================================
-- Ordo Domus - Lote 4: Rate limit atomico da extracao por IA (anti-TOCTOU)
-- ==============================================================================
-- Valida sessao, permissao de admin aprovado na unidade, adquire advisory lock
-- transacional por (unidade_id, user_id, mode), verifica a janela de uso e grava
-- o evento permitido ou bloqueado em uma unica operacao atomica.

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
      and m.papel = 'admin'
  ) then
    raise exception 'Acesso negado: somente administradores aprovados podem usar extracao por IA.';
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
    );

    return jsonb_build_object(
      'allowed', false,
      'reason', 'rate_limited',
      'recent_count', v_recent_count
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
  );

  return jsonb_build_object(
    'allowed', true,
    'reason', 'accepted',
    'recent_count', v_recent_count + 1
  );
end;
$$;

revoke execute on function public.consumir_cota_ia(uuid, text, integer, integer, integer) from public, anon;
grant execute on function public.consumir_cota_ia(uuid, text, integer, integer, integer) to authenticated;

notify pgrst, 'reload schema';
