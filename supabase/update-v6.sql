-- ============================================================
-- update-v6.sql  (aman dijalankan berulang; hanya menambah, tidak mengubah data lama)
-- Pesan WhatsApp sekretaris -> penandatangan:
--  * penanda "pesan sudah dikirim" per langkah penandatangan
--  * templat pesan (wa_sign_template) hanya dapat diubah Super Admin
-- Prasyarat: update-v4.sql sudah dijalankan.
-- ============================================================

alter table public.document_signers add column if not exists wa_sent_at timestamptz;
alter table public.document_signers add column if not exists wa_sent_by uuid references auth.users(id) on delete set null;

create or replace function public.mark_document_signer_sent(p_step uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if coalesce(public.current_role() in ('super_admin','admin','secretary'), false) is not true then
    raise exception 'Tidak berwenang';
  end if;
  update public.document_signers set wa_sent_at = now(), wa_sent_by = auth.uid() where id = p_step and status = 'pending';
end $$;
revoke all on function public.mark_document_signer_sent(uuid) from public, anon;
grant execute on function public.mark_document_signer_sent(uuid) to authenticated;

create or replace function public.app_settings_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := case when tg_op = 'DELETE' then old.key else new.key end;
begin
  if auth.uid() is not null and k in ('footer_height_cm', 'wa_country_code', 'wa_cc_template', 'wa_sign_template')
     and coalesce(public.current_role() = 'super_admin', false) = false then
    raise exception 'Pengaturan ini hanya dapat diubah oleh Super Admin';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists app_settings_guard_trg on public.app_settings;
create trigger app_settings_guard_trg before insert or update or delete on public.app_settings
  for each row execute function public.app_settings_guard();
