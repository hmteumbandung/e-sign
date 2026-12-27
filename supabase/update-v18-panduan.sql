-- Agar tamu dan akun belum aktif juga mengikuti pengaturan tampil/sembunyi Panduan Pengguna. Aman diulang.
drop policy if exists "anon read panduan setting" on public.app_settings;
create policy "anon read panduan setting" on public.app_settings for select to anon using (key = 'panduan_hidden');

do $$ begin
  if exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'active only read settings') then
    alter policy "active only read settings" on public.app_settings using (public.is_active_user() or key in ('sidebar_menu', 'panduan_hidden'));
  end if;
end $$;
