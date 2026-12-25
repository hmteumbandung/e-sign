-- ============================================================
-- update-v11.sql  (v11.5; aman dijalankan berulang; tidak mengubah data lama)
-- Tolak / minta revisi lewat WhatsApp.
--  * Penerima pesan WhatsApp (penandatangan / tembusan) dapat menolak lewat tautan di pesan
--    atau membalas "TOLAK: alasan" ke nomor WhatsApp sekretaris.
--  * Sekretaris / admin mencatat balasan itu ke aplikasi atas nama penerima
--    (fungsi di bawah; tercatat di Riwayat Aktivitas dengan channel = whatsapp).
--  * Pengaturan baru wa_admin_phone: nomor WhatsApp sekretaris/admin penerima balasan (Super Admin).
-- Prasyarat: workflow-setup.sql, update-v4.sql dan update-v7.sql sudah dijalankan.
-- ============================================================

insert into public.app_settings(key, value) values ('wa_admin_phone', '')
on conflict (key) do nothing;

-- Pengaturan baru hanya dapat diubah Super Admin (menggantikan fungsi pelindung dari update-v8.sql).
create or replace function public.app_settings_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := case when tg_op = 'DELETE' then old.key else new.key end;
begin
  if auth.uid() is not null
     and k in ('footer_height_cm', 'footer_width_cm', 'footer_text', 'footer_font_pt', 'footer_qr_logo', 'footer_qr_logo_pct', 'cert_qr_cm', 'sidebar_menu', 'sidebar_guest', 'sekdep_map', 'periods', 'sig_methods', 'wa_country_code', 'wa_cc_template', 'wa_sign_template', 'wa_admin_phone')
     and coalesce(public.current_role() = 'super_admin', false) = false then
    raise exception 'Pengaturan ini hanya dapat diubah oleh Super Admin';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists app_settings_guard_trg on public.app_settings;
create trigger app_settings_guard_trg before insert or update or delete on public.app_settings
  for each row execute function public.app_settings_guard();

-- Penandatangan menolak lewat WhatsApp: sekretaris/admin mencatat balasannya.
-- Efek sama dengan reject_document (dokumen -> 'rejected', alasan tersimpan), tetapi boleh dilakukan sekretaris.
create or replace function public.reject_document_via_wa(p_doc uuid, p_step uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare d public.documents%rowtype; s public.document_signers%rowtype; uid uuid := auth.uid(); why text := btrim(coalesce(p_reason, ''));
begin
  if uid is null then raise exception 'Belum login'; end if;
  if coalesce(public.current_role() in ('super_admin','admin','secretary'), false) = false then
    raise exception 'Hanya admin atau sekretaris yang dapat mencatat penolakan dari WhatsApp';
  end if;
  if length(why) < 3 then raise exception 'Catatan penolakan wajib diisi (min. 3 karakter)'; end if;
  select * into d from public.documents where id = p_doc for update;
  if not found then raise exception 'Dokumen tidak ditemukan'; end if;
  if d.status <> 'pending' then raise exception 'Hanya dokumen yang menunggu tanda tangan yang dapat ditolak'; end if;
  select * into s from public.document_signers where id = p_step and document_id = p_doc and status = 'pending' for update;
  if not found then raise exception 'Penandatangan tersebut tidak sedang menunggu tanda tangan'; end if;

  update public.document_signers set status = 'rejected', note = why, signed_at = now() where id = s.id;
  perform set_config('app.workflow', 'on', true);
  update public.documents set status = 'rejected', reject_reason = why, rejected_by = uid, rejected_at = now() where id = p_doc;
  perform set_config('app.workflow', '', true);
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (uid, 'document.reject', 'document', p_doc,
    jsonb_build_object('document_number', d.document_number, 'step', s.step, 'signer', s.signer_name, 'reason', why, 'channel', 'whatsapp', 'on_behalf', true));
end $$;

-- Tembusan menolak / minta revisi lewat WhatsApp: sekretaris/admin mencatat balasannya.
create or replace function public.reject_document_cc_via_wa(p_cc uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.document_cc%rowtype; d public.documents%rowtype; uid uuid := auth.uid(); why text := btrim(coalesce(p_reason, ''));
begin
  if uid is null then raise exception 'Belum login'; end if;
  if coalesce(public.current_role() in ('super_admin','admin','secretary'), false) = false then
    raise exception 'Hanya admin atau sekretaris yang dapat mencatat penolakan dari WhatsApp';
  end if;
  if length(why) < 3 then raise exception 'Alasan penolakan wajib diisi (min. 3 karakter)'; end if;
  select * into c from public.document_cc where id = p_cc for update;
  if not found then raise exception 'Data tembusan tidak ditemukan'; end if;
  select * into d from public.documents where id = c.document_id;
  if d.status <> 'verified' then raise exception 'Dokumen belum selesai ditandatangani'; end if;
  if c.status = 'approved' then raise exception 'Tembusan ini sudah di-ACC'; end if;
  update public.document_cc set status = 'rejected', rejected_at = now(), approved_at = null, approved_by = null, note = why where id = p_cc;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (uid, 'document.cc_reject', 'document', d.id,
    jsonb_build_object('document_number', d.document_number, 'cc_name', c.name, 'on_behalf', true, 'channel', 'whatsapp', 'note', why));
end $$;

revoke all on function public.reject_document_via_wa(uuid, uuid, text), public.reject_document_cc_via_wa(uuid, text) from public, anon;
grant execute on function public.reject_document_via_wa(uuid, uuid, text), public.reject_document_cc_via_wa(uuid, text) to authenticated;
