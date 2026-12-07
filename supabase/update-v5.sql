-- ============================================================
-- update-v5.sql  (aman dijalankan berulang; hanya menambah, tidak mengubah data lama)
-- 1) Verifikasi publik menampilkan daftar tembusan + status ACC (tanpa nomor HP)
-- 2) Penanda "pesan WhatsApp sudah dikirim" per tembusan
-- Prasyarat: update-v4.sql sudah dijalankan.
-- ============================================================

alter table public.document_cc add column if not exists wa_sent_at timestamptz;
alter table public.document_cc add column if not exists wa_sent_by uuid references auth.users(id) on delete set null;

create or replace function public.mark_document_cc_sent(p_cc uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  if coalesce(public.current_role() in ('super_admin','admin','secretary'), false) is not true then
    raise exception 'Tidak berwenang';
  end if;
  update public.document_cc set wa_sent_at = now(), wa_sent_by = auth.uid() where id = p_cc and status <> 'approved';
end $$;
revoke all on function public.mark_document_cc_sent(uuid) from public, anon;
grant execute on function public.mark_document_cc_sent(uuid) to authenticated;

create or replace function public.verify_document(p_key text, p_method text default 'manual')
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := btrim(coalesce(p_key, '')); d public.documents%rowtype; sg jsonb; m text; lk boolean; cc_t int; cc_a int; ccl jsonb;
begin
  m := case when p_method in ('qr','manual','kamera','unggah') then p_method else 'manual' end;
  if k ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select * into d from public.documents where verification_id = k::uuid;
  elsif k ~* '^[0-9a-f]{10}$' then
    if (select count(*) from public.documents where short_code = upper(k)) > 1 then
      return jsonb_build_object('found', false, 'ambiguous', true);
    end if;
    select * into d from public.documents where short_code = upper(k);
  else
    return jsonb_build_object('found', false);
  end if;
  if not found then return jsonb_build_object('found', false); end if;

  select coalesce(jsonb_agg(jsonb_build_object('step', step, 'name', signer_name, 'position', signer_position, 'status', status, 'signed_at', signed_at) order by step), '[]'::jsonb)
    into sg from public.document_signers where document_id = d.id;
  select count(*), count(*) filter (where status = 'approved') into cc_t, cc_a from public.document_cc where document_id = d.id;
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'position', "position", 'status', status, 'approved_at', approved_at) order by created_at, name), '[]'::jsonb)
    into ccl from public.document_cc where document_id = d.id;
  lk := public.document_cc_locked(d.id);
  insert into public.verification_logs(document_id, method) values (d.id, m);

  return jsonb_build_object(
    'found', true, 'document_number', d.document_number, 'title', d.title, 'status', d.status,
    'issued_at', d.issued_at, 'signed_at', d.signed_at,
    'revoked_reason', case when d.status = 'revoked' then d.revoked_reason end, 'revoked_at', d.revoked_at,
    'sha256', d.sha256, 'original_sha256', d.original_sha256,
    'verification_id', d.verification_id, 'short_code', d.short_code, 'signers', sg,
    'cc_total', cc_t, 'cc_approved', cc_a, 'cc_pending', lk, 'cc', ccl,
    'downloadable', (d.public_access and d.status = 'verified' and d.file_path is not null and not lk),
    'file_path', case when d.public_access and d.status = 'verified' and not lk then d.file_path end);
end $$;
revoke all on function public.verify_document(text, text) from public;
grant execute on function public.verify_document(text, text) to anon, authenticated;
