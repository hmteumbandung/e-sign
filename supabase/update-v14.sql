-- Sakelar pemberitahuan WhatsApp (wa_auto) hanya boleh diubah Super Admin. Jalankan sekali.
create or replace function public.app_settings_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := case when tg_op = 'DELETE' then old.key else new.key end;
begin
  if auth.uid() is not null
     and k in ('footer_height_cm', 'footer_font_pt', 'footer_qr_logo', 'footer_qr_logo_pct', 'cert_qr_cm', 'sidebar_menu', 'wa_country_code', 'wa_cc_template', 'wa_sign_template', 'wa_admin_phone', 'wa_auto')
     and coalesce(public.current_role() = 'super_admin', false) = false then
    raise exception 'Pengaturan ini hanya dapat diubah oleh Super Admin';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
