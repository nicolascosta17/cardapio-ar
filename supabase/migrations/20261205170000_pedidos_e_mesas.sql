-- Pedidos pela mesa: mesas com QR code, pedidos e itens.
-- O cliente não faz login: ele só envia pedidos pela função criar_pedido,
-- que confere a mesa e os pratos e recalcula o total no servidor.

-- ---------- Mesas ----------
create table public.mesas (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  numero text not null check (length(btrim(numero)) between 1 and 20),
  -- código que vai no QR code; aleatório para ninguém "adivinhar" mesas de fora do restaurante
  codigo text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 12),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  unique (loja_id, numero)
);
alter table public.mesas enable row level security;

create policy "gestores veem mesas" on public.mesas for select to authenticated
  using ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));
create policy "gestores criam mesas" on public.mesas for insert to authenticated
  with check ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));
create policy "gestores editam mesas" on public.mesas for update to authenticated
  using ((select privado.eh_super_admin()) or privado.eh_membro(loja_id))
  with check ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));
create policy "gestores apagam mesas" on public.mesas for delete to authenticated
  using ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));

revoke all on public.mesas from anon, authenticated;
grant select, insert, update, delete on public.mesas to authenticated;

-- ---------- Pedidos ----------
create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas(id) on delete cascade,
  mesa_id uuid references public.mesas(id) on delete set null,
  mesa_numero text,                 -- cópia, para o histórico não mudar se a mesa for apagada
  numero int not null,              -- número curto do dia, por loja (#1, #2…)
  nome_cliente text check (length(nome_cliente) <= 60),
  observacao text check (length(observacao) <= 300),
  status text not null default 'recebido'
    check (status in ('recebido', 'preparando', 'pronto', 'entregue', 'cancelado')),
  total numeric(10,2) not null default 0 check (total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pedidos_loja_criado_idx on public.pedidos (loja_id, created_at desc);
create index pedidos_mesa_idx on public.pedidos (mesa_id, created_at desc);
create trigger pedidos_updated_at before update on public.pedidos
  for each row execute function public.set_updated_at();
alter table public.pedidos enable row level security;

create policy "gestores veem pedidos" on public.pedidos for select to authenticated
  using ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));
create policy "gestores mudam status" on public.pedidos for update to authenticated
  using ((select privado.eh_super_admin()) or privado.eh_membro(loja_id))
  with check ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));

revoke all on public.pedidos from anon, authenticated;
grant select on public.pedidos to authenticated;
grant update (status) on public.pedidos to authenticated; -- a loja só muda o status

-- ---------- Itens do pedido ----------
create table public.itens_pedido (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos(id) on delete cascade,
  prato_id uuid references public.pratos(id) on delete set null,
  nome text not null,                       -- cópia do nome e do preço na hora do pedido
  preco_unitario numeric(10,2) not null check (preco_unitario >= 0),
  quantidade int not null check (quantidade between 1 and 50),
  observacao text check (length(observacao) <= 200)
);
create index itens_pedido_pedido_idx on public.itens_pedido (pedido_id);
create index itens_pedido_prato_idx on public.itens_pedido (prato_id);
alter table public.itens_pedido enable row level security;

create policy "gestores veem itens" on public.itens_pedido for select to authenticated
  using (exists (
    select 1 from public.pedidos p
    where p.id = pedido_id and ((select privado.eh_super_admin()) or privado.eh_membro(p.loja_id))
  ));

revoke all on public.itens_pedido from anon, authenticated;
grant select on public.itens_pedido to authenticated;

-- ---------- Funções públicas (chamadas pelo cardápio sem login) ----------

-- Devolve o número da mesa se o código do QR for de uma mesa ativa desta loja
create or replace function public.mesa_da_loja(p_slug text, p_codigo text)
returns text
language sql stable security definer set search_path = ''
as $$
  select m.numero
  from public.mesas m
  join public.lojas l on l.id = m.loja_id
  where l.slug = p_slug and l.ativo and m.codigo = p_codigo and m.ativo
$$;

-- Cria o pedido. p_itens = [{ "prato_id": uuid, "quantidade": int, "observacao": text }]
create or replace function public.criar_pedido(
  p_slug text, p_codigo_mesa text, p_itens jsonb, p_nome text default null, p_observacao text default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_loja uuid;
  v_mesa public.mesas%rowtype;
  v_pedido uuid;
  v_numero int;
  v_total numeric(10,2) := 0;
  v_item jsonb;
  v_prato public.pratos%rowtype;
  v_qtd int;
  v_obs text;
begin
  select l.id into v_loja from public.lojas l where l.slug = p_slug and l.ativo;
  if v_loja is null then raise exception 'Loja não encontrada.'; end if;

  select m.* into v_mesa from public.mesas m
  where m.loja_id = v_loja and m.codigo = p_codigo_mesa and m.ativo;
  if v_mesa.id is null then raise exception 'Mesa inválida. Escaneie o QR code da mesa de novo.'; end if;

  if jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'O pedido está vazio.';
  end if;
  if jsonb_array_length(p_itens) > 30 then raise exception 'Pedido grande demais.'; end if;

  -- Freio contra abuso: no máximo 10 pedidos por mesa a cada 10 minutos
  if (select count(*) from public.pedidos
      where mesa_id = v_mesa.id and created_at > now() - interval '10 minutes') >= 10 then
    raise exception 'Muitos pedidos seguidos desta mesa. Chame o garçom.';
  end if;

  -- Número curto do dia (horário de Brasília), sem repetir mesmo com pedidos simultâneos
  perform pg_advisory_xact_lock(hashtext(v_loja::text));
  select coalesce(max(numero), 0) + 1 into v_numero from public.pedidos
  where loja_id = v_loja
    and created_at >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo');

  insert into public.pedidos (loja_id, mesa_id, mesa_numero, numero, nome_cliente, observacao)
  values (v_loja, v_mesa.id, v_mesa.numero, v_numero,
          nullif(left(btrim(p_nome), 60), ''), nullif(left(btrim(p_observacao), 300), ''))
  returning id into v_pedido;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    v_qtd := (v_item->>'quantidade')::int;
    if v_qtd is null or v_qtd < 1 or v_qtd > 50 then raise exception 'Quantidade inválida.'; end if;
    select p.* into v_prato from public.pratos p
    where p.id = (v_item->>'prato_id')::uuid and p.loja_id = v_loja and p.ativo;
    if v_prato.id is null then raise exception 'Um dos pratos não está mais disponível. Revise o pedido.'; end if;
    v_obs := nullif(left(btrim(v_item->>'observacao'), 200), '');
    insert into public.itens_pedido (pedido_id, prato_id, nome, preco_unitario, quantidade, observacao)
    values (v_pedido, v_prato.id, v_prato.nome, v_prato.preco, v_qtd, v_obs);
    v_total := v_total + v_prato.preco * v_qtd;
  end loop;

  update public.pedidos set total = v_total where id = v_pedido;
  return jsonb_build_object('id', v_pedido, 'numero', v_numero, 'total', v_total);
end
$$;

-- Situação de um pedido, para o cliente acompanhar (o id é aleatório e só o celular de quem pediu tem)
create or replace function public.status_pedido(p_id uuid)
returns table (id uuid, numero int, status text, total numeric, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select p.id, p.numero, p.status, p.total, p.created_at from public.pedidos p where p.id = p_id
$$;

revoke all on function public.mesa_da_loja(text, text) from public;
revoke all on function public.criar_pedido(text, text, jsonb, text, text) from public;
revoke all on function public.status_pedido(uuid) from public;
grant execute on function public.mesa_da_loja(text, text) to anon, authenticated;
grant execute on function public.criar_pedido(text, text, jsonb, text, text) to anon, authenticated;
grant execute on function public.status_pedido(uuid) to anon, authenticated;

-- Tela da cozinha recebe os pedidos em tempo real (respeita as regras RLS acima)
alter publication supabase_realtime add table public.pedidos;
