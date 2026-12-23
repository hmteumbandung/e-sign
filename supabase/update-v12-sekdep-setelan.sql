-- ============================================================
-- Pengaturan folder per Sekretaris Departemen (Super Admin)
-- Aman diulang; menggantikan fungsi secretary_group_ok() dari update-v12-batas-sekdep.sql
-- (jalankan update-v12-batas-sekdep.sql lebih dulu). Tidak mengubah tabel/data.
--
-- Pengaturan: app_settings.sekdep_map = JSON {"<id akun>": "<id folder>" | "__all"}
--   id folder  -> akun itu hanya boleh mengelola dokumen di folder tersebut
--   "__all"    -> tidak dibatasi
--   tidak ada  -> pengenalan otomatis dari jabatan/departemen (aturan lama)
-- Hanya Super Admin yang dapat mengubahnya (daftar kunci khusus pada update-v8/v11.sql).
-- ============================================================
insert into public.app_settings(key, value) values ('sekdep_map', '') on conflict (key) do nothing;

create or replace function public.secretary_group_ok(gid uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare r text; o record; k text; raw text; m jsonb; v text;
begin
  if auth.uid() is null then return true; end if;
  select role into r from public.profiles where id = auth.uid();
  if r is distinct from 'secretary' then return true; end if;

  -- 1) setelan eksplisit Super Admin
  select value into raw from public.app_settings where key = 'sekdep_map';
  if coalesce(btrim(raw), '') like '{%' then
    begin m := raw::jsonb; exception when others then m := null; end;
    v := m ->> (auth.uid())::text;
    if v = '__all' then return true; end if;
    if v is not null and v <> '' then return gid is not null and gid::text = v; end if;
  end if;

  -- 2) pengenalan otomatis dari Database Pengurus
  select position, department into o from public.signature_owners where user_id = auth.uid() and status = 'active' limit 1;
  if not found or coalesce(o.position, '') !~* 'sekretaris +(departemen|dept)|sekdep' then return true; end if;
  k := coalesce(public.dept_key(o.department), public.dept_key(o.position));
  if k is null or gid is null then return false; end if;
  return exists (select 1 from public.document_groups g where g.id = gid and public.dept_key(coalesce(g.code, '') || ' ' || g.name) = k);
end $$;
revoke all on function public.secretary_group_ok(uuid) from public, anon;
grant execute on function public.secretary_group_ok(uuid) to authenticated;
