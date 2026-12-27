-- v12.68: WhatsApp berurutan. Penandatangan (peran signer) yang baru menandatangani dapat menandai bahwa penerima berikutnya SUDAH DIBERI TAHU, agar Dashboard sekretaris
-- tidak terus menampilkan "belum diberi tahu". Aman dijalankan ulang; tidak mengubah data/tabel yang ada.

create or replace function public.mark_next_signer_sent(p_doc uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  is_mgr boolean := coalesce(public.current_role() in ('super_admin','admin','secretary'), false);
  is_part boolean;
  nxt uuid;
begin
  if auth.uid() is null then raise exception 'Belum login'; end if;
  select exists (select 1 from public.document_signers where document_id = p_doc and user_id = auth.uid() and status = 'signed')
    into is_part;
  if not (is_mgr or is_part) then raise exception 'Tidak berwenang'; end if;
  select id into nxt from public.document_signers
    where document_id = p_doc and status = 'pending' order by step asc limit 1;
  if nxt is not null then
    update public.document_signers set wa_sent_at = now(), wa_sent_by = auth.uid() where id = nxt and wa_sent_at is null;
  end if;
end $$;
revoke all on function public.mark_next_signer_sent(uuid) from public, anon;
grant execute on function public.mark_next_signer_sent(uuid) to authenticated;
