-- Catat pembuat tiap surat, agar balasan WhatsApp dikirim ke sekretaris pembuatnya. Jalankan sekali.
alter table public.documents add column if not exists created_by uuid references auth.users(id) on delete set null;
alter table public.documents alter column created_by set default auth.uid();

-- Isi surat lama dari catatan audit pembuatan.
update public.documents d set created_by = a.actor_id
from (
  select distinct on (entity_id) entity_id, actor_id from public.audit_logs
  where entity_type = 'document' and action in ('document.create', 'document.sign') and actor_id is not null
  order by entity_id, created_at
) a
join auth.users u on u.id = a.actor_id
where d.id = a.entity_id and d.created_by is null;
