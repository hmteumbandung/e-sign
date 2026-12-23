-- ============================================================
-- Sekretaris (akun aktif) boleh menghapus permanen surat
-- Aman diulang; tidak mengubah data yang ada.
-- Yang berubah hanya aturan penghapusan:
--  * delete_document(): kini juga untuk role secretary yang berstatus aktif.
--    Alasan tetap wajib untuk dokumen terverifikasi/dicabut dan tercatat di audit.
--  * trigger documents_no_delete_signed(): sekretaris aktif tidak diblokir.
--  * storage: sekretaris boleh menghapus file di bucket "documents" HANYA bila
--    file itu sudah tidak dipakai dokumen mana pun (yatim setelah baris dihapus).
-- Prasyarat: workflow-setup.sql dan update-v15.sql sudah dijalankan.
-- ============================================================
create or replace function public.can_purge_documents()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select (role in ('super_admin','admin')) or (role = 'secretary' and status = 'active')
                   from public.profiles where id = auth.uid()), false)
$$;

create or replace function public.delete_document(p_id uuid, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d public.documents%rowtype; extra text[];
begin
  if auth.uid() is null or not public.can_purge_documents() then
    raise exception 'Hanya admin atau sekretaris aktif yang dapat menghapus dokumen';
  end if;
  select * into d from public.documents where id = p_id;
  if not found then raise exception 'Dokumen tidak ditemukan'; end if;
  if d.status in ('verified','revoked') and coalesce(btrim(p_reason), '') = '' then raise exception 'Alasan penghapusan wajib diisi'; end if;
  select coalesce(array_agg(file_path), '{}') into extra from public.document_signers where document_id = p_id and file_path is not null;
  perform set_config('app.delete_reason', coalesce(btrim(p_reason), ''), true);
  delete from public.documents where id = p_id;
  perform set_config('app.delete_reason', '', true);
  return jsonb_build_object('file_path', d.file_path, 'original_file_path', d.original_file_path, 'extra_paths', to_jsonb(extra));
end $$;
revoke all on function public.delete_document(uuid, text) from public, anon;
grant execute on function public.delete_document(uuid, text) to authenticated;
revoke all on function public.can_purge_documents() from public, anon;
grant execute on function public.can_purge_documents() to authenticated;

create or replace function public.documents_no_delete_signed()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and old.status in ('verified','revoked') and not public.can_purge_documents() then
    raise exception 'Dokumen berstatus % hanya dapat dihapus oleh admin atau sekretaris. Gunakan pencabutan untuk membatalkan.', old.status;
  end if;
  return old;
end $$;

-- File yatim (tidak dipakai dokumen mana pun) boleh dibersihkan sekretaris setelah surat dihapus.
drop policy if exists "secretary delete orphan document files" on storage.objects;
create policy "secretary delete orphan document files" on storage.objects for delete to authenticated
using (
  bucket_id = 'documents' and public.current_role() = 'secretary'
  and not exists (select 1 from public.documents d where d.file_path = name or d.original_file_path = name)
  and not exists (select 1 from public.document_signers s where s.file_path = name)
);
