-- ==============================================================================
-- Cadastro do proprio usuario: adiciona telefone em perfis e RPC atualizar_meu_perfil
-- ==============================================================================

alter table public.perfis
  add column if not exists telefone text;

alter table public.perfis enable row level security;

drop policy if exists "Usuario le proprio perfil" on public.perfis;
create policy "Usuario le proprio perfil"
  on public.perfis for select
  using (id = auth.uid());

drop policy if exists "Usuario insere proprio perfil" on public.perfis;
create policy "Usuario insere proprio perfil"
  on public.perfis for insert
  with check (id = auth.uid());

drop policy if exists "Usuario atualiza proprio perfil" on public.perfis;
create policy "Usuario atualiza proprio perfil"
  on public.perfis for update
  using (id = auth.uid())
  with check (id = auth.uid());

create or replace function public.atualizar_meu_perfil(
  p_nome text,
  p_telefone text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_nome text := nullif(trim(coalesce(p_nome, '')), '');
  v_telefone text := nullif(trim(coalesce(p_telefone, '')), '');
  v_email text;
begin
  if v_user_id is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  if v_nome is null then
    raise exception 'Informe seu nome.';
  end if;

  select email into v_email
  from auth.users
  where id = v_user_id;

  insert into public.perfis (id, nome, email, telefone)
  values (v_user_id, v_nome, v_email, v_telefone)
  on conflict (id) do update
    set nome = excluded.nome,
        telefone = excluded.telefone,
        email = coalesce(excluded.email, public.perfis.email),
        atualizado_em = now();

  -- Atualiza tambem o nome exibido nas unidades onde o usuario participa
  update public.membros_unidades
     set nome = v_nome
   where user_id = v_user_id;

  return jsonb_build_object(
    'id', v_user_id,
    'nome', v_nome,
    'telefone', v_telefone,
    'email', v_email
  );
end;
$$;

revoke execute on function public.atualizar_meu_perfil(text, text) from public, anon;
grant execute on function public.atualizar_meu_perfil(text, text) to authenticated;
