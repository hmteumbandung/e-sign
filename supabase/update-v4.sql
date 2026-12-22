-- SISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG - Pembaruan v4
-- Jalankan di Supabase SQL Editor SETELAH workflow-setup.sql dan instansi-setup.sql.
-- ADITIF dan AMAN DIULANG: tidak menghapus/mengubah data yang sudah ada. Yang ditambahkan:
--   1. 20 jenis surat (kode 01-20)                      -> melonggarkan constraint + fungsi penomoran
--   2. Pengaturan khusus Super Admin                      -> tinggi footer default, WhatsApp tembusan (trigger penjaga)
--   3. Badan/Departemen hanya dikelola Super Admin                 -> kebijakan document_groups
--   4. Tembusan (cc_recipients, document_cc) + ACC        -> dokumen terkunci (tidak bisa diunduh) sampai semua tembusan ACC
--   5. Super Admin dapat mengubah nomor surat (termasuk yang sudah ditandatangani, wajib alasan, tercatat di audit)
-- Dokumen lama TIDAK punya baris tembusan, sehingga tidak terkunci.
-- Bila workflow-setup.sql atau instansi-setup.sql dijalankan ulang di kemudian hari, jalankan file ini lagi.

------------------------------------------------------------------
-- 1. Jenis surat: 20 jenis
------------------------------------------------------------------
alter table public.documents drop constraint if exists documents_letter_type_check;
alter table public.documents add constraint documents_letter_type_check
  check (letter_type is null or letter_type in ('01','02','03','04','05','06','07','08','09','10','11','12','13','14','15','16','17','18','19','20'));

create or replace function public._format_number(p_group uuid, p_type text, p_date date, p_no int) returns text
language plpgsql stable security definer set search_path = public as $$
declare g public.document_groups%rowtype; f text; pad int; abbr text;
  roman text[] := array['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
begin
  if p_group is not null then select * into g from public.document_groups where id = p_group; end if;
  f := coalesce(nullif(g.number_format, ''), public._setting('number_format', '{no}/HMTE/{bulan_romawi}/{tahun}'));
  pad := coalesce(nullif(public._setting('number_pad', '3'), '')::int, 3);
  abbr := case p_type
    when '01' then 'SK'   when '02' then 'Skep' when '03' then 'SR'   when '04' then 'SU'   when '05' then 'ST'
    when '06' then 'SM'   when '07' then 'SI'   when '08' then 'Spm'  when '09' then 'SP'   when '10' then 'SPem'
    when '11' then 'SPp'  when '12' then 'SPn'  when '13' then 'Sket' when '14' then 'SPg'  when '15' then 'SB'
    when '16' then 'SRT'  when '17' then 'Pro'  when '18' then 'LPJ'  when '19' then 'BA'   when '20' then 'Not'
    else '' end;
  f := replace(f, '{no}', lpad(p_no::text, pad, '0'));
  f := replace(f, '{bulan_romawi}', roman[extract(month from p_date)::int]);
  f := replace(f, '{bulan}', to_char(p_date, 'MM'));
  f := replace(f, '{tahun}', to_char(p_date, 'YYYY'));
  f := replace(f, '{kode}', coalesce(nullif(g.code, ''), 'UMUM'));
  f := replace(f, '{jenis}', coalesce(p_type, '00'));
  f := replace(f, '{singkatan}', abbr);
  return f;
end $$;
revoke all on function public._format_number(uuid, text, date, int) from public, anon, authenticated;

------------------------------------------------------------------
-- 2. Pengaturan khusus Super Admin
--    footer_height_cm : tinggi footer QR bawaan (cm)
--    wa_country_code  : kode negara untuk nomor WhatsApp tembusan (bawaan 62)
--    wa_cc_template   : templat pesan WhatsApp ke tembusan
------------------------------------------------------------------
insert into public.app_settings(key, value) values
  ('footer_height_cm', '2'),
  ('wa_country_code', '62'),
  ('wa_cc_template', '')
on conflict (key) do nothing;

create or replace function public.app_settings_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := case when tg_op = 'DELETE' then old.key else new.key end;
begin
  if auth.uid() is not null and k in ('footer_height_cm', 'wa_country_code', 'wa_cc_template')
     and coalesce(public.current_role() = 'super_admin', false) = false then
    raise exception 'Pengaturan ini hanya dapat diubah oleh Super Admin';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
drop trigger if exists app_settings_guard_trg on public.app_settings;
create trigger app_settings_guard_trg before insert or update or delete on public.app_settings
  for each row execute function public.app_settings_guard();

------------------------------------------------------------------
-- 3. Badan/Departemen (document_groups) hanya dikelola Super Admin; semua akun login tetap dapat membaca
------------------------------------------------------------------
drop policy if exists "staff manage groups" on public.document_groups;
drop policy if exists "superadmin manage groups" on public.document_groups;
create policy "superadmin manage groups" on public.document_groups for all to authenticated
  using (public.current_role() = 'super_admin') with check (public.current_role() = 'super_admin');

------------------------------------------------------------------
-- 4. Tembusan
------------------------------------------------------------------
create table if not exists public.cc_recipients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  position text check (position is null or length(position) <= 80),
  phone text check (phone is null or length(phone) <= 30),
  user_id uuid references auth.users(id) on delete set null,   -- akun yang berhak men-ACC (opsional)
  is_default boolean not null default false,                    -- otomatis menjadi tembusan di setiap dokumen baru
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index if not exists cc_recipients_user_key on public.cc_recipients(user_id) where user_id is not null;

create table if not exists public.document_cc (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  recipient_id uuid references public.cc_recipients(id) on delete set null,
  name text not null,
  position text,
  phone text,
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','approved')),
  approved_at timestamptz,
  approved_by uuid references auth.users(id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create unique index if not exists document_cc_doc_recipient_key on public.document_cc(document_id, recipient_id) where recipient_id is not null;
create index if not exists document_cc_doc_idx on public.document_cc(document_id);
create index if not exists document_cc_user_idx on public.document_cc(user_id) where status = 'pending';

alter table public.cc_recipients enable row level security;
alter table public.document_cc enable row level security;

drop policy if exists "staff read cc recipients" on public.cc_recipients;
drop policy if exists "superadmin manage cc recipients" on public.cc_recipients;
create policy "staff read cc recipients" on public.cc_recipients for select to authenticated
  using (public.current_role() in ('super_admin','admin','secretary'));
create policy "superadmin manage cc recipients" on public.cc_recipients for all to authenticated
  using (public.current_role() = 'super_admin') with check (public.current_role() = 'super_admin');

-- document_cc: dibaca staf/penandatangan dan penerima tembusan sendiri. Penulisan HANYA lewat fungsi di bawah.
drop policy if exists "read document cc" on public.document_cc;
create policy "read document cc" on public.document_cc for select to authenticated
  using (public.current_role() in ('super_admin','admin','secretary','signer') or user_id = auth.uid());

-- Dokumen terkunci = sudah terverifikasi (TTE) tetapi masih ada tembusan yang belum ACC
create or replace function public.document_cc_locked(p_doc uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.documents d where d.id = p_doc and d.status = 'verified')
     and exists (select 1 from public.document_cc c where c.document_id = p_doc and c.status <> 'approved')
$$;
revoke all on function public.document_cc_locked(uuid) from public;
grant execute on function public.document_cc_locked(uuid) to anon, authenticated;

-- Tembusan bawaan otomatis dipasang pada dokumen BARU (dokumen lama tidak disentuh)
create or replace function public.documents_default_cc() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.document_cc(document_id, recipient_id, name, position, phone, user_id)
  select new.id, r.id, r.name, r.position, r.phone, r.user_id from public.cc_recipients r where r.is_default and r.active
  on conflict do nothing;
  return new;
end $$;
drop trigger if exists documents_default_cc_trg on public.documents;
create trigger documents_default_cc_trg after insert on public.documents
  for each row execute function public.documents_default_cc();

-- Atur tembusan dokumen. Yang sudah ACC tidak dapat dihapus. Dokumen terverifikasi: hanya admin / super admin.
create or replace function public.set_document_cc(p_doc uuid, p_recipients uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare d public.documents%rowtype; r text := public.current_role(); rec uuid[] := coalesce(p_recipients, '{}');
begin
  if auth.uid() is null or coalesce(r in ('super_admin','admin','secretary'), false) = false then
    raise exception 'Hanya admin atau sekretaris yang dapat mengatur tembusan';
  end if;
  select * into d from public.documents where id = p_doc for update;
  if not found then raise exception 'Dokumen tidak ditemukan'; end if;
  if d.status = 'revoked' then raise exception 'Dokumen yang dicabut tidak dapat diubah'; end if;
  if d.status = 'verified' and r = 'secretary' then raise exception 'Tembusan dokumen terverifikasi hanya dapat diubah oleh admin'; end if;

  delete from public.document_cc
   where document_id = p_doc and status = 'pending'
     and coalesce(recipient_id = any(rec), false) = false;
  insert into public.document_cc(document_id, recipient_id, name, position, phone, user_id)
  select p_doc, c.id, c.name, c.position, c.phone, c.user_id from public.cc_recipients c where c.id = any(rec) and c.active
  on conflict do nothing;

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'document.cc', 'document', p_doc,
    jsonb_build_object('document_number', d.document_number, 'count', (select count(*) from public.document_cc where document_id = p_doc)));
end $$;

-- ACC tembusan: penerima yang bersangkutan (akun terhubung) atau admin / super admin atas namanya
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
    update public.document_cc set status = 'approved', approved_at = now(), approved_by = uid, note = nullif(btrim(coalesce(p_note, '')), '') where id = p_cc;
    insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
    values (uid, 'document.cc_approve', 'document', d.id,
      jsonb_build_object('document_number', d.document_number, 'cc_name', c.name, 'on_behalf', c.user_id is distinct from uid, 'note', nullif(btrim(coalesce(p_note, '')), '')));
  end if;
  select count(*) into left_n from public.document_cc where document_id = d.id and status <> 'approved';
  return jsonb_build_object('all_approved', left_n = 0, 'remaining', left_n);
end $$;

revoke all on function public.set_document_cc(uuid, uuid[]), public.approve_document_cc(uuid, text) from public, anon;
grant execute on function public.set_document_cc(uuid, uuid[]), public.approve_document_cc(uuid, text) to authenticated;

-- Storage: penerima tembusan boleh MEMBACA (pratinjau) PDF dokumen terverifikasi miliknya; publik tidak boleh membaca dokumen terkunci
drop policy if exists "cc recipients read documents" on storage.objects;
create policy "cc recipients read documents" on storage.objects for select to authenticated
using (bucket_id = 'documents' and exists (
  select 1 from public.document_cc c join public.documents d on d.id = c.document_id
  where c.user_id = auth.uid() and d.status = 'verified' and d.file_path = storage.objects.name
));

drop policy if exists "public read verified documents" on storage.objects;
create policy "public read verified documents" on storage.objects for select to anon, authenticated
using (bucket_id = 'documents' and exists (
  select 1 from public.documents d
  where d.public_access and d.status = 'verified' and d.file_path = storage.objects.name and not public.document_cc_locked(d.id)
));

-- Verifikasi publik: unduhan/pratinjau dimatikan selama menunggu ACC tembusan (keluaran lama tetap, ditambah cc_*)
create or replace function public.verify_document(p_key text, p_method text default 'manual')
returns jsonb language plpgsql security definer set search_path = public as $$
declare k text := btrim(coalesce(p_key, '')); d public.documents%rowtype; sg jsonb; m text; lk boolean; cc_t int; cc_a int;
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
  lk := public.document_cc_locked(d.id);
  insert into public.verification_logs(document_id, method) values (d.id, m);

  return jsonb_build_object(
    'found', true, 'document_number', d.document_number, 'title', d.title, 'status', d.status,
    'issued_at', d.issued_at, 'signed_at', d.signed_at,
    'revoked_reason', case when d.status = 'revoked' then d.revoked_reason end, 'revoked_at', d.revoked_at,
    'sha256', d.sha256, 'original_sha256', d.original_sha256,
    'verification_id', d.verification_id, 'short_code', d.short_code, 'signers', sg,
    'cc_total', cc_t, 'cc_approved', cc_a, 'cc_pending', lk,
    'downloadable', (d.public_access and d.status = 'verified' and d.file_path is not null and not lk),
    'file_path', case when d.public_access and d.status = 'verified' and not lk then d.file_path end);
end $$;
revoke all on function public.verify_document(text, text) from public;
grant execute on function public.verify_document(text, text) to anon, authenticated;

------------------------------------------------------------------
-- 5. Super Admin: ubah nomor surat (juga untuk dokumen terverifikasi). Wajib alasan; tercatat di Riwayat Aktivitas.
--    Catatan: nomor pada isi PDF yang sudah ditandatangani tidak ikut berubah.
------------------------------------------------------------------
create or replace function public.admin_update_document_number(p_doc uuid, p_number text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare d public.documents%rowtype; n text := btrim(coalesce(p_number, ''));
begin
  if auth.uid() is null or coalesce(public.current_role() = 'super_admin', false) = false then
    raise exception 'Hanya Super Admin yang dapat mengubah nomor surat';
  end if;
  if length(n) < 1 or length(n) > 80 then raise exception 'Nomor surat 1-80 karakter'; end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then raise exception 'Alasan perubahan nomor wajib diisi'; end if;
  select * into d from public.documents where id = p_doc for update;
  if not found then raise exception 'Dokumen tidak ditemukan'; end if;
  if d.document_number = n then return; end if;

  perform set_config('app.workflow', 'on', true);
  update public.documents set document_number = n where id = p_doc;
  perform set_config('app.workflow', '', true);

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'document.number_edit', 'document', p_doc,
    jsonb_build_object('document_number', n, 'old_number', d.document_number, 'status', d.status, 'reason', btrim(p_reason), 'verification_id', d.verification_id));
end $$;
revoke all on function public.admin_update_document_number(uuid, text, text) from public, anon;
grant execute on function public.admin_update_document_number(uuid, text, text) to authenticated;
