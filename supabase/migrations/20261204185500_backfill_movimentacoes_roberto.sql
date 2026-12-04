-- Ajuste pontual: preenche user_id nas movimentacoes historicas sem usuario atribuido
-- com o perfil de Roberto.

do $$
declare
  v_roberto_id uuid;
begin
  select p.id
    into v_roberto_id
  from public.perfis p
  where lower(btrim(coalesce(p.nome, ''))) like 'roberto%'
     or lower(coalesce(p.email, '')) = 'rcbonanomi@gmail.com'
  order by p.atualizado_em desc nulls last
  limit 1;

  if v_roberto_id is not null then
    update public.movimentacoes_inventario
       set user_id = v_roberto_id
     where user_id is null;
  end if;
end
$$;
