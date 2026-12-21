-- Pratinjau & unduhan PUBLIK (tanpa login) di halaman verifikasi / sertifikat.
-- Aman dijalankan ulang; tidak mengubah data. Sudah ada di update-v4.sql — jalankan ini bila ragu apakah sudah terpasang.
grant execute on function public.verify_document(text, text) to anon, authenticated;

drop policy if exists "public read verified documents" on storage.objects;
create policy "public read verified documents" on storage.objects for select to anon, authenticated
using (bucket_id = 'documents' and exists (
  select 1 from public.documents d
  where d.public_access and d.status = 'verified' and d.file_path = storage.objects.name and not public.document_cc_locked(d.id)
));
