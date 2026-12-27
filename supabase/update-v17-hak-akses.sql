-- Keamanan: akun nonaktif kehilangan hak akses; data pengurus & dokumen hanya untuk akun aktif.
-- Aman dijalankan ulang, tidak mengubah data. Cadangkan database sebelum menjalankan.
begin;

do $$ begin
  if not exists (select 1 from public.profiles where role = 'super_admin' and status = 'active') then
    raise exception 'Dibatalkan: belum ada Super Admin berstatus active, Anda bisa terkunci.';
  end if;
end $$;

-- Tidak pernah NULL untuk akun yang punya profil, agar pemeriksaan "<>" / "not in" tetap menolak.
create or replace function public.current_role()
returns text language sql stable security definer set search_path = public
as $$ select case when status = 'active' then role else 'inactive' end from public.profiles where id = auth.uid() $$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from public.profiles where id = auth.uid() and status = 'active') $$;

-- Kebijakan RESTRICTIVE: ditambahkan di atas kebijakan yang sudah ada, tanpa menghapusnya.
drop policy if exists "active only read owners" on public.signature_owners;
create policy "active only read owners" on public.signature_owners as restrictive for select to authenticated
using (public.is_active_user() or user_id = auth.uid());

drop policy if exists "active only read documents" on public.documents;
create policy "active only read documents" on public.documents as restrictive for select to authenticated
using (public.is_active_user());

drop policy if exists "active only read signers" on public.document_signers;
create policy "active only read signers" on public.document_signers as restrictive for select to authenticated
using (public.is_active_user());

drop policy if exists "active only read settings" on public.app_settings;
create policy "active only read settings" on public.app_settings as restrictive for select to authenticated
using (public.is_active_user() or key = 'sidebar_menu');

commit;
