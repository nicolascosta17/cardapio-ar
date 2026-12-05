-- REGISTRO: este esquema já estava aplicado no banco "cardapio-ar" (lqychiytrudrqroeljan),
-- mas não estava salvo no repositório. Copiado do banco em 2026-12-05 para servir de backup.
-- Ele substitui as regras "só admins" da migration inicial por regras por loja.

create table public.lojas (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  slug text not null unique check (
    slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    and length(slug) between 3 and 40
    and slug <> all (array['admin','assets','api','login','www','app','static'])
  ),
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.lojas enable row level security;

create table public.loja_membros (
  loja_id uuid not null references public.lojas(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (loja_id, user_id)
);
create index loja_membros_user_idx on public.loja_membros (user_id);
alter table public.loja_membros enable row level security;

alter table public.pratos add column loja_id uuid not null references public.lojas(id) on delete cascade;
create index pratos_loja_idx on public.pratos (loja_id, ativo, categoria, ordem);

create or replace function privado.eh_super_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
$$;
create or replace function privado.eh_membro(p_loja uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.loja_membros where loja_id = p_loja and user_id = (select auth.uid()))
$$;

-- Lojas
create policy "publico ve lojas ativas" on public.lojas for select to anon, authenticated
  using (ativo or (select privado.eh_super_admin()) or (select privado.eh_membro(lojas.id)));
create policy "super admin cria lojas" on public.lojas for insert to authenticated
  with check ((select privado.eh_super_admin()));
create policy "super admin edita lojas" on public.lojas for update to authenticated
  using ((select privado.eh_super_admin())) with check ((select privado.eh_super_admin()));
create policy "super admin apaga lojas" on public.lojas for delete to authenticated
  using ((select privado.eh_super_admin()));

-- Membros
create policy "ve proprio vinculo ou super admin" on public.loja_membros for select to authenticated
  using (user_id = (select auth.uid()) or (select privado.eh_super_admin()));
create policy "super admin gerencia membros" on public.loja_membros for all to authenticated
  using ((select privado.eh_super_admin())) with check ((select privado.eh_super_admin()));

-- Pratos: as regras "admins ..." da migration inicial foram trocadas por estas
drop policy if exists "todos veem pratos ativos" on public.pratos;
drop policy if exists "admins inserem pratos" on public.pratos;
drop policy if exists "admins editam pratos" on public.pratos;
drop policy if exists "admins apagam pratos" on public.pratos;
create policy "publico ve pratos ativos de lojas ativas" on public.pratos for select to anon, authenticated
  using ((ativo and exists (select 1 from public.lojas l where l.id = pratos.loja_id and l.ativo))
         or (select privado.eh_super_admin()) or privado.eh_membro(loja_id));
create policy "gestores inserem pratos" on public.pratos for insert to authenticated
  with check ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));
create policy "gestores editam pratos" on public.pratos for update to authenticated
  using ((select privado.eh_super_admin()) or privado.eh_membro(loja_id))
  with check ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));
create policy "gestores apagam pratos" on public.pratos for delete to authenticated
  using ((select privado.eh_super_admin()) or privado.eh_membro(loja_id));

-- Arquivos: cada loja só mexe na própria pasta (primeira parte do caminho = id da loja)
drop policy if exists "admins enviam arquivos" on storage.objects;
drop policy if exists "admins leem arquivos" on storage.objects;
drop policy if exists "admins atualizam arquivos" on storage.objects;
drop policy if exists "admins apagam arquivos" on storage.objects;
create policy "gestores enviam arquivos" on storage.objects for insert to authenticated
  with check (bucket_id = 'cardapio' and ((select privado.eh_super_admin()) or privado.eh_membro(((storage.foldername(name))[1])::uuid)));
create policy "gestores leem arquivos" on storage.objects for select to authenticated
  using (bucket_id = 'cardapio' and ((select privado.eh_super_admin()) or privado.eh_membro(((storage.foldername(name))[1])::uuid)));
create policy "gestores atualizam arquivos" on storage.objects for update to authenticated
  using (bucket_id = 'cardapio' and ((select privado.eh_super_admin()) or privado.eh_membro(((storage.foldername(name))[1])::uuid)))
  with check (bucket_id = 'cardapio' and ((select privado.eh_super_admin()) or privado.eh_membro(((storage.foldername(name))[1])::uuid)));
create policy "gestores apagam arquivos" on storage.objects for delete to authenticated
  using (bucket_id = 'cardapio' and ((select privado.eh_super_admin()) or privado.eh_membro(((storage.foldername(name))[1])::uuid)));
