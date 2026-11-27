-- ==============================================================================
-- Ordo Domus - Lote 1: Hardening critico de acesso, convites rotacionaveis e RLS
-- ==============================================================================
-- 1. Garante coluna `unidades.codigo_convite` unica, preenchida e obrigatoria.
-- 2. Remove `public.membros_unidades_view` (vazamento cross-tenant sem security_invoker).
-- 3. Remove policies de INSERT direto em `unidades` e `membros_unidades`.
-- 4. Cria RPCs governadas:
--    - `criar_unidade_com_admin`
--    - `solicitar_acesso_por_convite`
--    - `obter_ou_regenerar_codigo_convite`
-- 5. Restringe escrita em `lista_compras` a `admin` aprovado, protege `rejeitar_membro`
--    contra exclusao de admins, adiciona CHECK constraints e revoga EXECUTE de anon/public.

-- 1. Coluna codigo_convite em unidades
alter table public.unidades
  add column if not exists codigo_convite text default gen_random_uuid()::text;

update public.unidades
   set codigo_convite = gen_random_uuid()::text
 where codigo_convite is null or btrim(codigo_convite) = '';

alter table public.unidades
  alter column codigo_convite set default gen_random_uuid()::text,
  alter column codigo_convite set not null;

create unique index if not exists idx_unidades_codigo_convite_unique
  on public.unidades(codigo_convite);

-- 2. Remover view com vazamento cross-tenant
drop view if exists public.membros_unidades_view;

-- 3. Higienizacao preventiva e CHECK constraints de dominio
update public.itens_inventario
   set quantidade = 0
 where quantidade < 0;

alter table public.membros_unidades
  drop constraint if exists membros_unidades_papel_check;
alter table public.membros_unidades
  add constraint membros_unidades_papel_check
  check (papel in ('admin', 'convidado'));

alter table public.membros_unidades
  drop constraint if exists membros_unidades_status_check;
alter table public.membros_unidades
  add constraint membros_unidades_status_check
  check (status in ('pendente', 'aprovado', 'inativo'));

alter table public.movimentacoes_inventario
  drop constraint if exists movimentacoes_inventario_tipo_check;
alter table public.movimentacoes_inventario
  add constraint movimentacoes_inventario_tipo_check
  check (tipo in ('entrada', 'consumo', 'ajuste', 'exclusao'));

alter table public.itens_inventario
  drop constraint if exists itens_inventario_quantidade_nonnegative_check;
alter table public.itens_inventario
  add constraint itens_inventario_quantidade_nonnegative_check
  check (quantidade is null or quantidade >= 0);

-- 4. Remover INSERT direto de clientes em unidades e membros_unidades
drop policy if exists "Permitir inserção de unidades para usuários autenticados" on public.unidades;
drop policy if exists "Inserir membros" on public.membros_unidades;

-- 5. RPCs governadas de criacao de unidade e convite
create or replace function public.criar_unidade_com_admin(
  p_nome text,
  p_nome_perfil text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_nome_unidade text := nullif(btrim(coalesce(p_nome, '')), '');
  v_nome_perfil text := nullif(btrim(coalesce(p_nome_perfil, '')), '');
  v_email text;
  v_unidade public.unidades%rowtype;
begin
  if v_user_id is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  if v_nome_unidade is null then
    raise exception 'Nome da unidade e obrigatorio.';
  end if;

  if length(v_nome_unidade) > 120 then
    raise exception 'Nome da unidade deve ter no maximo 120 caracteres.';
  end if;

  select u.email
    into v_email
  from auth.users u
  where u.id = v_user_id;

  if v_nome_perfil is not null or v_email is not null then
    insert into public.perfis (id, nome, email)
    values (v_user_id, v_nome_perfil, v_email)
    on conflict (id) do update
       set nome = coalesce(v_nome_perfil, public.perfis.nome),
           email = coalesce(excluded.email, public.perfis.email);
  end if;

  insert into public.unidades (nome)
  values (v_nome_unidade)
  returning * into v_unidade;

  insert into public.membros_unidades (unidade_id, user_id, papel, status)
  values (v_unidade.id, v_user_id, 'admin', 'aprovado');

  return jsonb_build_object(
    'id', v_unidade.id,
    'nome', v_unidade.nome,
    'codigo_convite', v_unidade.codigo_convite
  );
end;
$$;

create or replace function public.solicitar_acesso_por_convite(
  p_codigo_convite text,
  p_nome_perfil text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_codigo text := nullif(btrim(coalesce(p_codigo_convite, '')), '');
  v_nome_perfil text := nullif(btrim(coalesce(p_nome_perfil, '')), '');
  v_email text;
  v_unidade record;
  v_status_existente text;
begin
  if v_user_id is null then
    raise exception 'Usuario nao autenticado.';
  end if;

  if v_codigo is null then
    raise exception 'Codigo de convite e obrigatorio.';
  end if;

  select u.email
    into v_email
  from auth.users u
  where u.id = v_user_id;

  if v_nome_perfil is not null or v_email is not null then
    insert into public.perfis (id, nome, email)
    values (v_user_id, v_nome_perfil, v_email)
    on conflict (id) do update
       set nome = coalesce(v_nome_perfil, public.perfis.nome),
           email = coalesce(excluded.email, public.perfis.email);
  end if;

  select u.id, u.nome
    into v_unidade
  from public.unidades u
  where u.codigo_convite = v_codigo
  limit 1;

  if not found then
    raise exception 'Codigo de convite invalido ou expirado.';
  end if;

  select m.status
    into v_status_existente
  from public.membros_unidades m
  where m.unidade_id = v_unidade.id
    and m.user_id = v_user_id;

  if found then
    if v_status_existente = 'aprovado' then
      raise exception 'Voce ja faz parte desta unidade.';
    elsif v_status_existente = 'pendente' then
      raise exception 'Voce ja enviou uma solicitacao para esta unidade.';
    else
      raise exception 'Seu acesso a esta unidade esta inativo. Contate o administrador.';
    end if;
  end if;

  insert into public.membros_unidades (unidade_id, user_id, papel, status)
  values (v_unidade.id, v_user_id, 'convidado', 'pendente');

  return jsonb_build_object(
    'unidade_nome', v_unidade.nome,
    'status', 'pendente'
  );
end;
$$;

create or replace function public.obter_ou_regenerar_codigo_convite(
  p_unidade_id uuid,
  p_regenerar boolean default false
)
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
      and m.papel = 'admin'
      and m.status = 'aprovado'
  ) then
    raise exception 'Acesso negado: somente administradores aprovados podem gerenciar o codigo de convite.';
  end if;

  if coalesce(p_regenerar, false) then
    update public.unidades
       set codigo_convite = gen_random_uuid()::text
     where id = p_unidade_id
     returning codigo_convite into v_codigo;
  else
    select u.codigo_convite
      into v_codigo
    from public.unidades u
    where u.id = p_unidade_id;

    if v_codigo is null or btrim(v_codigo) = '' then
      update public.unidades
         set codigo_convite = gen_random_uuid()::text
       where id = p_unidade_id
       returning codigo_convite into v_codigo;
    end if;
  end if;

  if v_codigo is null then
    raise exception 'Unidade nao encontrada.';
  end if;

  return v_codigo;
end;
$$;

-- 6. Endurecer rejeitar_membro para impedir remocao de administradores
create or replace function public.rejeitar_membro(p_unidade_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_papel_alvo text;
begin
  if not exists (
    select 1
    from public.membros_unidades m
    where m.unidade_id = p_unidade_id
      and m.user_id = auth.uid()
      and m.papel = 'admin'
      and m.status = 'aprovado'
  ) then
    raise exception 'Acesso negado.';
  end if;

  select m.papel
    into v_papel_alvo
  from public.membros_unidades m
  where m.unidade_id = p_unidade_id
    and m.user_id = p_user_id;

  if not found then
    return;
  end if;

  if v_papel_alvo = 'admin' then
    raise exception 'Nao e permitido remover um administrador da unidade.';
  end if;

  delete from public.membros_unidades
   where unidade_id = p_unidade_id
     and user_id = p_user_id
     and papel <> 'admin';
end;
$$;

-- 7. Restringir escrita de lista_compras a administradores aprovados (convidados permanecem leitura)
drop policy if exists "Membros aprovados inserem lista de compras" on public.lista_compras;
drop policy if exists "Membros aprovados atualizam lista de compras" on public.lista_compras;
drop policy if exists "Membros aprovados removem lista de compras" on public.lista_compras;
drop policy if exists "Admins inserem lista de compras" on public.lista_compras;
drop policy if exists "Admins atualizam lista de compras" on public.lista_compras;
drop policy if exists "Admins removem lista de compras" on public.lista_compras;

create policy "Admins inserem lista de compras"
  on public.lista_compras for insert
  with check (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = lista_compras.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel = 'admin'
    )
  );

create policy "Admins atualizam lista de compras"
  on public.lista_compras for update
  using (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = lista_compras.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel = 'admin'
    )
  )
  with check (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = lista_compras.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel = 'admin'
    )
  );

create policy "Admins removem lista de compras"
  on public.lista_compras for delete
  using (
    exists (
      select 1
      from public.membros_unidades m
      where m.unidade_id = lista_compras.unidade_id
        and m.user_id = auth.uid()
        and m.status = 'aprovado'
        and m.papel = 'admin'
    )
  );

-- 8. Revogar EXECUTE de public/anon e conceder apenas a authenticated nas RPCs governadas
revoke execute on function public.upsert_inventario(uuid, text, text, text, text, text, numeric, text) from public, anon;
grant execute on function public.upsert_inventario(uuid, text, text, text, text, text, numeric, text) to authenticated;

revoke execute on function public.listar_pendentes(uuid) from public, anon;
grant execute on function public.listar_pendentes(uuid) to authenticated;

revoke execute on function public.listar_membros(uuid) from public, anon;
grant execute on function public.listar_membros(uuid) to authenticated;

revoke execute on function public.aprovar_membro(uuid, uuid) from public, anon;
grant execute on function public.aprovar_membro(uuid, uuid) to authenticated;

revoke execute on function public.rejeitar_membro(uuid, uuid) from public, anon;
grant execute on function public.rejeitar_membro(uuid, uuid) to authenticated;

revoke execute on function public.is_system_admin() from public, anon;
grant execute on function public.is_system_admin() to authenticated;

revoke execute on function public.get_saas_metrics() from public, anon;
grant execute on function public.get_saas_metrics() to authenticated;

revoke execute on function public.efetivar_importacao_cupom(uuid, text, text, text, text, text, text, numeric) from public, anon;
grant execute on function public.efetivar_importacao_cupom(uuid, text, text, text, text, text, text, numeric) to authenticated;

revoke execute on function public.criar_unidade_com_admin(text, text) from public, anon;
grant execute on function public.criar_unidade_com_admin(text, text) to authenticated;

revoke execute on function public.solicitar_acesso_por_convite(text, text) from public, anon;
grant execute on function public.solicitar_acesso_por_convite(text, text) to authenticated;

revoke execute on function public.obter_ou_regenerar_codigo_convite(uuid, boolean) from public, anon;
grant execute on function public.obter_ou_regenerar_codigo_convite(uuid, boolean) to authenticated;

notify pgrst, 'reload schema';
