-- ============================================================
-- update-v12.sql  (v11.6; aman dijalankan berulang; tidak mengubah data/dokumen lama)
-- Penomoran surat otomatis dengan pilihan dropdown:
--   Format resmi: {no}.{jenis}/{profil}/{sifat}/{bulan_romawi}/{tahun}  mis. 001.02/BPH-HMTE/IN/XI/2026
--   (nomor urut.kode subjek surat / kode profil lembaga / kode objek surat / bulan romawi / tahun)
--  * Token baru {sifat}  -> IN (surat keluaran internal) atau EX (surat keluaran eksternal); boleh ditulis {IN/EX}
--  * Token tidak peka huruf besar/kecil dan punya alias: {Instansi}/{badan}/{departemen}/{lembaga} = {kode} (mis. BPH)
--  * Token baru {profil} -> kode profil lembaga: kode badan/departemen + '-HMTE' (BPH -> BPH-HMTE; HMTE tetap HMTE;
--                           kode yang sudah memuat '-' dipakai apa adanya)
--  * Dengan format resmi, nomor urut = JUMLAH SURAT yang sudah ada di badan/departemen itu + 1 (tidak dipisah per
--    jenis surat, tidak ada reset bulanan/tahunan). 001 = surat pertama lembaga.
--  * Fungsi penomoran menerima parameter opsional p_sifat dan p_format (format sementara untuk satu nomor).
--    Bulan & tahun dipilih lewat p_date (yang sudah ada). Tanpa parameter baru, hasilnya sama seperti sebelumnya.
--  * Format yang tersimpan di Pengaturan / badan-departemen tidak berubah ("format sebelumnya" tetap tersedia).
-- Prasyarat: instansi-setup.sql dan update-v4.sql sudah dijalankan.
-- ============================================================

drop function if exists public.preview_document_number(uuid, text, date);
drop function if exists public.next_document_number(uuid, text, date);
drop function if exists public._format_number(uuid, text, date, int);

create or replace function public._format_number(p_group uuid, p_type text, p_date date, p_no int, p_sifat text default null, p_format text default null) returns text
language plpgsql stable security definer set search_path = public as $$
declare g public.document_groups%rowtype; f text; pad int; abbr text; sf text; prof text; t text;
  roman text[] := array['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII'];
begin
  if p_group is not null then select * into g from public.document_groups where id = p_group; end if;
  f := coalesce(nullif(btrim(p_format), ''), nullif(g.number_format, ''), public._setting('number_format', '{no}/HMTE/{bulan_romawi}/{tahun}'));
  pad := coalesce(nullif(public._setting('number_pad', '3'), '')::int, 3);
  abbr := case p_type
    when '01' then 'SK'   when '02' then 'Skep' when '03' then 'SR'   when '04' then 'SU'   when '05' then 'ST'
    when '06' then 'SM'   when '07' then 'SI'   when '08' then 'Spm'  when '09' then 'SP'   when '10' then 'SPem'
    when '11' then 'SPp'  when '12' then 'SPn'  when '13' then 'Sket' when '14' then 'SPg'  when '15' then 'SB'
    when '16' then 'SRT'  when '17' then 'Pro'  when '18' then 'LPJ'  when '19' then 'BA'   when '20' then 'Not'
    else '' end;
  sf := case lower(coalesce(p_sifat, 'internal')) when 'eksternal' then 'EX' else 'IN' end;
  prof := case when coalesce(nullif(btrim(g.code), ''), '') = '' then 'HMTE'
               when upper(btrim(g.code)) = 'HMTE' or position('-' in g.code) > 0 then upper(btrim(g.code))
               else upper(btrim(g.code)) || '-HMTE' end;
  -- Nama token tidak peka huruf besar/kecil; alias: {Instansi}/{badan}/{departemen}/{lembaga} = {kode}, {IN/EX} = {sifat}
  f := regexp_replace(f, '\{(instansi|badan|departemen|lembaga)\}', '{kode}', 'gi');
  f := regexp_replace(f, '\{(in/ex|in-ex|sifat)\}', '{sifat}', 'gi');
  foreach t in array array['no','bulan_romawi','bulan','tahun','kode','jenis','singkatan','profil'] loop
    f := regexp_replace(f, '\{' || t || '\}', '{' || t || '}', 'gi');
  end loop;
  f := replace(f, '{no}', lpad(p_no::text, pad, '0'));
  f := replace(f, '{bulan_romawi}', roman[extract(month from p_date)::int]);
  f := replace(f, '{bulan}', to_char(p_date, 'MM'));
  f := replace(f, '{tahun}', to_char(p_date, 'YYYY'));
  f := replace(f, '{kode}', coalesce(nullif(g.code, ''), 'UMUM'));
  f := replace(f, '{jenis}', coalesce(p_type, '00'));
  f := replace(f, '{singkatan}', abbr);
  f := replace(f, '{sifat}', sf);
  f := replace(f, '{profil}', prof);
  return f;
end $$;
revoke all on function public._format_number(uuid, text, date, int, text, text) from public, anon, authenticated;

-- Format resmi ({no}.{jenis}/...): nomor urut = jumlah surat yang sudah ada di badan/departemen tersebut + 1
-- (semua status, semua waktu), jadi 001 = surat pertama lembaga. Nomor yang sudah dipakai dilewati.
-- Format lain tetap memakai penghitung per kelompok/jenis/periode seperti sebelumnya.
create or replace function public.preview_document_number(p_group uuid default null, p_type text default null, p_date date default null, p_sifat text default null, p_format text default null) returns text
language plpgsql security definer set search_path = public as $$
declare d date := coalesce(p_date, (now() at time zone 'Asia/Jakarta')::date); n int; num text; gf text; ef text;
begin
  if auth.uid() is null or coalesce(public.current_role() in ('super_admin','admin','secretary'), false) = false then raise exception 'Tidak berwenang'; end if;
  select number_format into gf from public.document_groups where id = p_group;
  ef := coalesce(nullif(btrim(p_format), ''), nullif(gf, ''), public._setting('number_format', ''));
  if ef ilike '{no}.{jenis}%' then
    select count(*) into n from public.documents where group_id is not distinct from p_group;
  else
    select coalesce(last_no, 0) into n from public.document_counters where scope = public._number_scope(p_group, p_type, d);
    n := coalesce(n, 0);
  end if;
  loop
    n := n + 1;
    num := public._format_number(p_group, p_type, d, n, p_sifat, p_format);
    exit when not exists (select 1 from public.documents where lower(btrim(document_number)) = lower(btrim(num)));
  end loop;
  return num;
end $$;

create or replace function public.next_document_number(p_group uuid default null, p_type text default null, p_date date default null, p_sifat text default null, p_format text default null) returns text
language plpgsql security definer set search_path = public as $$
declare d date := coalesce(p_date, (now() at time zone 'Asia/Jakarta')::date); n int; num text; sc text; gf text; ef text;
begin
  if auth.uid() is null or coalesce(public.current_role() in ('super_admin','admin','secretary'), false) = false then raise exception 'Tidak berwenang'; end if;
  select number_format into gf from public.document_groups where id = p_group;
  ef := coalesce(nullif(btrim(p_format), ''), nullif(gf, ''), public._setting('number_format', ''));
  if ef ilike '{no}.{jenis}%' then
    -- serialkan pengambilan nomor per lembaga selama transaksi ini
    perform pg_advisory_xact_lock(hashtext('docnum:' || coalesce(p_group::text, 'none')));
    select count(*) into n from public.documents where group_id is not distinct from p_group;
    loop
      n := n + 1;
      num := public._format_number(p_group, p_type, d, n, p_sifat, p_format);
      exit when not exists (select 1 from public.documents where lower(btrim(document_number)) = lower(btrim(num)));
    end loop;
    return num;
  end if;
  sc := public._number_scope(p_group, p_type, d);
  loop
    insert into public.document_counters(scope, last_no) values (sc, 1)
      on conflict (scope) do update set last_no = public.document_counters.last_no + 1
      returning last_no into n;
    num := public._format_number(p_group, p_type, d, n, p_sifat, p_format);
    exit when not exists (select 1 from public.documents where lower(btrim(document_number)) = lower(btrim(num)));
  end loop;
  return num;
end $$;

revoke all on function public.preview_document_number(uuid, text, date, text, text), public.next_document_number(uuid, text, date, text, text) from public, anon;
grant execute on function public.preview_document_number(uuid, text, date, text, text), public.next_document_number(uuid, text, date, text, text) to authenticated;

-- Jadikan format resmi sebagai bawaan: {no}.{jenis}/{profil}/{sifat}/{bulan_romawi}/{tahun}
-- (= {no}.{jenis}/{Instansi}-HMTE/{IN/EX}/{bulan_romawi}/{tahun}; {profil} mencegah \"HMTE-HMTE\" pada lembaga HMTE).
-- Hanya mengganti format yang masih bawaan lama atau kosong; format kustom yang pernah Anda atur tidak ditimpa.
-- Catatan: format milik badan/departemen mengalahkan format di Pengaturan, karena itu keduanya diperbarui.
update public.app_settings set value = '{no}.{jenis}/{profil}/{sifat}/{bulan_romawi}/{tahun}'
  where key = 'number_format' and (btrim(coalesce(value, '')) in ('', '{no}/HMTE/{bulan_romawi}/{tahun}', '{no}/{jenis}/{kode}/{bulan_romawi}/{tahun}'));
insert into public.app_settings(key, value) values ('number_format', '{no}.{jenis}/{profil}/{sifat}/{bulan_romawi}/{tahun}')
  on conflict (key) do nothing;
update public.document_groups set number_format = '{no}.{jenis}/{profil}/{sifat}/{bulan_romawi}/{tahun}'
  where btrim(coalesce(number_format, '')) in ('', '{no}/HMTE/{bulan_romawi}/{tahun}', '{no}/{jenis}/{kode}/{bulan_romawi}/{tahun}');
