-- v12.69: menu Sertifikat Pengurus. Bucket "templates" kini juga menerima PDF (template desain sertifikat).
-- Kebijakan baca/tulis tidak berubah (baca: pengurus login; tulis: Super Admin). Aman dijalankan ulang.
update storage.buckets
   set allowed_mime_types = (
         select array(select distinct unnest(coalesce(allowed_mime_types, '{}'::text[]) || array['application/pdf']))
       ),
       file_size_limit = greatest(coalesce(file_size_limit, 0), 5242880)
 where id = 'templates';
