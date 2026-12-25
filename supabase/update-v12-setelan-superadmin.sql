-- ============================================================
-- update-v12-setelan-superadmin.sql — SELURUH pengaturan hanya dapat diubah Super Admin.
-- Sebelumnya admin masih dapat mengubah format nomor, pengingat, dll. dan sekretaris teks footer.
-- Yang berubah hanya aturan tulis tabel app_settings (pembacaan tetap untuk semua pengguna):
--  * trigger app_settings_guard: semua kunci pengaturan hanya boleh ditulis Super Admin;
--  * kebijakan RLS tulis diganti: hanya super_admin.
-- Data pengaturan yang ada tidak diubah. Aman dijalankan berulang.
-- ============================================================
create or replace function public.app_settings_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and coalesce(public.current_role() = 'super_admin', false) = false then
    raise exception 'Pengaturan hanya dapat diubah oleh Super Admin';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists app_settings_guard_trg on public.app_settings;
create trigger app_settings_guard_trg before insert or update or delete on public.app_settings
  for each row execute function public.app_settings_guard();

drop policy if exists "staff insert footer setting" on public.app_settings;
drop policy if exists "staff update footer setting" on public.app_settings;
drop policy if exists "admin manage settings" on public.app_settings;
drop policy if exists "super admin manage settings" on public.app_settings;
create policy "super admin manage settings" on public.app_settings for all to authenticated
  using (public.current_role() = 'super_admin') with check (public.current_role() = 'super_admin');
