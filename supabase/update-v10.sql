-- ============================================================
-- update-v10.sql  — Klasifikasi Template Surat menurut badan/departemen
-- Prasyarat: update-v9.sql sudah dijalankan. Murni penambahan satu kolom opsional; data lama tidak berubah
-- (template yang sudah ada otomatis masuk "Umum (semua badan/departemen)"). Aman dijalankan berulang.
-- ============================================================
alter table public.letter_templates
  add column if not exists group_id uuid references public.document_groups(id) on delete set null;
create index if not exists letter_templates_group_idx on public.letter_templates (group_id);
