-- ============================================================
-- Menu sidebar untuk tamu (belum login) - pengaturan Super Admin
-- Aman diulang; tidak mengubah data yang ada.
--  * Baris pengaturan baru: sidebar_guest (kosong = semua menu tampil).
--  * Pengunjung yang belum login hanya boleh MEMBACA baris sidebar_guest
--    (tidak ada pengaturan lain yang terbuka untuk publik).
-- Prasyarat: tabel app_settings sudah ada (workflow-setup.sql).
-- ============================================================
insert into public.app_settings(key, value) values ('sidebar_guest', '')
on conflict (key) do nothing;

grant select on public.app_settings to anon;
drop policy if exists "anon read guest sidebar" on public.app_settings;
create policy "anon read guest sidebar" on public.app_settings
  for select to anon using (key = 'sidebar_guest');
