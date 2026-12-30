# SISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG

> Sebelumnya bernama SIGNATURE HUB HMTE. Nama folder, nama paket, dan tautan repo tidak diubah.

# SIGNATURE HUB HMTE UMBandung

Starter MVP React + Vite + TypeScript + Supabase untuk database pengurus/tanda tangan, arsip PDF, dan verifikasi metadata + SHA-256.

## 1. Persiapan

- Node.js 22.13+
- Akun Supabase
- GitHub repository

## 2. Jalankan lokal

```bash
npm install
cp .env.example .env
# isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY
npm run dev
```

## 3. Siapkan Supabase

1. Buat project di Supabase.
2. Buka SQL Editor dan jalankan `supabase/schema.sql`.
3. Buat akun admin melalui Authentication > Users.
4. Ambil UUID akun tersebut, lalu jalankan:

```sql
insert into public.profiles(id, full_name, role)
values ('UUID-AUTH-USER', 'Admin HMTE', 'super_admin');
```

5. Pastikan bucket `documents` dan `signature-files` telah dibuat oleh SQL.

## 4. Environment

Buat `.env` berdasarkan `.env.example`. `VITE_SUPABASE_ANON_KEY` adalah publishable/anon key, bukan service role key.
Jangan pernah commit file `.env`.

## 5. Deploy GitHub Pages

Tambahkan repository secret:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY`

Buat file `.github/workflows/deploy.yml` berikut:

```yaml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm run build
        env:
          VITE_SUPABASE_URL: \${{ secrets.VITE_SUPABASE_URL }}
          VITE_SUPABASE_ANON_KEY: \${{ secrets.VITE_SUPABASE_ANON_KEY }}
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

Aktifkan Settings > Pages > Source: GitHub Actions. Ubah `base` di `vite.config.ts` bila nama repository bukan `signature-hub-hmte`.

## Fitur starter yang tersedia

- Dashboard ringkasan.
- Login Supabase.
- CRUD awal tambah pengurus + upload PNG tanda tangan.
- Upload dokumen PDF dan perhitungan SHA-256 di browser.
- Verifikasi berdasarkan Verification ID dan pemeriksaan hash jika PDF diunggah.
- SQL awal untuk tabel, bucket, dan RLS.

## Penandatanganan elektronik (menu **Penandatanganan**)

1. Jalankan `supabase/esign-setup.sql` di SQL Editor (wajib; menambah kolom, trigger validasi, audit otomatis, dan kebijakan akses). Aman diulang.
2. Jalankan `npm install` agar `pdf-lib` dan `pdfjs-dist` tercatat di `package-lock.json` sebelum push (workflow memakai `npm ci` dan Node 22).
3. Alur: pilih PDF (unggah baru atau **Dari arsip**) → buat tanda tangan (gambar / unggah PNG / database pengurus) → seret tanda tangan dan blok QR ke posisi yang diinginkan (paraf tambahan di halaman lain opsional) → **Bubuhkan** → **Unduh PDF** atau **Simpan ke arsip**.
4. Footer verifikasi pada PDF berisi QR + kode singkat 10 karakter di kiri dan teks keterangan yang dapat diubah di kanan (lihat bagian *Footer QR verifikasi*). Verification ID dan SHA-256 dokumen asli tetap tertanam sebagai teks tak kasatmata yang dapat dicari. SHA-256 PDF akhir disimpan di kolom `sha256`; halaman **Verifikasi** membandingkannya dengan PDF yang diunggah. QR membuka `#/verifikasi?id=...`.
5. Opsional: isi `VITE_PUBLIC_URL` (mis. `https://namaorg.github.io/signature-hub-hmte`) agar QR selalu menunjuk ke alamat publik.

### Peran dan persetujuan

| Peran | Hak |
|---|---|
| Sekretaris | Mengunggah, mengedit, dan menghapus dokumen yang belum ditandatangani, serta **menugaskan penandatangan** di Manajemen Dokumen. Tidak dapat menandatangani. |
| Penandatangan (`signer`) | Hanya menandatangani dokumen `pending` yang ditugaskan kepadanya (Penandatanganan → Dari arsip). Tidak dapat mengubah nomor/perihal. |
| Admin / Super Admin | Menandatangani dokumen apa pun, memakai tanda tangan pengurus mana pun, **mencabut** dokumen, melihat Riwayat Aktivitas, menghubungkan pengurus ke akun. |

- Penugasan memakai kolom `signature_owners.user_id` (menu Database Pengurus, kolom **Akun login**, khusus admin). File tanda tangan di storage hanya dapat dibaca admin dan pemiliknya.
- Dokumen `verified` tidak dapat diubah; hanya admin yang dapat mencabutnya (alasan wajib) dan pencabutan bersifat final. Aturan ini ditegakkan oleh trigger database, bukan hanya aplikasi.
- Riwayat aktivitas (unggah, tanda tangan, pencabutan) dicatat otomatis oleh trigger database.

### Manajemen dokumen dan notifikasi

- **Edit:** admin dan sekretaris dapat mengubah nomor surat, perihal, penandatangan, dan mengganti file PDF selama dokumen belum ditandatangani. Verification ID tidak berubah. Perubahan tercatat di Riwayat Aktivitas.
- **Hapus:** dokumen belum ditandatangani dapat dihapus admin dan sekretaris (file PDF ikut dihapus). Dokumen `verified` atau `revoked` hanya dapat dihapus **admin** lewat **Hapus permanen** (lihat bagian di bawah); sekretaris dan penandatangan tetap hanya bisa memakai **Cabut**. Aturan ini ditegakkan oleh trigger database.
- **Notifikasi:** penandatangan melihat badge di menu Penandatanganan, ikon lonceng, panel di Dashboard, penanda "Perlu TTE Anda" di tabel, toast untuk dokumen baru, dan jumlah di judul tab. Admin dan sekretaris melihat semua dokumen yang belum ditandatangani. Daftar diperbarui otomatis tiap 60 detik dan saat tab kembali aktif. Notifikasi ini hanya muncul saat aplikasi terbuka; email/push belum tersedia.

Semua pemrosesan PDF dan hash berjalan di browser. Ini tanda tangan gambar + bukti integritas, bukan tanda tangan digital tersertifikasi (lihat batasan di bawah). Database tidak dapat menghitung ulang hash isi file di storage; untuk itu diperlukan Edge Function.

## Batasan dan catatan keamanan

- Ini starter/MVP, belum sistem produksi lengkap.
- Role admin harus ditetapkan secara manual oleh pengelola database.
- Tabel metadata dokumen dapat dibaca publik untuk verifikasi; jangan menyimpan data sensitif di kolom yang terekspos.
- PDF dan gambar tanda tangan disimpan di private bucket.
- Integrasi PSrE / tanda tangan kriptografis PAdES dan persetujuan berlapis (lebih dari satu penandatangan) belum tersedia.
- Gambar tanda tangan yang ditempel ke PDF bukan tanda tangan digital tersertifikasi. Untuk dokumen resmi yang membutuhkan jaminan identitas dan non-repudiation, integrasikan PSrE dan validasi sertifikat.
- Sebelum produksi, audit ulang seluruh RLS, kebijakan storage, alur persetujuan, dan perlindungan data pribadi.

## Registrasi dan aktivasi akun (fitur tambahan)

1. Jalankan `supabase/schema.sql` (jika belum pernah dijalankan), lalu jalankan `supabase/account-setup.sql` melalui **Supabase → SQL Editor**.
2. Pastikan provider Email aktif di **Authentication → Sign In / Providers**.
3. Buka website dan pilih **Login → Daftar di sini** atau kunjungi `/daftar`.
4. Isi nama, NIM, email, dan password minimal 8 karakter. Jika konfirmasi email aktif, pengguna harus mengonfirmasi email terlebih dahulu.
5. Setiap akun baru otomatis memperoleh role `viewer` dan status `pending`. Email dan NIM disimpan pada profil akun. Akun belum dapat login sampai disetujui.
6. Untuk membuat Super Admin pertama: daftarkan akun melalui halaman website, lalu di SQL Editor jalankan query bootstrap pada bagian akhir `supabase/account-setup.sql` setelah mengganti email contoh dengan email akun tersebut. Jalankan query ini hanya untuk akun pengelola yang dipercaya.
7. Login sebagai Super Admin. Menu **Manajemen Akun** akan muncul. Dari sana Super Admin dapat mengaktifkan/menonaktifkan akun dan menetapkan role.

Role yang tersedia: `super_admin`, `admin`, `secretary`, `signer`, dan `viewer`. Registrasi publik tidak dapat memilih role atau mengaktifkan akun sendiri.

**Catatan keamanan:** jangan pernah menaruh Supabase `service_role` key di file `.env` frontend. Jalankan SQL bootstrap hanya melalui dashboard Supabase yang dimiliki pengelola project.


## Pembaruan fitur (jalankan SQL terbaru)

Urutan SQL di **Supabase → SQL Editor**: `schema.sql` → `account-setup.sql` → `esign-setup.sql` (**versi terbaru, jalankan ulang**) → `features-setup.sql` (baru). Semuanya aman diulang.

### Footer QR verifikasi
- Blok footer lebar penuh: QR + kode singkat (10 karakter, mis. `8F573B89BC`) di kiri, teks keterangan rata tengah di kanan. Latar transparan.
- Di menu **Penandatanganan → langkah 3**: teks footer dapat diedit, ukuran huruf menyesuaikan otomatis agar muat, tombol **Rapatkan footer ke bawah halaman**, opsi **footer di semua halaman**, **Simpan sebagai default** (tersimpan di browser) dan **Teks bawaan**.
- Placeholder teks: `{penandatangan}` `{jabatan}` `{waktu}` `{kode}` `{nomor}`.
- Kode singkat dapat dimasukkan di halaman **Verifikasi** sebagai pengganti Verification ID lengkap (kolom `short_code`).
- Teks bawaan **tidak** menyebut sertifikat BSrE/PSrE karena sistem ini tidak memakainya. Jangan menambahkan klaim tersebut pada teks footer kecuali sistem benar-benar terintegrasi dengan PSrE.

### Akun Saya (`#/profil`)
Ubah nama dan NIM, ganti email (konfirmasi via email), ganti password (memverifikasi password lama), keluar dari semua perangkat, dan hapus akun (konfirmasi password + ketik `HAPUS`). Halaman login memiliki **Lupa password** (tautan email). Agar tautan pemulihan dan konfirmasi email membuka aplikasi, tambahkan alamat situs Anda di **Supabase → Authentication → URL Configuration → Redirect URLs** (mis. `https://namaorg.github.io/signature-hub-hmte/`).
- Menghapus akun tidak menghapus dokumen yang pernah ditandatangani; referensinya dikosongkan dan nama pelaku disimpan di Riwayat Aktivitas.
- Super Admin terakhir tidak dapat dihapus. Super Admin dapat menghapus akun lain di **Manajemen Akun**.

### Kelompok surat
**Jenis surat (10, berlaku untuk tiap instansi):** 01 Surat Ketetapan (SK), 02 Surat Keputusan (Skep), 03 Surat Rekomendasi (SR), 04 Surat Undangan (SU), 05 Surat Tugas (ST), 06 Surat Mandat (SM), 07 Surat Izin (SI), 08 Surat Permohonan (Spm), 09 Surat Peringatan (SP), 10 Surat Pemberitahuan (SPem). Di Manajemen Dokumen surat dikelompokkan instansi → jenis surat, dapat difilter per jenis, dan jenis wajib dipilih saat unggah. Nomor otomatis memakai token `{jenis}` (kode 01–10) dan `{singkatan}`; format bawaan 6 instansi: `{no}/{jenis}/{kode}/{bulan_romawi}/{tahun}`, mis. `001/04/BPH/XI/2026`, dengan urutan terpisah untuk tiap instansi + jenis. Aktifkan dengan menjalankan `supabase/instansi-setup.sql` (setelah workflow-setup.sql).

**Instansi/lembaga (6 bawaan):** Himpunan Mahasiswa Teknik Elektro, Badan Pengurus Harian, Departemen Riset dan Teknologi, Departemen Pengembangan Sumber Daya Manusia, Departemen Komunikasi dan Informasi, Departemen Ekonomi dan Bisnis. Buat lewat tombol **Buat 6 instansi** di Manajemen Dokumen (admin/sekretaris) atau jalankan `supabase/instansi-setup.sql`. Surat tampil terkelompok per instansi (toggle **Per instansi / Daftar biasa**), instansi wajib dipilih saat unggah, dan 6 instansi bawaan tidak dapat dihapus atau diganti namanya.

Di **Manajemen Dokumen**: buat/ubah/hapus kelompok (nama, warna, keterangan), filter per kelompok, pindahkan satu surat lewat dropdown atau banyak surat sekaligus (centang lalu **Terapkan**). Menghapus kelompok tidak menghapus surat. Kelompok juga dapat dipilih saat unggah, edit, dan penandatanganan.

### Hapus surat terverifikasi
Khusus admin: tombol **Hapus permanen** pada dokumen `verified`/`revoked`. Wajib alasan dan mengetik `HAPUS`; alasan tercatat di Riwayat Aktivitas, file PDF asli dan bertanda tangan ikut dihapus. Setelah dihapus, QR pada salinan yang sudah beredar akan menampilkan "Dokumen tidak ditemukan". Bila tujuannya hanya membatalkan keabsahan, gunakan **Cabut**.

### Hapus data pengurus dan tanda tangan
Khusus admin. **Database Pengurus**: hapus satu atau banyak pengurus (beserta file tanda tangannya). **Database Tanda Tangan**: hapus file tanda tangan saja (data pengurus tetap), serta **Unggah/Ganti** file. Dokumen yang sudah ditandatangani tidak terpengaruh. Penghapusan tercatat di Riwayat Aktivitas.


## Pembaruan v3: alur persetujuan, penomoran, verifikasi, surat masuk

Urutan SQL (SQL Editor): `schema.sql` → `account-setup.sql` → `esign-setup.sql` (terbaru) → `features-setup.sql` → `workflow-setup.sql` (baru). Jangan menjalankan ulang `schema.sql` setelah `workflow-setup.sql` (policy baca publik lama akan terpasang lagi).

### Alur persetujuan
- **Banyak penandatangan** (1 sampai 8, berurutan atau bebas urutan) diatur saat unggah dan di Edit dokumen. Tiap penandatangan membubuhkan tanda tangannya; **footer QR dipasang penandatangan terakhir** dan memuat semua nama (`{penandatangan}`). Dokumen menjadi *Terverifikasi* setelah semua selesai. Penyimpanan tiap langkah dikunci di database (hash PDF harus sama dengan versi terakhir), jadi dua orang yang menandatangani bersamaan tidak saling menimpa; yang kedua diminta memuat ulang.
- **Tolak / kembalikan dengan catatan:** tombol di menu Penandatanganan (penandatangan yang ditugaskan atau admin). Status menjadi *Ditolak*, catatan tampil di Manajemen Dokumen. Sekretaris menekan **Revisi**, mengunggah file revisi (opsional), lalu **Simpan & ajukan ulang**: tanda tangan lama dibuang dan alur mulai dari awal (nomor revisi bertambah).
- **Tautan permintaan tanda tangan:** buka **Detail** dokumen, lalu kirim lewat WhatsApp (nomor HP diisi di Edit pengurus) atau email, atau salin tautannya. Penerima harus login.
- **Notifikasi otomatis (opsional, belum teruji):** email/WhatsApp tanpa klik manual memerlukan layanan luar. Kode siap pakai ada di `supabase/functions/notify-signers`: (1) aktifkan ekstensi `pg_net` di Database → Extensions, (2) `supabase functions deploy notify-signers --no-verify-jwt` dan atur secrets (`NOTIFY_SECRET`, `APP_URL`, `RESEND_API_KEY`, `MAIL_FROM`, `FONNTE_TOKEN`), (3) isi tabel rahasia lewat SQL Editor:
  ```sql
  insert into public.private_settings(key, value) values
    ('notify_url', 'https://PROJECT_REF.supabase.co/functions/v1/notify-signers'),
    ('notify_secret', 'ISI_SAMA_DENGAN_NOTIFY_SECRET')
  on conflict (key) do update set value = excluded.value;
  ```
  Pengingat berkala (opsional) dapat dijadwalkan dengan `pg_cron` memanggil fungsi yang sama dengan body `{"type":"reminder","days":3}`. Tanpa langkah ini, pengingat tetap muncul di aplikasi (lonceng, dashboard, penanda "Tertunda N hari").

### Penomoran otomatis
Nomor surat terisi otomatis dan dapat diubah manual. Format dan reset (bulanan/tahunan/tidak pernah) diatur admin di **Pengaturan**, dan dapat dibedakan per kelompok surat (kode, format, reset). Token: `{no} {bulan} {bulan_romawi} {tahun} {kode}`. Nomor diambil secara atomik saat disimpan, jadi tidak ada nomor ganda atau terlewat; nomor yang sudah dipakai ditolak database.

### Verifikasi
Halaman Verifikasi kini memakai fungsi `verify_document`, sehingga tabel dokumen **tidak lagi dapat dibaca anonim**. Halaman menampilkan penandatangan beserta waktunya, pratinjau PDF, unduhan dokumen asli, dan pemindai QR dengan kamera (Chrome/Edge/Android; di browser lain pakai kamera bawaan ponsel). Setiap pemeriksaan dicatat; admin melihat jumlahnya di **Detail** dokumen. Pratinjau/unduhan publik dapat dimatikan per dokumen (kotak centang di Detail); dokumen yang masih bisa diunduh publik dapat diunduh siapa pun yang memegang QR atau kodenya. Jumlah verifikasi dapat digelembungkan siapa pun yang tahu kode, jadi dipakai sebagai petunjuk, bukan bukti.

### Lainnya
- **Surat masuk & disposisi:** menu baru (admin, sekretaris, penandatangan). Penerima disposisi dapat memperbarui status dan tanggapan.
- **Pengurus:** edit data, nonaktifkan/arsipkan (tanda tangan tidak dapat dipakai lagi), arsipkan satu periode, impor Excel/CSV (templat tersedia di dialog impor), ekspor.
- **Ekspor Excel/CSV** untuk dokumen, pengurus, surat masuk, dan riwayat aktivitas; **unduh banyak PDF sebagai ZIP** (centang dokumen).
- **Footer QR:** bawaan 17 × 2 cm di tengah bawah halaman; lebar dan tinggi dapat diatur dalam cm. Teks footer dapat disimpan sebagai **default tim** (admin/sekretaris).
- **Dashboard:** grafik surat per bulan dan daftar dokumen yang menunggu terlalu lama. perbaikan tampilan ponsel.

## Pembaruan v4

**Wajib dijalankan (sekali, aman diulang, tidak mengubah data lama):** `supabase/update-v4.sql` di Supabase SQL Editor, setelah `workflow-setup.sql` dan `instansi-setup.sql`. Bila salah satu file lama dijalankan ulang, jalankan `update-v4.sql` lagi.

Setelah `git pull`, jalankan `npm install` lalu `npm run build` / `npm run dev`. Skrip `scripts/copy-pdfjs-assets.mjs` berjalan otomatis (prebuild/predev) dan menyalin font standar pdf.js ke `public/pdfjs`.

- **Bug font PC vs HP**: (1) font pengganti pdf.js kini dibundel dan font perangkat dimatikan, sehingga pratinjau identik di semua perangkat; (2) teks footer QR kini teks vektor Helvetica dan QR berupa kotak vektor, bukan gambar kanvas yang bergantung font perangkat. PDF yang fontnya tidak ditanam oleh pembuatnya tetap ditampilkan pembaca PDF dengan font penggantinya sendiri; itu sifat file PDF, bukan aplikasi.
- **Tanda tangan multi-halaman**: di Penandatanganan pilih "Satu halaman", "Semua halaman", atau "Halaman tertentu" (mis. `1,3-5`).
- **Nomor surat**: Super Admin dapat mengubahnya di Detail dokumen (juga dokumen terverifikasi), wajib alasan, tercatat di Riwayat Aktivitas. Nomor yang sudah tercetak di PDF tidak berubah.
- **Tembusan**: daftar tembusan dikelola Super Admin (Pengaturan). Dokumen yang sudah ditandatangani dengan tembusan belum ACC terkunci (tidak bisa diunduh di Manajemen Dokumen, ZIP, maupun halaman verifikasi publik) sampai semua tembusan meng-ACC di menu Tembusan. Dokumen lama tidak terkunci.
- **WhatsApp tembusan**: templat pesan dan kode negara diatur Super Admin; tombol WhatsApp di Detail dokumen membuka pesan siap kirim.
- **Lembaga**: daftar lembaga dikelola Super Admin (tambah/ubah/hapus bebas); label "Instansi/kelompok" diganti "Lembaga".
- **Tinggi footer bawaan**: diatur Super Admin (Pengaturan).
- **Jenis surat**: 20 jenis (kode 01–20), singkatan ikut token `{singkatan}`.

### Pembaruan v4.1
- Perbaikan: menu biru (sidebar) kini bisa di-scroll bila menunya panjang / layar pendek.
- Fitur: tombol **Unduh semua (ZIP)** di Manajemen dokumen. Isi ZIP berfolder `Lembaga/Kode - Jenis surat/Nomor surat.pdf` plus `daftar-dokumen.csv`. Mengikuti filter yang aktif, opsional hanya yang terverifikasi, melewati dokumen yang masih menunggu ACC tembusan (maks. 300 PDF per unduhan).

### Pembaruan v4.2 (UI/UX)
- Notifikasi toast (sukses/peringatan/gagal) menggantikan `alert()`; dialog konfirmasi menggantikan `confirm()`.
- Manajemen dokumen: menu "Ekspor / Unduh", bilah progres ZIP + tombol Batal, chip filter aktif, empty state.
- Pengaturan Super Admin dibagi tab (Footer QR, WhatsApp, Daftar tembusan).
- Detail dokumen: banner "PDF terkunci" berisi progres ACC dan nama tembusan yang belum ACC.
- Navigasi HP: backdrop, tutup dengan Esc; skeleton loading; fokus keyboard terlihat; target sentuh 40px; kontras teks redup diperbaiki.

### Pembaruan v5
- **Jalankan `supabase/update-v5.sql`** (sekali, aman diulang; hanya menambah kolom/fungsi).
- Halaman Verifikasi publik kini menampilkan daftar tembusan dan status ACC (nama, jabatan, waktu ACC; tanpa nomor HP).
- WhatsApp tembusan: validasi nomor, tombol Salin pesan, penanda "terkirim", tombol WA juga di menu Tembusan (admin), dan "Uji kirim" di Pengaturan → WhatsApp.

### Pembaruan v6
- **Jalankan `supabase/update-v6.sql`** (sekali, aman diulang).
- Pesan WhatsApp sekretaris/admin ke penandatangan: templat diatur Super Admin (Pengaturan → WhatsApp), catatan tambahan per dokumen, validasi nomor, Salin pesan, penanda "terkirim", dan tombol Ingatkan di Dashboard memakai templat yang sama.

### Pembaruan v6.1
- QR footer disederhanakan: kini berisi tautan pendek `…/#/v/KODE10` (46 karakter, ±29×29 kotak, sebelumnya ±37×37) dengan koreksi galat L, dan blok QR sedikit diperbesar, sehingga lebih mudah dipindai kamera HP. QR lama (tautan UUID) tetap berlaku.

### Pembaruan v6.2
- Setelah "Simpan ke arsip" pada langkah tanda tangan terakhir, aplikasi langsung membuka WhatsApp ke tembusan pertama yang punya nomor sah (tab dibuka saat klik agar tidak diblokir peramban). Tembusan lainnya muncul sebagai daftar tombol WhatsApp di kartu hasil. Tanpa SQL baru (penanda "terkirim" memakai update-v5.sql bila sudah dijalankan).

### Pembaruan v7
- **Jalankan `supabase/update-v7.sql`** (sekali, aman diulang; menambah status tembusan `rejected` dan fungsi `reject_document_cc` / `reopen_document_cc`).
- Tembusan dapat **Tolak / minta revisi** dengan alasan wajib (halaman Tembusan). Dokumen tetap terkunci; admin/sekretaris dapat **Buka kembali**, tembusan tetap bisa ACC kemudian. Tercatat di Riwayat Aktivitas dan tampil di Detail dokumen & halaman Verifikasi ("Meminta revisi").
- Dashboard: panel **Tembusan belum ACC** (lebih dari batas pengingat atau minta revisi) dengan tombol WhatsApp pengingat.

### Pembaruan v7.1
- Nama berkas unduhan surat kini **"No Surat - Perihal.pdf"** (karakter terlarang seperti `/` diganti `-`), baik unduhan satu surat, hasil TTE, maupun di dalam ZIP.

### Pembaruan v7.2
- Setelah sekretaris **Upload dan hitung SHA-256**, aplikasi langsung membuka WhatsApp ke penandatangan (nomor dari Database Pengurus) dengan templat pesan Super Admin. Ada centang untuk mematikan buka-otomatis dan daftar tombol WhatsApp/Salin di bawah formulir. Berurutan: penandatangan pertama; bebas urutan: semua. Tanpa SQL baru.

### Pembaruan v7.4 (disempurnakan di v7.5)
- Animasi/transisi halus: perpindahan halaman (fade + geser 6px), tombol (naik 1px saat hover, menekan saat klik), kartu statistik, menu samping, dialog (muncul membesar ringan), menu Ekspor, baris tabel, fokus input. Semua ≤ 0,25 detik dan otomatis mati bila perangkat memakai "kurangi gerakan" (prefers-reduced-motion). Hanya CSS + satu pembungkus rute.

### Pembaruan v7.5
- Animasi dibuat lebih nyaman: tanpa animasi pada baris tabel (tidak berkedip saat mencari/memfilter), tanpa efek melayang pada kartu dan menu, hover hanya di perangkat bermouse, durasi 0,12–0,18 detik, transisi warna saja untuk tombol/menu, dan "kurangi gerakan" mematikan semuanya.

### Pembaruan v7.6
- Perbaikan error TypeScript mode `strict` pada upload (`docId` bisa `null`) yang membuat `npm run build` gagal pada v7.2–v7.5, sehingga fitur WhatsApp setelah upload tidak ikut ter-deploy. Pastikan `npm run build` selesai tanpa error sebelum deploy.

### Pembaruan v8 (gabungan dengan signature-hub-hmte-v2)
- Menggabungkan versi v2 (tema biru-navy + teal, menu samping berkelompok, istilah **Badan/Departemen**, warna kelompok lebih kalem, placeholder pesan `{badan}`) dengan fitur v7.1–v7.6: nama unduhan "No Surat - Perihal.pdf", WhatsApp otomatis setelah upload (v7.6 memuat perbaikan error build `strict`), animasi halus, tolak/revisi tembusan, dan pengingat tembusan.
- Tidak ada SQL baru dibanding v7. Placeholder lama `{lembaga}` tetap dikenali.

### Pembaruan v8.1
- Gerakan mengikuti panduan: easing **ease-out**, **stagger 50 ms** per item (kartu statistik, menu samping, daftar), **press 0,96 + pegas** pada tombol, durasi **200–300 ms**, dan **origin dari tombol** (dialog membesar dari titik yang diklik; menu Ekspor dari tombolnya). Semua mati otomatis bila perangkat memakai "kurangi gerakan".
- UI lebih bersih: latar dan menu samping datar (tanpa gradasi/bayangan berat), ikon menu tanpa kotak timbul, kartu datar dengan garis tipis, tombol utama solid, banner hero polos, tabel lebih lega dengan judul kolom tanpa huruf kapital. Hanya CSS + `src/lib/motionOrigin.ts`.

### Pembaruan v8.2
- Pelengkap gerakan sesuai panduan (easing ease-out, stagger 50 ms/item, press 0.96 + pegas, durasi 200–300 ms, origin dari tombol): tekan 0.96 kini berlaku juga untuk chip, tab, menu, dan item menu samping; stagger untuk item menu Ekspor, chip filter, dan baris tabel; dialog tumbuh dari titik tombol dengan skala awal 0.92.

### Pembaruan v10: logo HMTE, logo di QR footer, ukuran teks footer
- **Logo situs**: `public/logo.png` (sidebar, halaman login/registrasi/verifikasi) serta ikon tab browser (`favicon.png`, `apple-touch-icon.png`). Ganti berkas-berkas itu bila logo berubah.
- **Logo di tengah QR footer**: tertanam di `src/lib/logoData.ts` (PNG 128 px). QR memakai koreksi kesalahan level M dan logo seluas ~7% area QR (lebar ~27% QR); kotak QR dibuat sebesar mungkin pada tinggi footer agar mudah dipindai, sehingga tautan verifikasi tidak berubah dan QR tetap dapat dipindai. Dapat dimatikan Super Admin (Pengaturan -> Footer QR) untuk kembali ke QR paling sederhana.
- **Ukuran teks footer**: Super Admin mengatur ukuran huruf (5-16 pt, pada lebar footer 17 cm) beserta pratinjau langsung. Kosong = otomatis mengikuti tinggi footer. Jika teks tidak muat, ukuran diperkecil otomatis agar tidak terpotong.
- Pengaturan baru disimpan di `app_settings` (`footer_font_pt`, `footer_qr_logo`) tanpa mengubah tabel. `supabase/update-v8.sql` bersifat opsional: membatasi kedua kunci itu hanya untuk Super Admin.
- Ukuran logo di QR dapat diatur Super Admin (12-40% lebar QR, bawaan 27%; kunci `footer_qr_logo_pct`). Di atas 33% QR otomatis memakai koreksi kesalahan H sehingga lebih rapat dan lebih sulit dipindai.

### Pembaruan v11: Template Surat (.docx)
- Menu **Template Surat** (grup Dokumen): semua pengguna aktif (super admin, admin, sekretaris, penandatangan) dapat mencari, memfilter menurut jenis surat, dan mengunduh template .docx (satuan atau semua sekaligus dalam ZIP).
- **Hanya Super Admin** yang dapat menambah, mengganti file (versi naik otomatis), mengubah nama/jenis/keterangan, menonaktifkan (disembunyikan dari pengguna lain), dan menghapus template. Dijaga juga oleh RLS database.
- Tombol **Buat template awal** membuat kerangka .docx untuk jenis surat 01-20 yang belum punya template (kop, nomor, isian [berwarna kuning], ruang tanda tangan). Ganti dengan format resmi lewat **Ubah**.
- **Wajib:** jalankan `supabase/update-v9.sql` (tabel `letter_templates` + bucket privat `templates`). Murni penambahan; tidak menyentuh tabel/data yang sudah ada.
- **v11.1:** template dikelompokkan menurut **badan/departemen** (kelompok "Umum" lebih dulu), lalu **jenis surat** (01-20). Super Admin memilih badan/departemen saat menambah/mengubah template; ZIP unduh-semua berisi folder `badan/jenis`. Jalankan `supabase/update-v10.sql` (menambah kolom `group_id`, opsional/aman).
- **v11.2 Palet warna HMTE** per badan/departemen: HMTE #0B1F3A (Midnight Navy), BPH #344054 (Charcoal Gray), RISTEK #D93636 (Crimson Red), PSDM #E9B923 (Golden Yellow), EKBIS #249B62 (Emerald Green), KOMINFO #2477C9 (Electric Blue). Warna dipakai di tab/penanda badan-departemen pada Manajemen Dokumen dan Template Surat. Untuk badan/departemen yang sudah ada, Super Admin menekan **Terapkan palet warna HMTE** di panel Kelola Badan/Departemen (hanya mengubah kolom warna); badan/departemen baru dari tombol contoh langsung memakai palet.
- **v11.3 Dashboard berwarna:** grafik "Surat per bulan" ditumpuk menurut badan/departemen (dapat dialihkan ke tampilan per status), panel baru "Surat per badan/departemen" dengan batang berwarna palet, dan "Dokumen terbaru" menampilkan kolom badan/departemen.
- **v11.4:** opsi "Pasang footer QR di semua halaman" pada Penandatanganan kini aktif secara bawaan (dapat dimatikan per sesi).
- **v11.5 Tolak / revisi lewat WhatsApp:**
  - Setiap pesan WhatsApp permintaan tanda tangan dan pesan ke tembusan kini memuat tautan **tolak/revisi** (`...&aksi=tolak` membuka dialog penolakan langsung setelah login) serta petunjuk membalas `TOLAK: <alasan>`. Placeholder baru `{tolak}` pada templat menentukan posisinya; templat lama tanpa `{tolak}` otomatis ditambah di akhir pesan.
  - Setelah penandatangan/tembusan menolak di aplikasi, muncul tombol **Kabari sekretaris lewat WhatsApp** (pesan terisi nomor surat, perihal, alasan) ke nomor yang diatur Super Admin di Pengaturan → WhatsApp → *Nomor WhatsApp sekretaris/admin*.
  - Bila penerima membalas lewat WhatsApp, sekretaris/admin menekan **Catat penolakan WA** di Detail dokumen (baris penandatangan yang menunggu atau tembusan yang menunggu ACC) dan menempel alasannya. Tercatat di Riwayat Aktivitas sebagai via WhatsApp atas nama penerima.
  - **Wajib:** jalankan `supabase/update-v11.sql` (fungsi `reject_document_via_wa`, `reject_document_cc_via_wa`, kunci pengaturan `wa_admin_phone`). Aman diulang; tidak mengubah data lama. Prasyarat: `update-v7.sql`.
  - Catatan: WhatsApp dibuka lewat tautan `wa.me` (bukan WhatsApp API), jadi aplikasi tidak membaca balasan otomatis; pencatatan balasan dilakukan manual oleh sekretaris.
- **v11.6 Penomoran otomatis dengan dropdown:** format resmi **nomor urut.kode subjek surat / kode profil lembaga / kode objek surat / bulan romawi / tahun**, mis. `001.02/BPH-HMTE/IN/XI/2026` (001 = urutan surat lembaga; 02 = Surat Keputusan; BPH-HMTE = profil lembaga; IN = surat keluaran internal, EX = eksternal; XI = bulan; 2026 = tahun).
  - Pada Unggah dokumen (Manajemen Dokumen) dan Penandatanganan (admin) ada dropdown **Format nomor**, **Objek surat (IN/EX)**, **Bulan**, **Tahun**, di samping Jenis surat (kode 01-20) dan Badan/Departemen. Nomor terisi otomatis dan tetap dapat diubah manual; "Kembali ke nomor otomatis" mengisi ulang. Format bawaan dropdown adalah format resmi; "Format sebelumnya" mengikuti format badan/departemen atau Pengaturan.
  - Token baru: `{sifat}` (IN/EX) dan `{profil}` (kode badan/departemen + `-HMTE`: BPH -> BPH-HMTE; HMTE tetap HMTE; kode yang sudah memuat `-` dipakai apa adanya). Dengan format resmi, nomor urut = **jumlah surat yang sudah ada di badan/departemen itu + 1** (semua jenis, status, dan waktu; tanpa reset bulanan/tahunan), jadi 001 = surat pertama lembaga; nomor yang sudah dipakai dilewati. Bila surat dihapus, jumlahnya turun sehingga nomor dapat terpakai lagi. Format lain tetap memakai penghitung lama.
  - **Wajib:** jalankan `supabase/update-v12.sql` (aman diulang; dokumen lama tidak berubah). Di dalamnya ada dua baris opsional (dikomentari) untuk menjadikan format resmi sebagai bawaan seluruh lembaga. Tanpa file itu aplikasi tetap jalan dengan penomoran lama.
- **v11.7 Tanda tangan jadi vektor bertinta pulpen:** saat membubuhkan tanda tangan, bitmap PNG (dari database, unggahan, atau digambar) otomatis **dijiplak menjadi vektor** di peramban dan digambar sebagai kurva Bezier di PDF, sehingga tajam di zoom berapa pun dan saat dicetak.
  - Yang dijiplak adalah **kontur goresan** (bukan garis tengah), jadi **ketebalan goresan sama** dengan aslinya (diuji: selisih luas tinta < 1%). Latar putih/transparan, lubang (mis. huruf o, a), dan titik terpisah ditangani; bintik noise sangat kecil dibuang.
  - **Kesan pulpen asli:** lingkaran tinta tipis yang meresap di luar tepi dan tepi goresan sedikit lebih gelap (tinta menumpuk di tepi), tanpa mengubah warna dasar tinta (diambil dari warna rata-rata tanda tangan).
  - Berkas di database **tidak diubah** (tetap PNG); jiplakan dibuat saat pembubuhan. Ada kotak centang "Jiplak jadi vektor bertinta pulpen" di langkah Tanda tangan (aktif secara bawaan) beserta pratinjau; bila dimatikan atau jiplakan gagal, bitmap asli dipakai seperti sebelumnya.
  - Tidak perlu migrasi SQL. Ukuran PDF bertambah sekitar 5-20 KB per tanda tangan per halaman.
  - **Pratinjau selalu mengikuti perubahan:** tanda tangan di panel "Pratinjau & posisi" memakai tampilan vektor bertinta yang sama dengan hasil PDF (berubah langsung saat kotak centang diganti atau tanda tangan diganti). Pada mode "Lihat hasil", perubahan apa pun (tanda tangan, mode vektor, posisi/ukuran, nomor surat, nama/jabatan, teks footer) memperbarui dokumen hasil otomatis setelah jeda singkat; pada mode "Atur posisi" muncul pengingat bila hasil sudah usang.
  - **Perbaikan pratinjau QR:** bila "Pasang footer QR di semua halaman" aktif, blok QR kini tampil di semua halaman pada panel pratinjau (sebelumnya hanya di halaman footer, padahal PDF hasil sudah benar). Menggeser atau mengubah ukuran satu salinan menggerakkan semuanya.
- **v11.8 Penegasan format nomor per badan/departemen:** format `{no}.{jenis}/{Instansi}-HMTE/{IN/EX}/{bulan_romawi}/{tahun}` kini dikenali apa adanya. Nama token tidak peka huruf besar/kecil, dengan alias `{Instansi}` = `{kode}` (mis. BPH) dan `{IN/EX}` = `{sifat}`. Pada format ini `{no}` = **jumlah surat yang sudah ada di badan/departemen itu + 1** (masing-masing badan/departemen menghitung sendiri).
  - `supabase/update-v12.sql` (jalankan ulang) kini juga menjadikan format resmi `{no}.{jenis}/{profil}/{sifat}/{bulan_romawi}/{tahun}` sebagai bawaan Pengaturan dan semua badan/departemen yang formatnya masih bawaan lama/kosong (format kustom tidak ditimpa). Format milik badan/departemen mengalahkan format Pengaturan, jadi keduanya diperbarui. `{profil}` = kode + `-HMTE` (HMTE tetap HMTE, tidak menjadi HMTE-HMTE).

- **v12.1 Impor template resmi (ZIP/DOCX):** di menu Template Surat, Super Admin menekan **Impor ZIP/DOCX** lalu memilih berkas `Template_Surat_<KODE>.zip` (boleh banyak sekaligus) atau `.docx` satuan. Nama berkas `NN_..._KODE.docx`: `NN` = jenis surat (01-20), `KODE` = kode badan/departemen (BPH, EKBIS, HMTE, KOMINFO, PSDM, RISTEK; harus sama dengan kolom Kode di Kelola Badan/Departemen). Template yang sudah ada (badan/departemen + jenis sama) diperbarui dan versinya naik; yang belum ada ditambahkan. Berkas dibaca langsung di peramban (tanpa pustaka), tidak ada SQL baru (butuh `update-v9.sql` dan `update-v10.sql`).

## v12.3 — Barcode & halaman verifikasi sertifikat

- Dokumen berjenis **16 · Sertifikat** distempel dengan **barcode saja** (QR persegi, logo HMTE di tengah, tanpa kode/tulisan footer), bawaan **4 × 4 cm**, satu halaman. Ukuran diatur Super Admin: Pengaturan → tab Footer → "Barcode sertifikat" (2–10 cm, kunci `cert_qr_cm` di `app_settings`).
- Barcode mengarah ke halaman khusus `…/#/sertifikat/KODE10` (publik): "Sertifikat Terverifikasi", judul, nomor, tanggal terbit, kode, SHA-256, dan tombol **Unduh sertifikat** (selama "akses publik" dokumen aktif — bawaan aktif).
- Memakai fungsi `verify_document` yang sudah ada; tidak ada tabel/kolom baru. SQL opsional: jalankan ulang `update-v8.sql` atau `update-v11.sql` agar kunci `cert_qr_cm` masuk daftar pengaman (bila trigger itu dipasang).
- Dokumen non-sertifikat tidak berubah (footer lama + `#/v/KODE`).

## v12.4 — Warna badan/departemen
Warna palet HMTE (HMTE #0B1F3A, BPH #344054, RISTEK #D93636, PSDM #E9B923, EKBIS #249B62, KOMINFO #2477C9) kini diterapkan otomatis di seluruh tampilan, mengenali kode atau nama (mis. "Departemen Kominfo"), tanpa harus menekan tombol "Terapkan palet" dan tanpa mengubah database.

## v12.5 — Logo transparan
Kotak putih di belakang logo (sidebar/brand) dihapus; file logo/favicon sudah transparan sejak awal.

## v12.6 — Penamaan berkas
Semua unduhan (satuan, ZIP massal, tembusan, verifikasi, sertifikat, hasil TTE) kini bernama **"No Surat - Perihal.pdf"**. Karakter terlarang seperti "/" pada nomor surat diganti "-".

## v12.7 — Menu Template Surat lebih nyaman
Chip filter badan/departemen berwarna (dengan jumlah), pencarian + filter jenis dalam satu baris, tampilan **Daftar ringkas** (bawaan) atau **Kartu** (pilihan diingat), hanya bagian pertama yang terbuka saat tanpa filter, tombol admin dirapikan (menu "Alat admin" + ikon Ubah/Aktifkan/Hapus), tombol unduh ZIP menyesuaikan hasil filter. Tanpa perubahan database.

## v12.8 — Pratinjau & unduhan publik
- Halaman verifikasi (`#/v/KODE`) dan halaman sertifikat (`#/sertifikat/KODE`) menampilkan **Pratinjau** (di halaman) dan **Unduh** tanpa login. Unduhan memakai tautan `<a download>` agar tidak diblokir pop-up di HP.
- Syarat: dokumen berstatus Terverifikasi, "akses publik" aktif (bawaan aktif), dan (bila ada tembusan) semua tembusan sudah ACC.
- SQL opsional `supabase/update-v12-publik.sql` (aman diulang) memastikan izin baca publik di storage terpasang.

## v12.9 — Template surat
Chip badan/departemen dihapus; kembali memakai dropdown Badan/departemen + dropdown Jenis surat. Bagian per badan/departemen tertutup secara bawaan (terbuka otomatis saat mencari/memfilter). Tampilan bawaan: daftar ringkas.

## v12.10 — Tab badan/departemen ringkas
Tab filter di Manajemen Dokumen memakai nama singkat HMTE, BPH, RISTEK, PSDM, KOMINFO, EKBIS (nama lengkap tampil saat kursor diarahkan). Hanya tampilan; nama di database tidak berubah.

## v12.11 — Ikon badan/departemen
Setiap badan/departemen punya ikon: HMTE = logo, BPH = Landmark, RISTEK = Cpu, PSDM = Users, KOMINFO = Megaphone, EKBIS = TrendingUp (lainnya = ikon gedung). Tampil di tab & label Manajemen Dokumen, tabel dokumen, Kelola badan/departemen, grafik dashboard, dan daftar Template Surat. Komponen: `src/components/GroupIcon.tsx`.

## v12.12 — Pratinjau template surat
Tombol **Pratinjau** pada tiap template membuka tampilan surat (kop, logo, tabel, daftar, tab/titik dua, stempel) di dalam aplikasi, tanpa mengunduh. Dibuat tanpa pustaka tambahan (`src/lib/docxPreview.ts`, memakai `zipRead.ts`). Perkiraan tampilan; hasil akhir sesuai di Word. Diuji pada 134 berkas .docx (114 template resmi + 20 template awal): seluruh teks tampil.

## v12.13 — Pemberitahuan WhatsApp ke sekretaris
Setelah konfirmasi di aplikasi, muncul panel "Kabari sekretaris lewat WhatsApp" (nomor = Pengaturan → WhatsApp, `wa_admin_phone`) dengan pesan siap kirim untuk: (1) tembusan **ACC** (baru; memuat catatan dan sisa tembusan), (2) tembusan **revisi/tolak**, (3) penandatangan **revisi/tolak**. Pengiriman lewat tautan wa.me (dibuka oleh pengguna), tanpa API/biaya.

## v12.14 — Menu sidebar dapat diatur Super Admin
Pengaturan → tab **Menu sidebar**: centang menu yang tampil untuk **Sekretaris** dan **Penandatangan** (Admin/Super Admin selalu melihat semua; Dashboard & Akun Saya selalu tampil). Disimpan di `app_settings` kunci `sidebar_menu` (JSON daftar menu yang disembunyikan, jadi menu baru otomatis tampil). Hanya mengatur tampilan sidebar, bukan hak akses data. Tanpa SQL baru (opsional: jalankan ulang update-v8/v11.sql bila memakai trigger pengaman pengaturan).

## v12.22 — Konsistensi & perawatan
- **Status seragam:** `src/components/StateBlocks.tsx` menyediakan `ErrorNote` (pesan gagal, `role="alert"`), `ResultNote` (berhasil/gagal), `Loading` (pemintal + teks), `EmptyBox`/`EmptyRow` (tampilan kosong dengan judul dan petunjuk). Seluruh `<p className="error">`, "Memuat…" dan sel `.empty` buatan sendiri di halaman Surat Masuk, Pengurus, Dokumen, Template, Penandatanganan, Tembusan, Verifikasi, Pengaturan, Akun dan App.tsx diganti dengan komponen ini. Gaya baru ada di akhir `src/styles/lanjutan.css`.
- **ESignPage dipecah sebagian:** tipe + fungsi bantu → `esignUtils.ts`, kartu hasil → `ResultCard.tsx`, kartu langkah → `StepCard.tsx`. `ESignPage.tsx` turun dari 967 ke ±900 baris; logika status utama (stamp, arsip, tolak) sengaja belum dipindah.

## v12.23 — Nama baru & footer diatur Super Admin
- Nama aplikasi: **SISTEM ADMINISTRASI DIGITAL HMTE UM BANDUNG** (judul tab, sidebar, login, footer, metadata PDF, teks footer bawaan, halaman sertifikat, pesan WhatsApp).
- **Lebar, tinggi, ukuran huruf, logo dan teks footer** kini hanya diatur Super Admin: Pengaturan → Pengaturan Super Admin → Footer QR (kunci baru `footer_width_cm`, bawaan 17 cm; `footer_text` pindah ke sini). Di halaman Penandatanganan kolom ukuran dan teks footer dihapus; footer memakai pengaturan itu, posisi tetap bisa digeser pada pratinjau.
- `update-v8.sql`/`update-v11.sql`: kunci `footer_width_cm` dan `footer_text` ditambahkan ke daftar pengaturan khusus Super Admin (opsional; jalankan ulang update-v11.sql bila ingin dikunci di database).

## v12.24 — Perbaikan tampilan HP
Berkas baru `src/styles/mobile.css` (dimuat terakhir; hanya CSS, logika tidak berubah) + `viewport-fit=cover`:
- Input/select/textarea 16px dan tinggi 44px (iOS tidak lagi memperbesar layar saat mengetik); tombol, tab, ikon, kotak centang berukuran sentuh ≥ 44px.
- Dialog tampil sebagai *bottom sheet* (tombol aksi menempel di bawah, tinggi maks. 92% layar); toast, menu pop-up, sidebar, bilah atas menghormati area aman (poni/bar gestur); body terkunci saat sidebar terbuka.
- Kepala panel ditumpuk dengan tombol selebar layar; tab/filter satu baris yang bisa digeser; tabel biasa dapat digeser tanpa memotong sel; teks panjang (hash, URL) dipatahkan.
- Halaman Penandatanganan, Verifikasi, Sertifikat, Login, dan Dashboard dirapikan; layar ≤380px: kartu statistik satu kolom.

## v12.25 — Metode tanda tangan dapat diaktif/nonaktifkan
Pengaturan → Pengaturan Super Admin → tab **Metode tanda tangan**: centang Gambar / Unggah PNG / Database (minimal satu). Yang dinonaktifkan tidak tampil di langkah "Tanda tangan" halaman Penandatanganan; bila hanya satu aktif, pilihan tab disembunyikan. Disimpan di kunci `sig_methods` (kosong = semua aktif; tidak mengubah data lama). `update-v11.sql` memasukkan kunci ini ke daftar khusus Super Admin (opsional).

## v12.26 — Urutan pengurus menurut jabatan
Database Pengurus, pilihan penandatangan, dan daftar lain yang memakai data pengurus kini berurutan menurut jabatan (`src/lib/jabatan.ts`): Ketua Umum, Wakil Ketua Umum, Sekretaris Umum 1–2, Bendahara Umum 1–2, Kepala Departemen (Ristek, PSDM, Kominfo, Ekbis), lalu Sekretaris Departemen (urutan sama). Jabatan lain menyusul, diurutkan menurut nama. Hanya urutan tampilan; data tidak diubah.

## v12.27 — Template surat: tampilan lebih jelas + edit sekaligus
- **Edit sekaligus per badan/departemen (Super Admin):** tombol **Edit sekaligus** di header tiap badan/departemen. Pilih template (semua atau sebagian), lalu satu tindakan: aktifkan/nonaktifkan, pindahkan, salin ke badan/departemen lain (kode pada nama diganti otomatis), ubah jenis surat, ubah keterangan, cari & ganti pada nama (dengan pratinjau), atau hapus (butuh centang konfirmasi). Pindah/salin melewati jenis yang sudah ada di tujuan; hasil dilaporkan (diproses/dilewati/gagal). Hanya memakai tabel `letter_templates` dan bucket `templates` yang sudah ada; tidak ada perubahan database.
- **Tampilan:** bilah cari/filter menempel di atas saat menggulir; tombol buka/tutup semua bagian; bilah **cakupan jenis** (mis. 14/20 jenis) per badan/departemen; Super Admin melihat daftar kode jenis yang **belum ada template**, dan jumlah template nonaktif; tombol aksi ramah sentuh di HP.

## v12.28 — Sidebar untuk tamu (belum login)
Pengaturan → Pengaturan Super Admin → tab **Menu sidebar** → bagian **Menu sidebar untuk tamu**: centang menu yang terlihat oleh pengunjung yang belum masuk (Dashboard selalu tampil; tombol pintas "Hanya Dashboard & Verifikasi"). Bawaan: semua menu tampil seperti sebelumnya. Disimpan di kunci `sidebar_guest` (daftar menu yang disembunyikan).
**Wajib agar berlaku untuk tamu:** jalankan `supabase/update-v12-sidebar-tamu.sql` (aman diulang) di SQL Editor. Skrip ini hanya membuka baca baris `sidebar_guest` untuk pengunjung; pengaturan lain tetap tertutup. Tanpa skrip ini, tamu tidak dapat membaca pengaturan sehingga semua menu tetap tampil. Hanya mengatur tampilan sidebar, bukan akses halaman.

## v12.40 — Sekretaris dapat menghapus permanen surat
- Tombol **Hapus permanen** (dengan alasan wajib + ketik HAPUS, tercatat di Riwayat Aktivitas) kini juga tampil untuk **Sekretaris berstatus aktif**, bukan hanya admin. Pencabutan (Cabut) tetap khusus admin.
- **Wajib dijalankan sekali:** `supabase/update-v12-hapus-sekretaris.sql` (aman diulang). Isinya: fungsi `delete_document` dan trigger penjaga penghapusan kini mengizinkan sekretaris aktif; sekretaris hanya boleh menghapus file arsip yang sudah tidak dipakai dokumen mana pun (file yatim). Tanpa skrip ini tombol tampil tetapi database menolak.

## v12.41 — Batas Sekretaris Departemen
Akun **secretary** yang tertaut ke Database Pengurus dengan jabatan **"Sekretaris Departemen …"/"Sekdep …"** hanya dapat **membuat, mengedit, menghapus (termasuk hapus permanen)** dokumen di folder (badan/departemen) miliknya. Departemen dikenali dari kolom *Departemen* (atau jabatan): Riset/Ristek/Teknologi → RISTEK, Sumber Daya/PSDM → PSDM, Komunikasi/Informasi/Kominfo → KOMINFO, Ekonomi/Bisnis/Ekbis → EKBIS, lalu dicocokkan dengan kode/nama badan/departemen.
- Di aplikasi: unggah dikunci ke folder departemennya; tombol Edit/Hapus/Hapus permanen hanya pada dokumen departemennya; pindah-kelompok massal disembunyikan; detail dokumen departemen lain hanya-baca. Dokumen departemen lain tetap **terlihat** (dan ACC tembusan lintas departemen tetap berjalan).
- **Wajib dijalankan:** `supabase/update-v12-batas-sekdep.sql` (aman diulang; hanya fungsi + trigger penjaga, tanpa mengubah tabel/data). Trigger menolak insert/update/delete dokumen di luar folder untuk sekdep, jadi aturan berlaku walau lewat API.
- Sekretaris Umum, sekretaris yang tidak tertaut ke pengurus, admin, dan penandatangan tidak dibatasi. Sekdep yang departemennya tidak dikenali tidak dapat mengelola dokumen apa pun sampai kolom Departemen diisi.

### v12.42 — Penyetingan folder tiap Sekretaris Departemen
Pengaturan → Pengaturan Super Admin → tab **Sekretaris departemen**: daftar akun sekretaris, tiap akun punya pilihan **Otomatis** (dikenali dari jabatan/departemen), **Tidak dibatasi**, atau folder tertentu; status "Belum diatur" (merah) bila departemen tak dikenali. Disimpan di kunci `sekdep_map` (tidak mengubah tabel). Wajib menjalankan `supabase/update-v12-sekdep-setelan.sql` (setelah `update-v12-batas-sekdep.sql`) agar database memakai setelan ini; aplikasi dan database memakai urutan yang sama: setelan eksplisit lebih dulu, lalu pengenalan otomatis.

## v12.43 — Formulir "Unggah dokumen PDF" dirapikan
Dikelompokkan menjadi **Identitas surat**, **Berkas**, dan **Penandatanganan**; setiap kolom berikon (nomor, perihal, jenis, badan/departemen) dengan keterangan singkat di bawahnya sehingga kolom sejajar; pilihan berkas berupa kotak unggah besar yang menampilkan nama dan ukuran file; opsi WhatsApp berupa kartu berikon. Hanya tampilan; logika unggah tidak berubah.

## v12.44 — Hapus "tanpa badan/departemen" & arsip lintas periode
- Pilihan dan tab **Tanpa badan/departemen** dihapus (upload, edit dokumen, pindah massal, Dashboard). Badan/departemen kini wajib dipilih bila daftarnya ada. Dokumen lama yang masih kosong badan/departemennya tidak hilang: admin melihat pemberitahuan dengan tombol "Tampilkan" untuk memindahkannya. Badan/departemen yang masih berisi dokumen tidak bisa dihapus.
- **Periode kabinet** (Pengaturan Super Admin → tab "Periode kabinet"): nama + tanggal mulai/selesai, disimpan di setelan `periods`. Periode dokumen dihitung dari tanggal surat; tidak ada perubahan tabel. Ada validasi (tumpang-tindih, tanggal terbalik, nama kembar) dan tombol "Tambah dari data pengurus".
- Manajemen Dokumen: filter **Periode** (termasuk "Di luar periode"), kolom Periode di ekspor Excel/CSV, ZIP PDF dikelompokkan `Periode/Badan/Jenis`, indeks ZIP memuat kolom Periode.
- SQL: jalankan ulang `supabase/update-v11.sql` (menambah kunci `periods` ke daftar setelan khusus Super Admin; aman diulang).

## v12.45 — Pedoman Administrasi
- Menu baru **Pedoman Administrasi** (`/pedoman-administrasi`, kelompok "Referensi", ikon BookOpen) dan detail langsung `/pedoman-administrasi/:id`. Hanya untuk akun aktif; Super Admin dapat menyembunyikannya per peran di Pengaturan → Menu sidebar.
- 5 kategori (A–E) berbentuk kartu, pencarian judul + ringkasan + isi, penanda **Terbaru** (dibuat/diubah ≤ 30 hari), **Favorit** per pengguna, daftar isi otomatis dari `## judul bagian`, navigasi pedoman sebelumnya/berikutnya, **Lihat PDF** (PdfViewer yang sudah ada) dan **Unduh PDF**.
- Pengelola (Super Admin, Admin, Sekretaris aktif): tambah/ubah/hapus, pindah kategori, unggah/ganti/lepas PDF (divalidasi: ekstensi, tipe, maks. 20 MB, tanda `%PDF-`), status terbit/draf. Tombol **Isi pedoman awal** memasukkan 38 topik contoh yang dapat diubah; tidak menimpa yang sudah ada.
- Isi pedoman disajikan tanpa HTML mentah (aman dari XSS).
- SQL: jalankan `supabase/update-v12-pedoman.sql` (tabel `guide_articles`, `guide_bookmarks`, bucket privat `guides`, RLS). Aditif dan aman diulang; fitur lama tidak disentuh.

## v12.49 — Perbaikan tombol "Kirim WhatsApp" di Dashboard
- Di panel **Perlu tindakan Anda**, tombol "Kirim WhatsApp" sebelumnya hanya berpindah ke halaman Dokumen. Kini langsung membuka WhatsApp ke penandatangan berikutnya dengan pesan siap kirim (nomor dari Database Pengurus, kode negara dan templat dari Pengaturan), ditambah tombol **Salin** dan konfirmasi "sudah terkirim" yang menandai dokumen sehingga baris itu hilang dari daftar.
- Bila nomor HP kosong/tidak valid, tampil peringatan untuk mengisinya di Database Pengurus.
- Tidak ada perubahan SQL.

## v12.50 — Arsip Lintas Periode, Pedoman Administrasi seragam, Pengaturan khusus Super Admin
- Menu baru **Arsip Lintas Periode** (`/arsip-periode`, kelompok Dokumen): tab per periode kabinet (+ "Di luar periode") dengan jumlah, ringkasan, pencarian, filter badan/departemen dan status, tabel surat, tombol PDF, **Ekspor Excel**, dan **Unduh PDF (ZIP)** per periode (dikelompokkan `Periode/Badan`, maks. 60 PDF; surat yang menunggu ACC tembusan dilewati). Periode diatur Super Admin di Pengaturan → Periode kabinet.
- **Pedoman Administrasi**: tampilan kartu kategori dikembalikan seperti sebelumnya (v12.45); hanya ditambah penyaringan agar dokumen Pedoman Organisasi (AD/ART dst.) tidak ikut tampil di daftarnya.
- **Seluruh pengaturan hanya untuk Super Admin**: menu Pengaturan hanya tampil untuk Super Admin dan halamannya menolak peran lain. Di database jalankan `supabase/update-v12-setelan-superadmin.sql` (trigger dan RLS `app_settings`: semua kunci hanya dapat ditulis Super Admin; membaca tetap untuk semua).

## v12.51 — Perbaikan pop-up/dialog di HP
- Halaman di belakang tidak lagi ikut bergulir saat pop-up terbuka.
- Pop-up menjadi sheet penuh lebar tanpa celah di bawah (latar redup penuh layar, safe-area dihormati), dengan pegangan sheet, judul/isi lebih mudah dibaca, dan tombol berukuran nyaman sentuh (Konfirmasi di atas, Batal di bawah).
- Dialog formulir panjang menjaga tombol aksi tetap terlihat. Berlaku untuk semua dialog (hapus, pindah, ubah, tolak, dll.). Tidak ada perubahan SQL.

## v12.52 — Optimasi mode HP
- Tabel **Database Pengurus**, **Surat Masuk**, **Manajemen Akun**, dan **Riwayat Aktivitas** tetap berupa tabel di HP (dapat digeser ke samping), sesuai permintaan; sempat dijadikan kartu lalu dikembalikan.
- Font di HP diperkecil 1 angka dari ukuran desktop (mis. 13→12, 12→11, minimum 10 px; kolom isian tetap 16 px agar iOS tidak zoom) lewat blok di awal `src/styles/mobile.css`.
- Pratinjau PDF Pedoman ikut gulir halaman di HP dan ada tombol **Layar penuh** (tab baru).
- Tinggi layar memakai `dvh` (kerangka halaman dan dialog) agar tidak ada gulir berlebih saat bilah alamat tampil.
- Efek `:hover` (39 aturan) dibungkus `@media (hover: hover)` agar tidak "menempel" di layar sentuh.
- Catatan pemeliharaan di `mobile.css`: aturan HP baru ditulis di berkas itu, yang wajib diimpor terakhir. Aturan HP lama di berkas lain tidak dipindahkan agar tidak ada regresi tampilan. Tidak ada perubahan SQL.

### v12.52 — Impor ZIP PDF ke Arsip Lintas Periode
- Tombol **Impor ZIP** (admin/sekretaris) di menu Arsip Lintas Periode: baca ZIP berisi PDF (hasil "Unduh PDF (ZIP)" dikenali: folder `Periode/Badan`, nama `Nomor - Perihal.pdf`), pratinjau per berkas yang dapat disunting (nomor, perihal, tanggal, badan/departemen), "Terapkan ke semua" periode/badan, validasi (PDF asli, maks. 10 MB, nomor wajib dan tidak ganda, tanggal tidak di masa depan), lalu simpan sebagai dokumen berstatus **Diarsipkan**. Periode mengikuti tanggal surat. Maks. 100 PDF per impor. Tidak ada perubahan SQL.

## v12.56 — Pop-up selalu di tengah layar
- Semua dialog (hapus, ubah, pindah, tolak, pratinjau template, dll.) kini berada tepat di tengah layar, baik di laptop maupun HP; sebelumnya di HP berupa sheet dari bawah. Latar redup menutupi seluruh layar, halaman di belakang tidak bergulir, area aman HP dihormati, dialog panjang digulir di dalam kotaknya dengan tombol aksi tetap terlihat. Tidak ada perubahan SQL.

## v12.57 — Dialog tidak lagi terpotong/bergeser (laptop dan HP)
- Penyebab: dialog (`position: fixed`) berada di dalam wadah halaman yang beranimasi, sehingga peramban memperlakukan wadah itu sebagai "layar" dialog: latar redup hanya menutupi sebagian halaman dan kotak dialog terpotong di atas.
- Perbaikan: semua dialog kini dirender langsung di `<body>` (komponen `Portal`), dan animasi masuk halaman tidak lagi mempertahankan transform sesudah selesai. Dialog selalu mengikuti layar penuh dan berada di tengah. Tidak ada perubahan SQL.
- v12.58: animasi masuk baris tabel, chip, dan menu juga tidak lagi mempertahankan transform sesudah selesai, sehingga menu yang `position: fixed` di HP (mis. menu Ekspor) tidak terjebak di dalam baris/wadah beranimasi.

## v12.59 — Arsip Lintas Periode: daftar periode → folder
- Halaman kini menampilkan **daftar periode** (kartu dengan garis warna, ikon, rentang tanggal, bar jumlah terverifikasi, dan jumlah surat). Klik periode untuk membuka **tampilan folder** seperti Manajemen Dokumen: bagian badan/departemen yang bisa dibuka-tutup dengan jumlah surat, berisi tabel surat. Dari dalam folder: cari, filter status, Ekspor Excel, Unduh PDF (ZIP) khusus periode itu, dan Impor ZIP. Tidak ada perubahan SQL.

## v12.66 — Performa, pengujian otomatis, pencarian global
- **Pemuatan per halaman**: semua halaman besar kini dimuat dengan `React.lazy` saat dibuka; pustaka berat (pdf-lib, pdfjs, docx-preview, Supabase, React) dipisah menjadi chunk sendiri di `vite.config.ts`. Bundel awal jauh lebih kecil.
- **Pengujian otomatis**: `npm test` menjalankan `tests/lib.test.mts` (Node bawaan, tanpa paket tambahan) untuk urutan jabatan, batas Sekdep, periode, nama berkas, menu sidebar, pemilihan sekretaris, dan pencarian global.
- **Pencarian global**: ikon kaca pembesar di bilah atas (atau Ctrl/⌘+K, atau tombol `/`). Mencari nomor surat, perihal, penandatangan, nama/NIM/jabatan pengurus, dan nama halaman. Hasil membuka halaman terkait dengan kotak pencarian terisi (`?q=`).
- Tidak ada perubahan database.

## v12.67 — Sertifikat massal, cadangan, panduan, notifikasi HP, perapian
- **Sertifikat massal**: (1) boleh dipakai **Sekretaris** (selain Admin/Super Admin; Sekretaris Departemen tetap dibatasi trigger database ke departemennya); (2) langkah baru **Nama peserta**: impor Excel/CSV (kolom "Nama" atau kolom pertama) atau tempel satu nama per baris; kotak "Nama" dapat digeser di pratinjau dan nama ditempel otomatis di tiap halaman; (3) **dapat dilanjutkan**: kemajuan (pengaturan, nama, jumlah terbit) disimpan di peramban; setelah halaman ditutup, pilih PDF yang sama (nama berkas & jumlah halaman sama) dan penerbitan lanjut dari nomor berikutnya setelah nomor sebelumnya dicek ada di database. Unduhan hanya memuat sertifikat sesi berjalan.
- **Cadangan data**: Pengaturan → Super Admin → Cadangan data. ZIP berisi JSON per tabel + berkas PDF, semua periode atau satu periode. Hanya membaca data; tidak mengubah database.
- **Panduan Pengguna**: menu baru `/panduan` (Sekretaris, Penandatangan, Admin); dapat disembunyikan per peran di pengaturan menu.
- **Notifikasi HP**: surat baru yang perlu ditandatangani **atau di-ACC** kini muncul sebagai kartu di bawah layar HP dan tetap tampil sampai ditutup (sebelumnya disembunyikan di HP).
- Tes otomatis bertambah (`npm test`). Tidak ada SQL baru.

## v12.68 — Perbaikan WhatsApp & notifikasi, sertifikat kepengurusan per periode
**Fitur**
- **Sertifikat kepengurusan 1 periode**: Arsip Lintas Periode → folder periode → *Cetak sertifikat pengurus*. Unggah 1 PDF template (halaman 1 dipakai untuk semua orang); nama dan **jabatan** tiap pengurus ditempel otomatis (urut jabatan), plus nomor & barcode verifikasi. 1 orang = 1 sertifikat; kemajuan dapat dilanjutkan. Perihal dokumen otomatis memuat nama ("… — Nama").
- **Impor pengurus (Excel) di Arsip Lintas Periode**: bagian "Pengurus periode ini" di folder periode. Kolom: Nama, Jabatan (wajib), NIM, Departemen, Telepon, Status. Periode yang sudah berakhir otomatis berstatus *Diarsipkan*, yang berjalan *Aktif*. NIM yang sama boleh ada di periode berbeda (cek ganda hanya di dalam periode itu). Pengurus dikaitkan ke periode lewat kolom periode (cocok dengan nama periode atau nama kabinetnya).
**Perbaikan**
- **WhatsApp TTE berurutan**: (1) tab WhatsApp kini selalu disiapkan saat dokumen bertahap; (2) nomor penerima dicari lewat data pengurus atau akun tertaut; (3) pesan menyebut urutan ("Giliran Anda, urutan ke-2 dari 3. Sudah ditandatangani: …"); (4) setelah WhatsApp terbuka, langkah berikutnya otomatis ditandai *sudah diberi tahu* sehingga Dashboard sekretaris tidak lagi menagih. **Penanda ini butuh `supabase/update-v18-wa-berurutan.sql`** (tambahan, aman dijalankan ulang). Tanpa SQL itu, fitur lain tetap jalan.
- **Semua pesan WhatsApp otomatis**: "Ditolak/revisi/ACC" (balasan ke sekretaris) dan "Terlambat" kini punya sakelar *Otomatis* di Pengaturan. Balasan tolak/ACC langsung membuka WhatsApp. Pengingat terlambat: tombol **Ingatkan berikutnya (n)** di Dashboard; tiap klik membuka satu penerima (yang sudah diingatkan hari ini dilewati). Peramban tidak mengizinkan kirim tanpa klik, jadi tombol Kirim di WhatsApp tetap ditekan manual.
- **Pop-up notifikasi**: muncul setiap kali web dibuka/dimuat ulang (selama ada surat perlu ditandatangani atau di-ACC), tidak lagi hanya sekali per surat. Di HP tetap sampai ditutup.

## v12.69 — Menu Sertifikat Pengurus (desain tetap dari Super Admin)
- **Menu baru "Sertifikat Pengurus"** (grup Dokumen; Admin, Sekretaris, Super Admin). Pilih periode → daftar pengurus periode itu (urut jabatan) → *Terbitkan semua*: 1 pengurus = 1 sertifikat (nama + jabatan + nomor + barcode verifikasi), diarsipkan sebagai dokumen terverifikasi. Posisi tidak dapat diubah di sini.
- **Desain tetap**: tab **Desain template** (khusus Super Admin) — unggah PDF template sekali, seret posisi nama, jabatan, nomor, dan barcode, atur format nomor bawaan, lalu *Simpan desain*. Desain tersimpan di pengaturan `cert_pengurus`, berkas PDF di bucket `templates`. Sebelum desain ditetapkan, menu tetap bisa dipakai dengan unggah PDF manual.
- Tombol "Cetak sertifikat pengurus" di folder periode (Arsip Lintas Periode) kini membuka menu ini dengan periode terpilih.
- **SQL wajib sekali**: `supabase/update-v19-sertifikat-pengurus.sql` (bucket `templates` menerima PDF; tambahan, aman dijalankan ulang).

## v12.70 — Tombol aksi tabel satu baris
- Tombol di kolom aksi tabel (Database Pengurus: akun/Edit/Hapus, Ganti/Hapus TTE; Manajemen Dokumen: Detail/Unduh/Cabut/Hapus permanen) kini selalu satu baris; tabel yang lebih lebar dapat digeser mendatar. Hanya CSS.

## v12.71 — Perbaikan tampilan
- **Pengaturan → Sekretaris departemen**: baris tidak lagi menyempit (nama terpotong per huruf); nama | pilihan folder 2 kolom, label status di baris sendiri.
- **HP – Pengaturan Super Admin**: halaman tidak lagi lebih lebar dari layar (panel & tab dibatasi lebar layar).
- **HP – menu samping**: kotak pencarian/filter Template Surat (bilah lengket) tidak lagi menimpa menu samping yang terbuka (urutan tumpukan diperbaiki).
- Hanya CSS.

## v12.72 — Penyempurnaan tampilan
- Kolom Penandatangan: nama pada chip selalu satu baris (lebar menyesuaikan panjang nama).
- Arsip Lintas Periode: di tiap badan/departemen kini ada **subfolder per jenis surat** (seperti Manajemen Dokumen).
- Desain Sertifikat Pengurus: panel samping dirapikan (langkah singkat, kolom format nomor + digit, contoh nomor langsung, jarak antar elemen).

## v12.73 — Sertifikat Pengurus: mode Pratinjau / Cetak / Desain dengan izin
- Menu Sertifikat Pengurus kini punya 3 mode. **Pratinjau**: dapat dibuka semua pengguna yang login (pilih periode & pengurus, lihat hasilnya di template; hanya melihat, nomor/barcode contoh). **Cetak** dan **Desain template**: hanya untuk peran yang diizinkan Super Admin di **Pengaturan → Super Admin → Sertifikat Pengurus** (Super Admin selalu boleh). Bawaan: Cetak = Admin & Sekretaris; Desain = hanya Super Admin.
- **SQL**: `supabase/update-v20-izin-sertifikat.sql` — izin Desain dijaga database (kunci pengaturan `cert_pengurus` dan berkas `templates/sertifikat-pengurus/` boleh ditulis peran yang diizinkan). Izin Cetak mengatur tampilan; penerbitan dokumen tetap mengikuti aturan tabel `documents`. Tanpa SQL ini, peran selain Super Admin tetap tidak dapat menyimpan desain.
- Tamu (belum login) tidak dapat melihat pratinjau karena data pengurus hanya terbaca setelah login.

## v12.74 — Pratinjau bersih
- Pratinjau Sertifikat Pengurus (dan tampilan Cetak dengan desain tetap) kini menampilkan nama, jabatan, nomor, dan barcode apa adanya: tanpa bingkai biru, label, penggeser, maupun bilah halaman. Mode Desain template tetap dapat digeser.


## v12.83 — Tema Cerah / Gelap / Bawaan sistem
- Tombol tema (ikon matahari/bulan) di bar atas, tersedia juga untuk tamu: **Cerah**, **Gelap**, **Bawaan sistem** (mengikuti Windows/HP dan berubah otomatis). Pilihan disimpan di peramban (`localStorage: hmte-theme`).
- Tema gelap bernuansa Windows 11 (abu-abu hangat `#202020` / kartu `#2b2b2b`, bukan hitam). Kertas PDF, QR, dan area tanda tangan tetap putih agar terbaca/dipindai.
- Warna CSS diubah menjadi variabel di `src/styles/tokens.css`; nilai terang sama dengan sebelumnya. Penyesuaian gelap ada di `src/styles/gelap.css`.
- Bar atas solid (tidak transparan); sidebar navigasi tetap biru di semua tema.
- Mode gelap: semua teks putih (kecuali warna status merah/hijau/kuning).
- Tidak ada perubahan database / SQL.
