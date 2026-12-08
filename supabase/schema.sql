-- Everything is prefixed peter_ so it can share a Supabase project safely.
create table public.peter_members (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.peter_members enable row level security;
revoke all on public.peter_members from anon, authenticated;

create table public.peter_demos (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[A-Za-z0-9_-]{16,64}$'),
  data jsonb not null check (pg_column_size(data) < 250000),
  active boolean not null default true,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.peter_demos enable row level security;
revoke all on public.peter_demos from anon, authenticated;
grant select, insert, update on public.peter_demos to authenticated;

create function public.peter_is_member() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.peter_members where user_id = auth.uid()) $$;
revoke all on function public.peter_is_member() from public, anon;
grant execute on function public.peter_is_member() to authenticated;

create policy peter_demos_select on public.peter_demos for select to authenticated using (public.peter_is_member());
create policy peter_demos_insert on public.peter_demos for insert to authenticated with check (public.peter_is_member());
create policy peter_demos_update on public.peter_demos for update to authenticated using (public.peter_is_member()) with check (public.peter_is_member());

-- The only thing a visitor without a login can do: fetch one live demo by its unguessable slug.
create function public.peter_preview(p_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$ select data from public.peter_demos where slug = p_slug and active $$;
revoke all on function public.peter_preview(text) from public;
grant execute on function public.peter_preview(text) to anon, authenticated;
