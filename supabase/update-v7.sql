-- ============================================================
-- update-v7.sql  (aman dijalankan berulang; tidak mengubah data lama)
-- Tembusan dapat MENOLAK / meminta revisi dengan catatan, dan admin dapat membuka kembali.
-- Prasyarat: update-v4.sql sudah dijalankan.
-- ============================================================

alter table public.document_cc add column if not exists rejected_at timestamptz;
alter table public.document_cc drop constraint if exists document_cc_status_check;
alter table public.document_cc add constraint document_cc_status_check check (status in ('pending','approved','rejected'));

-- Tembusan menolak / meminta revisi (penerima yang bersangkutan, atau admin atas namanya). Dokumen tetap terkunci.
create or replace function public.reject_document_cc(p_cc uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.document_cc%rowtype; d public.documents%rowtype; uid uuid := auth.uid(); r text := public.current_role(); why text := btrim(coalesce(p_reason, ''));
begin
  if uid is null then raise exception 'Belum login'; end if;
  if length(why) < 3 then raise exception 'Alasan penolakan wajib diisi (min. 3 karakter)'; end if;
  select * into c from public.document_cc where id = p_cc for update;
  if not found then raise exception 'Data tembusan tidak ditemukan'; end if;
  select * into d from public.documents where id = c.document_id;
  if not (c.user_id = uid or coalesce(r in ('super_admin','admin'), false)) then raise exception 'Anda tidak berwenang menolak tembusan ini'; end if;
  if d.status <> 'verified' then raise exception 'Dokumen belum selesai ditandatangani'; end if;
  if c.status = 'approved' then raise exception 'Tembusan ini sudah di-ACC'; end if;
  update public.document_cc set status = 'rejected', rejected_at = now(), approved_at = null, approved_by = null, note = why where id = p_cc;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (uid, 'document.cc_reject', 'document', d.id,
    jsonb_build_object('document_number', d.document_number, 'cc_name', c.name, 'on_behalf', c.user_id is distinct from uid, 'note', why));
end $$;

-- Admin / sekretaris membuka kembali tembusan yang menolak (mis. setelah klarifikasi) agar kembali menunggu ACC.
create or replace function public.reopen_document_cc(p_cc uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.document_cc%rowtype; d public.documents%rowtype; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Belum login'; end if;
  if coalesce(public.current_role() in ('super_admin','admin','secretary'), false) is not true then raise exception 'Tidak berwenang'; end if;
  select * into c from public.document_cc where id = p_cc for update;
  if not found then raise exception 'Data tembusan tidak ditemukan'; end if;
  if c.status <> 'rejected' then return; end if;
  select * into d from public.documents where id = c.document_id;
  update public.document_cc set status = 'pending', rejected_at = null, wa_sent_at = null where id = p_cc;
  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (uid, 'document.cc_reopen', 'document', d.id, jsonb_build_object('document_number', d.document_number, 'cc_name', c.name));
end $$;

revoke all on function public.reject_document_cc(uuid, text), public.reopen_document_cc(uuid) from public, anon;
grant execute on function public.reject_document_cc(uuid, text), public.reopen_document_cc(uuid) to authenticated;

-- ACC setelah sebelumnya menolak: hapus tanda penolakan
create or replace function public.approve_document_cc(p_cc uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.document_cc%rowtype; d public.documents%rowtype; uid uuid := auth.uid(); r text := public.current_role(); by_admin boolean; left_n int;
begin
  if uid is null then raise exception 'Belum login'; end if;
  select * into c from public.document_cc where id = p_cc for update;
  if not found then raise exception 'Data tembusan tidak ditemukan'; end if;
  select * into d from public.documents where id = c.document_id;
  by_admin := coalesce(r in ('super_admin','admin'), false);
  if not (c.user_id = uid or by_admin) then raise exception 'Anda tidak berwenang meng-ACC tembusan ini'; end if;
  if d.status <> 'verified' then raise exception 'Dokumen belum selesai ditandatangani, belum dapat di-ACC'; end if;
  if c.status <> 'approved' then
    update public.document_cc set status = 'approved', approved_at = now(), approved_by = uid, rejected_at = null, note = nullif(btrim(coalesce(p_note, '')), '') where id = p_cc;
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (uid, 'document.cc_approve', 'document', d.id,
      jsonb_build_object('document_number', d.document_number, 'cc_name', c.name, 'on_behalf', c.user_id is distinct from uid, 'note', nullif(btrim(coalesce(p_note, '')), '')));
  end if;
  select count(*) into left_n from public.document_cc where document_id = d.id and status <> 'approved';
  return jsonb_build_object('all_approved', left_n = 0, 'remaining', left_n);
end $$;
revoke all on function public.approve_document_cc(uuid, text) from public, anon;
grant execute on function public.approve_document_cc(uuid, text) to authenticated;
