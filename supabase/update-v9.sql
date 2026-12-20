-- ============================================================
-- update-v9.sql  — Template Surat (berkas .docx)
-- Menambah: tabel letter_templates + bucket penyimpanan "templates" + kebijakan akses.
--   * Semua pengguna aktif (super admin, admin, sekretaris, penandatangan) dapat melihat & mengunduh template.
--   * Hanya Super Admin yang dapat menambah, mengganti file, mengubah, menonaktifkan, dan menghapus.
-- Murni penambahan: tidak mengubah/menghapus tabel, data, atau fungsi yang sudah ada. Aman dijalankan berulang.
-- ============================================================

create table if not exists public.letter_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  letter_type text check (letter_type is null or letter_type in ('01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17','18','19','20')),
  description text,
  file_path text not null,
  file_name text not null,
  file_size integer,
  version integer not null default 1,
  active boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists letter_templates_type_idx on public.letter_templates (letter_type);

alter table public.letter_templates enable row level security;

drop policy if exists "templates read" on public.letter_templates;
create policy "templates read" on public.letter_templates for select to authenticated
using (
  public.current_role() = 'super_admin'
  or (active and public.current_role() in ('admin','secretary','signer'))
);

drop policy if exists "templates insert super admin" on public.letter_templates;
create policy "templates insert super admin" on public.letter_templates for insert to authenticated
with check (public.current_role() = 'super_admin');

drop policy if exists "templates update super admin" on public.letter_templates;
create policy "templates update super admin" on public.letter_templates for update to authenticated
using (public.current_role() = 'super_admin') with check (public.current_role() = 'super_admin');

drop policy if exists "templates delete super admin" on public.letter_templates;
create policy "templates delete super admin" on public.letter_templates for delete to authenticated
using (public.current_role() = 'super_admin');

-- Bucket privat khusus berkas template (.docx, maks. 5 MB)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('templates', 'templates', false, 5242880, array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

drop policy if exists "templates files read" on storage.objects;
create policy "templates files read" on storage.objects for select to authenticated
using (bucket_id = 'templates' and public.current_role() in ('super_admin','admin','secretary','signer'));

drop policy if exists "templates files insert" on storage.objects;
create policy "templates files insert" on storage.objects for insert to authenticated
with check (bucket_id = 'templates' and public.current_role() = 'super_admin');

drop policy if exists "templates files update" on storage.objects;
create policy "templates files update" on storage.objects for update to authenticated
using (bucket_id = 'templates' and public.current_role() = 'super_admin')
with check (bucket_id = 'templates' and public.current_role() = 'super_admin');

drop policy if exists "templates files delete" on storage.objects;
create policy "templates files delete" on storage.objects for delete to authenticated
using (bucket_id = 'templates' and public.current_role() = 'super_admin');
