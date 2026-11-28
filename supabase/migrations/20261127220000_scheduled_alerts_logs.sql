-- ==============================================================================
-- Issue #50 (Prioridade 1): Logs de disparo de alertas e deduplicacao diaria
-- ==============================================================================

create table if not exists public.alert_dispatch_logs (
  id uuid primary key default gen_random_uuid(),
  unidade_id uuid not null references public.unidades(id) on delete cascade,
  tipo text not null check (tipo in ('daily_digest', 'invite_alert')),
  referencia_data date not null default current_date,
  canais_enviados jsonb not null default '[]'::jsonb,
  resumo text,
  criado_em timestamptz not null default now()
);

create unique index if not exists idx_alert_dispatch_logs_dedup
  on public.alert_dispatch_logs (unidade_id, tipo, referencia_data)
  where tipo = 'daily_digest';

alter table public.alert_dispatch_logs enable row level security;

drop policy if exists "Admins leem logs de alerta da unidade" on public.alert_dispatch_logs;
create policy "Admins leem logs de alerta da unidade"
  on public.alert_dispatch_logs for select
  using (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = alert_dispatch_logs.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel = 'admin'
    )
  );
