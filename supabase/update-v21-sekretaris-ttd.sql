-- Sekretaris yang dipilih sebagai penandatangan dapat menandatangani dokumen tersebut. Aman diulang.
begin;

do $$
declare f record; def text;
begin
  for f in select * from (values
    ('sign_document_step', $q$r = 'signer' and s.user_id = uid$q$, $q$r in ('signer','secretary') and s.user_id = uid$q$),
    ('documents_guard', $q$r = 'signer' and old.signer_user_id = uid$q$, $q$r in ('signer','secretary') and old.signer_user_id = uid$q$)
  ) as t(nama, lama, baru)
  loop
    select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = f.nama;
    if def is null then raise exception 'Fungsi % tidak ditemukan', f.nama; end if;
    if position(f.baru in def) > 0 then continue; end if;
    if position(f.lama in def) = 0 then raise exception 'Isi fungsi % berbeda dari yang diharapkan; tidak ada yang diubah', f.nama; end if;
    execute replace(def, f.lama, f.baru);
  end loop;
end $$;

-- Hanya bila pembatas sekretaris departemen terpasang.
do $outer$
begin
  if to_regprocedure('public.guard_secretary_group()') is not null then
    execute $exec$
create or replace function public.guard_secretary_group()
returns trigger language plpgsql security definer set search_path = public as $fn$
declare gid uuid;
begin
  if tg_table_name = 'documents' then
    if tg_op = 'INSERT' then
      if not public.secretary_group_ok(new.group_id) then raise exception 'Sekretaris departemen hanya dapat membuat dokumen di folder departemennya.'; end if;
      return new;
    elsif tg_op = 'DELETE' then
      if not public.secretary_group_ok(old.group_id) then raise exception 'Sekretaris departemen hanya dapat menghapus dokumen di folder departemennya.'; end if;
      return old;
    else
      -- Sekretaris yang ditugaskan menandatangani boleh menyimpan hasil TTD di folder mana pun, tanpa mengubah data surat.
      if new.group_id is not distinct from old.group_id and new.title is not distinct from old.title
         and new.document_number is not distinct from old.document_number
         and exists (select 1 from public.document_signers s where s.document_id = old.id and s.user_id = auth.uid()) then
        return new;
      end if;
      if not public.secretary_group_ok(old.group_id) or not public.secretary_group_ok(new.group_id) then
        raise exception 'Sekretaris departemen hanya dapat mengubah dokumen di folder departemennya.';
      end if;
      return new;
    end if;
  else  -- document_signers: ikut grup dokumennya (dokumen sudah terhapus saat cascade = sudah diperiksa)
    select group_id into gid from public.documents where id = (case when tg_op = 'DELETE' then old.document_id else new.document_id end);
    if found and not public.secretary_group_ok(gid) then
      raise exception 'Sekretaris departemen hanya dapat mengelola penandatangan dokumen di folder departemennya.';
    end if;
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
end $fn$;
    $exec$;
  end if;
end $outer$;

commit;
