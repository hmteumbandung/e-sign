-- Izinkan PDF pratinjau (ekspor dari Word) disimpan di bucket template. Jalankan sekali di Supabase SQL Editor.
update storage.buckets
set allowed_mime_types = array['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/pdf']
where id = 'templates';
