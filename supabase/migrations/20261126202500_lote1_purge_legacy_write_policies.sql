-- ==============================================================================
-- Ordo Domus - Lote 1 (Complemento): Expurgo dinamico de policies legadas manuais
-- e restricao de coluna em `unidades.codigo_convite`.
-- ==============================================================================
-- Em ambientes criados manualmente antes das migrations (ex.: Fix_RLS.sql),
-- policies com nomes antigos ("Criar novas unidades", "Inserir membros na unidade", etc.)
-- continuavam permitindo escrita direta fora das RPCs governadas.

do $$
declare
  r record;
begin
  -- 1. Remover TODAS as policies de escrita (INSERT, UPDATE, DELETE, ALL) em unidades e membros_unidades.
  -- Toda criacao/alteracao passa exclusivamente pelas RPCs SECURITY DEFINER.
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('unidades', 'membros_unidades')
      and cmd <> 'SELECT'
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;

  -- 2. Remover qualquer policy de escrita legada em lista_compras fora das policies de admin.
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'lista_compras'
      and cmd <> 'SELECT'
      and policyname not in (
        'Admins inserem lista de compras',
        'Admins atualizam lista de compras',
        'Admins removem lista de compras'
      )
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end;
$$;

-- 3. Proteger a coluna codigo_convite contra leitura direta por convidados/pendentes via PostgREST;
-- apenas admins aprovados acessam via RPC `obter_ou_regenerar_codigo_convite` (e service_role).
revoke select (codigo_convite) on public.unidades from public, anon, authenticated;

notify pgrst, 'reload schema';
