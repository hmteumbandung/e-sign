-- v12.88: tamu dan akun belum aktif juga mengikuti sakelar pergantian tema. Aman dijalankan ulang; tidak mengubah tabel atau data.
drop policy if exists "anon read theme setting" on public.app_settings;
create policy "anon read theme setting" on public.app_settings for select to anon using (key = 'theme_switch');

do $$ begin
  if exists (select 1 from pg_policies where schemaname = 'public' and policyname = 'active only read settings') then
    alter policy "active only read settings" on public.app_settings using (public.is_active_user() or key in ('sidebar_menu', 'panduan_hidden', 'theme_switch'));
  end if;
end $$;
