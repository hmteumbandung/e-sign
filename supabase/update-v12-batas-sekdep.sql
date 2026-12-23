-- ============================================================
-- Batas Sekretaris Departemen: hanya mengelola dokumen di folder departemennya
-- Aman diulang; tidak mengubah data/kolom yang ada (hanya fungsi + trigger penjaga).
--
-- Aturan:
--  * Akun role "secretary" yang tertaut ke Database Pengurus (signature_owners.user_id) dengan
--    jabatan "Sekretaris Departemen ..." / "Sekdep ..." hanya boleh MEMBUAT, MENGUBAH, dan MENGHAPUS
--    dokumen yang group_id-nya = badan/departemen miliknya (dikenali dari kolom Departemen atau jabatan).
--  * Sekretaris Umum, sekretaris yang tidak tertaut ke pengurus, admin, dan penandatangan tidak dibatasi.
--  * Membaca dokumen, verifikasi publik, dan ACC tembusan lintas departemen tidak terpengaruh.
--  * Sekdep yang departemennya tidak dapat dikenali: tidak boleh mengelola dokumen apa pun (aman).
-- Prasyarat: workflow-setup.sql, update-v15.sql (dan update-v12-hapus-sekretaris.sql bila dipakai).
-- ============================================================
create or replace function public.dept_key(t text)
returns text language sql immutable as $$
  select case
    when t ~* '(riset|ristek|teknologi)' then 'RISTEK'
    when t ~* '(sumber daya|psdm|\msdm\M)' then 'PSDM'
    when t ~* '(komunikasi|kominfo|informasi)' then 'KOMINFO'
    when t ~* '(ekonomi|bisnis|ekbis)' then 'EKBIS'
    else null end
$$;

create or replace function public.secretary_group_ok(gid uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare r text; o record; k text;
begin
  if auth.uid() is null then return true; end if;               -- proses sistem
  select role into r from public.profiles where id = auth.uid();
  if r is distinct from 'secretary' then return true; end if;
  select position, department into o from public.signature_owners where user_id = auth.uid() and status = 'active' limit 1;
  if not found or coalesce(o.position, '') !~* 'sekretaris +(departemen|dept)|sekdep' then return true; end if;
  k := coalesce(public.dept_key(o.department), public.dept_key(o.position));
  if k is null or gid is null then return false; end if;
  return exists (select 1 from public.document_groups g where g.id = gid and public.dept_key(coalesce(g.code, '') || ' ' || g.name) = k);
end $$;
revoke all on function public.secretary_group_ok(uuid) from public, anon;
grant execute on function public.secretary_group_ok(uuid) to authenticated;

create or replace function public.guard_secretary_group()
returns trigger language plpgsql security definer set search_path = public as $$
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
end $$;

drop trigger if exists guard_secretary_group_docs on public.documents;
create trigger guard_secretary_group_docs before insert or update or delete on public.documents
  for each row execute function public.guard_secretary_group();
drop trigger if exists guard_secretary_group_steps on public.document_signers;
create trigger guard_secretary_group_steps before insert or update or delete on public.document_signers
  for each row execute function public.guard_secretary_group();
