-- v12.72: izin menu Sertifikat Pengurus. Super Admin menentukan (pengaturan `cert_access`) peran mana yang boleh
-- MENDESAIN template. Fungsi ini juga dipakai database agar izin tidak hanya di tampilan:
--   * app_settings kunci 'cert_pengurus' (posisi desain) boleh ditulis peran yang diizinkan;
--   * berkas template di bucket 'templates' jalur 'sertifikat-pengurus/' boleh diunggah peran yang diizinkan.
-- Pengaturan lain tetap hanya Super Admin. Aman dijalankan ulang; tidak mengubah data.
-- (Izin "Cetak" hanya mengatur tampilan; penerbitan dokumen tetap mengikuti aturan tabel documents.)
create or replace function public.cert_design_allowed() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare r text := public.current_role(); acc jsonb;
begin
  if r = 'super_admin' then return true; end if;
  if r is null or r not in ('admin','secretary') then return false; end if;
  begin
    select value::jsonb into acc from public.app_settings where key = 'cert_access';
  exception when others then return false;
  end;
  return coalesce((acc -> 'design') ? r, false);
end $$;
grant execute on function public.cert_design_allowed() to authenticated;

create or replace function public.app_settings_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := coalesce(case when tg_op = 'DELETE' then old.key else new.key end, '');
begin
  if auth.uid() is not null and coalesce(public.current_role() = 'super_admin', false) = false then
    if not (k = 'cert_pengurus' and public.cert_design_allowed()) then
      raise exception 'Pengaturan hanya dapat diubah oleh Super Admin';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop policy if exists "cert design settings write" on public.app_settings;
create policy "cert design settings write" on public.app_settings for all to authenticated
  using (key = 'cert_pengurus' and public.cert_design_allowed())
  with check (key = 'cert_pengurus' and public.cert_design_allowed());

drop policy if exists "cert design files insert" on storage.objects;
create policy "cert design files insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'templates' and name like 'sertifikat-pengurus/%' and public.cert_design_allowed());
drop policy if exists "cert design files update" on storage.objects;
create policy "cert design files update" on storage.objects for update to authenticated
  using (bucket_id = 'templates' and name like 'sertifikat-pengurus/%' and public.cert_design_allowed())
  with check (bucket_id = 'templates' and name like 'sertifikat-pengurus/%' and public.cert_design_allowed());
