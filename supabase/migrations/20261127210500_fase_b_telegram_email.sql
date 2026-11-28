-- ==============================================================================
-- Fase B: Canal Telegram (Grupo da Familia) + E-mail (Resend)
-- ==============================================================================

alter table public.preferencias_notificacao
  add column if not exists canal_email boolean not null default true,
  add column if not exists canal_telegram boolean not null default true;

create table if not exists public.canais_telegram_unidade (
  unidade_id uuid primary key references public.unidades(id) on delete cascade,
  chat_id text,
  chat_titulo text,
  codigo_vinculo text,
  vinculado_em timestamptz,
  atualizado_em timestamptz not null default now()
);

create index if not exists idx_canais_telegram_codigo_vinculo
  on public.canais_telegram_unidade (codigo_vinculo)
  where codigo_vinculo is not null;

alter table public.canais_telegram_unidade enable row level security;

drop policy if exists "Admins gerenciam canal telegram" on public.canais_telegram_unidade;
create policy "Admins gerenciam canal telegram"
  on public.canais_telegram_unidade for all
  using (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = canais_telegram_unidade.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel = 'admin'
    )
  )
  with check (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = canais_telegram_unidade.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel = 'admin'
    )
  );

create or replace function public.gerar_codigo_vinculo_telegram(p_unidade_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_codigo text;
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
    raise exception 'Acesso negado: somente administradores aprovados podem vincular o Telegram.';
  end if;

  v_codigo := 'OD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.canais_telegram_unidade (
    unidade_id,
    codigo_vinculo,
    atualizado_em
  )
  values (
    p_unidade_id,
    v_codigo,
    now()
  )
  on conflict (unidade_id) do update
    set codigo_vinculo = excluded.codigo_vinculo,
        atualizado_em = now();

  return v_codigo;
end;
$$;

revoke execute on function public.gerar_codigo_vinculo_telegram(uuid) from public, anon;
grant execute on function public.gerar_codigo_vinculo_telegram(uuid) to authenticated;
