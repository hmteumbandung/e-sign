-- Menu Pedoman Organisasi: kategori AD/ART, GBHO, MKO, PAO, PKO. Jalankan setelah update-v12-pedoman.sql.
alter table public.guide_articles drop constraint if exists guide_articles_category_check;
alter table public.guide_articles add constraint guide_articles_category_check
  check (category in ('kesekretariatan','persuratan','keuangan','kegiatan','organisasi','adart','gbho','mko','pao','pko'));
create unique index if not exists guide_articles_org_one on public.guide_articles (category)
  where category in ('adart','gbho','mko','pao','pko');
