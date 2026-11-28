-- ==============================================================================
-- Issue #48 (Fase A): Notificacoes Push (PWA) e Preferencias de Alerta
-- ==============================================================================

create table if not exists public.preferencias_notificacao (
  unidade_id uuid not null references public.unidades(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  alertar_validade boolean not null default true,
  alertar_estoque_baixo boolean not null default true,
  alertar_convites boolean not null default true,
  atualizado_em timestamptz not null default now(),
  primary key (unidade_id, user_id)
);

alter table public.preferencias_notificacao enable row level security;

drop policy if exists "Membros leem proprias preferencias" on public.preferencias_notificacao;
create policy "Membros leem proprias preferencias"
  on public.preferencias_notificacao for select
  using (user_id = auth.uid());

drop policy if exists "Membros aprovados salvam proprias preferencias" on public.preferencias_notificacao;
create policy "Membros aprovados salvam proprias preferencias"
  on public.preferencias_notificacao for insert
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = preferencias_notificacao.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
    )
  );

drop policy if exists "Membros atualizam proprias preferencias" on public.preferencias_notificacao;
create policy "Membros atualizam proprias preferencias"
  on public.preferencias_notificacao for update
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = preferencias_notificacao.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
    )
  );

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  unidade_id uuid not null references public.unidades(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (user_id, endpoint)
);

create index if not exists idx_push_subscriptions_unidade_ativo
  on public.push_subscriptions (unidade_id, ativo)
  where ativo = true;

alter table public.push_subscriptions enable row level security;

drop policy if exists "Usuarios gerenciam proprias push subscriptions" on public.push_subscriptions;
create policy "Usuarios gerenciam proprias push subscriptions"
  on public.push_subscriptions for all
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = push_subscriptions.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
    )
  );
