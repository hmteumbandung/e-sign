-- ============================================================
-- update-v8.sql  (aman dijalankan berulang; hanya mengganti fungsi pelindung pengaturan)
-- Opsional (pengaturan footer tetap tersimpan tanpa file ini), tetapi disarankan agar:
--  * footer_font_pt  (ukuran huruf teks footer)
--  * footer_qr_logo  (logo di tengah QR)
-- hanya dapat diubah Super Admin, sama seperti footer_height_cm.
-- Tidak mengubah tabel/data. Prasyarat: update-v6.sql sudah dijalankan.
-- ============================================================

create or replace function public.app_settings_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := case when tg_op = 'DELETE' then old.key else new.key end;
begin
  if auth.uid() is not null
     and k in ('footer_height_cm', 'footer_width_cm', 'footer_text', 'footer_font_pt', 'footer_qr_logo', 'footer_qr_logo_pct', 'cert_qr_cm', 'sidebar_menu', 'sidebar_guest', 'sekdep_map', 'periods', 'sig_methods', 'wa_country_code', 'wa_cc_template', 'wa_sign_template')
     and coalesce(public.current_role() = 'super_admin', false) = false then
    raise exception 'Pengaturan ini hanya dapat diubah oleh Super Admin';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists app_settings_guard_trg on public.app_settings;
create trigger app_settings_guard_trg before insert or update or delete on public.app_settings
  for each row execute function public.app_settings_guard();
