-- ============================================================
-- update-v12-pedoman.sql — Pedoman Administrasi
-- Menambah: tabel guide_articles (metadata + isi), guide_bookmarks (favorit per pengguna),
--           bucket privat "guides" (PDF, maks. 20 MB), fungsi hak akses, dan RLS.
--   * Baca     : semua akun AKTIF (super_admin, admin, secretary, signer, viewer) -> hanya pedoman berstatus terbit.
--   * Kelola   : akun aktif super_admin, admin, secretary (tambah, ubah, unggah PDF, hapus, atur terbit).
--                Pedoman draf hanya terlihat oleh pengelola.
--   * Bookmark : tiap pengguna hanya melihat/mengubah miliknya.
-- Murni penambahan; tidak mengubah tabel/data/fungsi yang ada. Aman dijalankan berulang.
-- Prasyarat: schema.sql (profiles, current_role()).
-- ============================================================

create or replace function public.guide_can_read()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select status = 'active' from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.guide_can_manage()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select status = 'active' and role in ('super_admin','admin','secretary') from public.profiles where id = auth.uid()), false)
$$;
revoke all on function public.guide_can_read() from public, anon;
revoke all on function public.guide_can_manage() from public, anon;
grant execute on function public.guide_can_read() to authenticated;
grant execute on function public.guide_can_manage() to authenticated;

create table if not exists public.guide_articles (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('kesekretariatan','persuratan','keuangan','kegiatan','organisasi')),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  summary text,
  body text not null default '',
  pdf_path text,
  pdf_name text,
  pdf_size integer,
  published boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists guide_articles_cat_idx on public.guide_articles (category, sort_order, title);

create or replace function public.guide_articles_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then new.created_at := old.created_at; new.created_by := old.created_by; end if;
  return new;
end $$;
drop trigger if exists guide_articles_touch on public.guide_articles;
create trigger guide_articles_touch before insert or update on public.guide_articles
for each row execute function public.guide_articles_touch();

alter table public.guide_articles enable row level security;
drop policy if exists "guide read" on public.guide_articles;
create policy "guide read" on public.guide_articles for select to authenticated
using (public.guide_can_manage() or (public.guide_can_read() and published));
drop policy if exists "guide insert" on public.guide_articles;
create policy "guide insert" on public.guide_articles for insert to authenticated with check (public.guide_can_manage());
drop policy if exists "guide update" on public.guide_articles;
create policy "guide update" on public.guide_articles for update to authenticated
using (public.guide_can_manage()) with check (public.guide_can_manage());
drop policy if exists "guide delete" on public.guide_articles;
create policy "guide delete" on public.guide_articles for delete to authenticated using (public.guide_can_manage());

create table if not exists public.guide_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  article_id uuid not null references public.guide_articles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, article_id)
);
alter table public.guide_bookmarks enable row level security;
drop policy if exists "guide bookmarks own" on public.guide_bookmarks;
create policy "guide bookmarks own" on public.guide_bookmarks for all to authenticated
using (user_id = auth.uid() and public.guide_can_read())
with check (user_id = auth.uid() and public.guide_can_read());

-- Bucket privat untuk PDF pedoman (hanya PDF, maks. 20 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('guides', 'guides', false, 20971520, array['application/pdf'])
on conflict (id) do nothing;

drop policy if exists "guides files read" on storage.objects;
create policy "guides files read" on storage.objects for select to authenticated
using (bucket_id = 'guides' and public.guide_can_read()
       and (public.guide_can_manage() or exists (select 1 from public.guide_articles a where a.pdf_path = name and a.published)));
drop policy if exists "guides files insert" on storage.objects;
create policy "guides files insert" on storage.objects for insert to authenticated
with check (bucket_id = 'guides' and public.guide_can_manage());
drop policy if exists "guides files update" on storage.objects;
create policy "guides files update" on storage.objects for update to authenticated
using (bucket_id = 'guides' and public.guide_can_manage()) with check (bucket_id = 'guides' and public.guide_can_manage());
drop policy if exists "guides files delete" on storage.objects;
create policy "guides files delete" on storage.objects for delete to authenticated
using (bucket_id = 'guides' and public.guide_can_manage());
