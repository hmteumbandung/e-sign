import { BookOpen, FileText, Wallet, CalendarCheck, Building2 } from 'lucide-react';

type LucideIcon = typeof BookOpen;

export type CatKey = 'kesekretariatan' | 'persuratan' | 'keuangan' | 'kegiatan' | 'organisasi';
export type Guide = {
  id: string;
  category: CatKey;
  title: string;
  summary: string | null;
  body: string;
  pdf_path: string | null;
  pdf_name: string | null;
  pdf_size: number | null;
  published: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export const CATEGORIES: { key: CatKey; code: string; label: string; desc: string; icon: LucideIcon; color: string }[] = [
  { key: 'kesekretariatan', code: 'A', label: 'Administrasi Kesekretariatan', desc: 'Tata cara dan jenis surat resmi, penomoran, surat masuk/keluar, dan pengarsipan.', icon: BookOpen, color: '#2563eb' },
  { key: 'persuratan', code: 'B', label: 'Administrasi Persuratan', desc: 'Standar kop, tanggal, tujuan, penandatanganan, tembusan, lampiran, dan TTE.', icon: FileText, color: '#7c3aed' },
  { key: 'keuangan', code: 'C', label: 'Administrasi Keuangan', desc: 'RAB, laporan pertanggungjawaban, bukti transaksi, dan format laporan.', icon: Wallet, color: '#059669' },
  { key: 'kegiatan', code: 'D', label: 'Administrasi Kegiatan', desc: 'Proposal, TOR, rundown, daftar hadir, berita acara, sertifikat, dan LPJ.', icon: CalendarCheck, color: '#d97706' },
  { key: 'organisasi', code: 'E', label: 'Administrasi Organisasi', desc: 'Struktur, SK, mandat, notulensi, musyawarah, inventaris, dan arsip periode.', icon: Building2, color: '#dc2626' },
];
export const catOf = (k: string) => CATEGORIES.find((c) => c.key === k) || CATEGORIES[0];

/** Pedoman baru dianggap "Terbaru" bila dibuat atau diperbarui dalam rentang ini. */
export const NEW_DAYS = 30;
export const isNewGuide = (g: Pick<Guide, 'updated_at' | 'created_at'>, now = Date.now()) =>
  now - new Date(g.updated_at || g.created_at).getTime() < NEW_DAYS * 864e5;

export const MAX_PDF_MB = 20;
/** Validasi berkas PDF: ekstensi/tipe, ukuran, dan tanda tangan berkas (%PDF-). Mengembalikan pesan galat atau ''. */
export async function validatePdf(f: File): Promise<string> {
  if (!/\.pdf$/i.test(f.name) || (f.type && f.type !== 'application/pdf')) return 'Berkas harus berformat PDF.';
  if (f.size === 0) return 'Berkas kosong.';
  if (f.size > MAX_PDF_MB * 1024 * 1024) return `Ukuran PDF maksimal ${MAX_PDF_MB} MB.`;
  const head = new Uint8Array(await f.slice(0, 5).arrayBuffer());
  if (String.fromCharCode(...head) !== '%PDF-') return 'Isi berkas bukan PDF yang valid.';
  return '';
}

type Seed = { c: CatKey; t: string; s: string; b: string };
const NOTE = '\n\n## Catatan\nPedoman ini adalah acuan awal. Sesuaikan dengan AD/ART, GBHO, dan keputusan organisasi yang berlaku; pengelola dapat mengubahnya kapan saja.';

/** Isi awal pedoman (dapat diubah/dihapus pengelola). Format isi: "## Judul bagian", "- butir", "1. langkah", **tebal**. */
export const SEED: Seed[] = [
  // A. Kesekretariatan
  { c: 'kesekretariatan', t: 'Tata cara pembuatan surat resmi', s: 'Alur membuat, memeriksa, menandatangani, dan mengirim surat resmi.', b: '## Alur singkat\n1. Tentukan jenis surat dan tujuannya.\n2. Gunakan **Template Surat** yang sesuai di aplikasi.\n3. Ambil nomor surat otomatis di Manajemen Dokumen.\n4. Periksa isi, ejaan, tanggal, dan lampiran.\n5. Ajukan penandatanganan lewat menu Penandatanganan.\n6. Setelah selesai, kirim dan arsipkan.\n\n## Prinsip\n- Satu surat memuat satu pokok persoalan.\n- Bahasa baku, singkat, dan sopan.\n- Surat keluar harus ditandatangani pejabat yang berwenang.' + NOTE },
  { c: 'kesekretariatan', t: 'Format dan struktur surat organisasi', s: 'Bagian-bagian surat: kop, nomor, perihal, isi, penutup, tanda tangan.', b: '## Bagian surat\n1. Kop surat (nama organisasi, alamat, logo).\n2. Nomor, lampiran, dan perihal.\n3. Tanggal surat dan tempat.\n4. Alamat tujuan (Yth.).\n5. Salam pembuka.\n6. Isi: pembuka, inti, penutup.\n7. Salam penutup.\n8. Jabatan, tanda tangan, nama terang.\n9. Tembusan (bila ada).\n\n## Tata letak\n- Margin seragam, huruf mudah dibaca (mis. 12 pt).\n- Spasi antarparagraf konsisten.' + NOTE },
  { c: 'kesekretariatan', t: 'Penomoran surat', s: 'Aturan nomor surat dan cara memakai penomoran otomatis aplikasi.', b: '## Format nomor\nFormat bawaan: **{no}/HMTE/{bulan romawi}/{tahun}**. Format dan pengulangan nomor (bulanan/tahunan) diatur Super Admin.\n\n## Aturan\n- Nomor diambil dari aplikasi agar tidak ganda.\n- Nomor tidak dipakai ulang; surat batal tetap dicatat.\n- Nomor dapat diubah manual hanya bila ada alasan jelas.\n- Kode jenis surat dan badan/departemen mengikuti pengaturan aplikasi.' + NOTE },
  { c: 'kesekretariatan', t: 'Surat masuk dan surat keluar', s: 'Cara mencatat, mendisposisi, dan mengelola surat masuk dan keluar.', b: '## Surat masuk\n1. Terima dan beri tanda terima.\n2. Catat di menu **Surat Masuk** (pengirim, nomor, tanggal, perihal).\n3. Unggah salinan pindaian.\n4. Teruskan ke pengurus terkait untuk ditindaklanjuti.\n5. Balas bila diperlukan dan arsipkan.\n\n## Surat keluar\n1. Buat dan beri nomor.\n2. Tanda tangani (TTE).\n3. Kirim ke tujuan.\n4. Simpan arsip di Manajemen Dokumen.' + NOTE },
  { c: 'kesekretariatan', t: 'Surat undangan', s: 'Unsur dan contoh susunan surat undangan rapat atau kegiatan.', b: '## Unsur wajib\n- Nomor, lampiran, perihal (Undangan …).\n- Tujuan dan sapaan.\n- Hari, tanggal, waktu, tempat, dan acara.\n- Pakaian atau perlengkapan bila perlu.\n- Narahubung.\n\n## Tips\n- Kirim minimal 3 hari sebelum acara.\n- Cantumkan tembusan kepada pihak yang perlu mengetahui.' + NOTE },
  { c: 'kesekretariatan', t: 'Surat permohonan', s: 'Menyusun surat permohonan izin, dana, tempat, atau bantuan.', b: '## Susunan\n1. Pembuka: latar belakang singkat.\n2. Isi: hal yang dimohonkan secara jelas (apa, kapan, di mana, berapa).\n3. Penutup: harapan dan ucapan terima kasih.\n\n## Lampiran umum\n- Proposal atau TOR kegiatan.\n- Daftar kebutuhan atau RAB.\n- Identitas pemohon.' + NOTE },
  { c: 'kesekretariatan', t: 'Surat tugas', s: 'Surat yang menugaskan pengurus atau anggota untuk tugas tertentu.', b: '## Isi\n- Dasar penugasan (rapat, program kerja, atau keputusan).\n- Nama, NIM, jabatan yang ditugaskan.\n- Uraian tugas, tempat, dan waktu.\n- Masa berlaku dan pelaporan hasil.\n\n## Penandatangan\nDitandatangani Ketua Umum atau pejabat yang diberi kewenangan.' + NOTE },
  { c: 'kesekretariatan', t: 'Surat mandat', s: 'Surat pemberian kuasa mewakili organisasi.', b: '## Isi\n- Pemberi mandat dan penerima mandat (nama, jabatan, NIM).\n- Ruang lingkup mandat (acara/forum, waktu, tempat).\n- Batas kewenangan: apa yang boleh dan tidak boleh diputuskan.\n- Kewajiban melapor setelah selesai.\n\n## Catatan\nSurat mandat hanya berlaku untuk acara yang disebutkan.' + NOTE },
  { c: 'kesekretariatan', t: 'Surat keputusan', s: 'Menyusun SK: menimbang, mengingat, memutuskan, menetapkan.', b: '## Struktur SK\n1. Kop dan nomor SK.\n2. Judul "Surat Keputusan … tentang …".\n3. **Menimbang**: alasan dikeluarkannya SK.\n4. **Mengingat**: dasar aturan (AD/ART, GBHO, keputusan rapat).\n5. **Memutuskan / Menetapkan**: kesatu, kedua, dan seterusnya.\n6. Penutup: berlaku sejak tanggal ditetapkan.\n7. Tempat, tanggal, dan tanda tangan.\n\n## Catatan\nSetiap SK diarsipkan dan nomor tidak boleh ganda.' + NOTE },
  { c: 'kesekretariatan', t: 'Surat keterangan', s: 'Surat yang menerangkan status atau fakta tentang seseorang.', b: '## Isi\n- Identitas yang diterangkan (nama, NIM, jabatan).\n- Keterangan yang dinyatakan (mis. benar aktif sebagai pengurus periode …).\n- Tujuan penggunaan surat.\n- Masa berlaku bila perlu.\n\n## Aturan\nPastikan data sesuai database pengurus sebelum surat ditandatangani.' + NOTE },
  { c: 'kesekretariatan', t: 'Surat peminjaman', s: 'Peminjaman ruangan, alat, atau fasilitas.', b: '## Isi\n- Barang/ruang yang dipinjam, jumlah, dan keperluannya.\n- Tanggal dan jam pakai serta pengembalian.\n- Penanggung jawab peminjam.\n- Pernyataan menjaga dan mengganti bila rusak.\n\n## Tindak lanjut\nCatat serah terima dan pengembalian pada inventaris.' + NOTE },
  { c: 'kesekretariatan', t: 'Pengarsipan dokumen', s: 'Cara menyimpan dokumen agar mudah dicari dan aman.', b: '## Prinsip\n- Semua surat keluar yang sudah bertanda tangan diarsipkan di **Manajemen Dokumen**.\n- Kelompokkan per badan/departemen dan jenis surat.\n- Simpan juga surat masuk di menu Surat Masuk.\n\n## Praktik baik\n1. Beri judul dan nomor yang jelas.\n2. Unggah salinan final (PDF).\n3. Jangan menghapus dokumen yang sudah terverifikasi tanpa alasan tertulis.\n4. Unduh cadangan ZIP secara berkala.\n5. Di akhir periode, arsipkan menurut periode kabinet.' + NOTE },
  // B. Persuratan
  { c: 'persuratan', t: 'Standar kop surat', s: 'Ketentuan kop surat resmi organisasi.', b: '## Ketentuan\n- Memuat logo, nama organisasi, perguruan tinggi, dan alamat sekretariat.\n- Posisi di bagian atas, diberi garis pemisah.\n- Logo dan warna tidak diubah-ubah.\n- Kop departemen menyebut nama departemen di bawah nama organisasi.\n\n## Catatan\nGunakan template resmi dari menu Template Surat.' + NOTE },
  { c: 'persuratan', t: 'Standar penulisan tanggal dan nomor surat', s: 'Format penulisan tanggal dan nomor yang seragam.', b: '## Tanggal\n- Gunakan format: 12 Agustus 2026.\n- Tanggal surat = tanggal surat ditandatangani/dikeluarkan.\n\n## Nomor\n- Ikuti format nomor aplikasi, mis. 012/HMTE/VIII/2026.\n- Bulan ditulis angka romawi.\n- Jangan menulis nomor manual yang berpotensi ganda.' + NOTE },
  { c: 'persuratan', t: 'Standar tujuan surat', s: 'Cara menulis alamat tujuan dan sapaan.', b: '## Penulisan\n- Awali dengan **Yth.** lalu jabatan/nama dan instansi.\n- Tulis gelar dan nama lengkap dengan benar.\n- Bila tujuan banyak, gunakan "Yth. Daftar terlampir".\n- Tambahkan kata "di Tempat" bila satu kota.\n\n## Sapaan\nPakai salam pembuka dan penutup yang sopan dan seragam.' + NOTE },
  { c: 'persuratan', t: 'Standar penandatanganan', s: 'Siapa yang berhak menandatangani dan urutannya.', b: '## Aturan\n- Surat organisasi ditandatangani Ketua Umum dan Sekretaris Umum.\n- Surat departemen ditandatangani Kepala dan Sekretaris Departemen.\n- Bila berhalangan, gunakan surat mandat.\n\n## Urutan\nIsi urutan penandatangan di menu Penandatanganan (berurutan atau paralel) sesuai wewenang.' + NOTE },
  { c: 'persuratan', t: 'Standar tembusan', s: 'Penulisan dan penggunaan tembusan.', b: '## Aturan\n- Tembusan diletakkan di bawah tanda tangan.\n- Tulis berurutan menurut jenjang jabatan.\n- Pihak yang perlu persetujuan (ACC) dipilih di aplikasi pada menu Tembusan.\n\n## Contoh\nTembusan: 1. Pembina; 2. Ketua Umum; 3. Arsip.' + NOTE },
  { c: 'persuratan', t: 'Standar lampiran', s: 'Penyebutan dan penyusunan lampiran.', b: '## Aturan\n- Sebut jumlah lampiran pada baris "Lampiran".\n- Beri judul dan nomor tiap lampiran.\n- Lampiran satu berkas dengan surat bila memungkinkan.\n- Pastikan lampiran dapat dibaca (resolusi cukup).' + NOTE },
  { c: 'persuratan', t: 'Standar tanda tangan elektronik', s: 'Penggunaan TTE, QR verifikasi, dan sertifikat.', b: '## Ketentuan\n- TTE dibubuhkan lewat menu **Penandatanganan**.\n- Dokumen yang ditandatangani menerima kode QR dan ID verifikasi.\n- Keaslian dapat dicek di menu **Verifikasi Dokumen**.\n- Jangan mengubah isi surat setelah ditandatangani; buat revisi baru.\n\n## Keamanan\n- Jangan membagikan akun atau gambar tanda tangan.\n- Dokumen yang salah dapat ditolak/dicabut oleh admin dengan alasan.' + NOTE },
  // C. Keuangan
  { c: 'keuangan', t: 'Penyusunan RAB', s: 'Menyusun Rencana Anggaran Biaya kegiatan.', b: '## Langkah\n1. Daftar seluruh kebutuhan kegiatan dari TOR.\n2. Cari harga satuan yang wajar (minimal dua pembanding).\n3. Hitung volume × harga satuan.\n4. Kelompokkan: konsumsi, perlengkapan, publikasi, honor, lain-lain.\n5. Tambahkan dana tak terduga secukupnya.\n6. Cantumkan sumber dana dan total.\n\n## Catatan\nRAB disetujui Bendahara dan Ketua sebelum kegiatan.' + NOTE },
  { c: 'keuangan', t: 'Laporan pertanggungjawaban keuangan', s: 'Menyusun laporan realisasi dana.', b: '## Isi\n- Ringkasan pemasukan dan pengeluaran.\n- Perbandingan RAB dan realisasi.\n- Sisa atau kekurangan dana.\n- Lampiran bukti transaksi.\n\n## Waktu\nDisampaikan maksimal 14 hari setelah kegiatan, kecuali ditentukan lain.' + NOTE },
  { c: 'keuangan', t: 'Bukti transaksi', s: 'Jenis bukti yang sah dan cara mengumpulkannya.', b: '## Jenis\n- Nota/kuitansi bermeterai bila perlu.\n- Bukti transfer.\n- Foto barang/kegiatan bila dibutuhkan.\n\n## Aturan\n- Bukti memuat tanggal, rincian, dan jumlah.\n- Tulis nama toko dan tanda tangan penerima.\n- Nota yang kabur difoto/dipindai segera.' + NOTE },
  { c: 'keuangan', t: 'Pengarsipan bukti pengeluaran', s: 'Menyimpan bukti pengeluaran secara rapi.', b: '## Cara\n1. Urutkan menurut tanggal dan pos anggaran.\n2. Pindai semua bukti dan beri nama berkas konsisten.\n3. Simpan salinan fisik dan digital.\n4. Serahkan ke Bendahara bersama LPJ.\n\n## Masa simpan\nSimpan minimal selama satu periode kepengurusan dan serahkan ke periode berikutnya.' + NOTE },
  { c: 'keuangan', t: 'Format laporan keuangan', s: 'Susunan laporan keuangan periodik.', b: '## Susunan\n1. Judul dan periode laporan.\n2. Saldo awal.\n3. Pemasukan (rinci per sumber).\n4. Pengeluaran (rinci per pos).\n5. Saldo akhir.\n6. Catatan dan tanda tangan Bendahara dan Ketua.\n\n## Tip\nGunakan tabel dan mata uang yang seragam (Rp).' + NOTE },
  // D. Kegiatan
  { c: 'kegiatan', t: 'Penyusunan proposal kegiatan', s: 'Kerangka proposal kegiatan.', b: '## Kerangka\n1. Halaman judul dan pengesahan.\n2. Latar belakang.\n3. Tujuan dan manfaat.\n4. Nama, waktu, dan tempat kegiatan.\n5. Sasaran peserta.\n6. Susunan kepanitiaan.\n7. Rincian acara.\n8. Anggaran (RAB).\n9. Penutup dan lampiran.\n\n## Catatan\nAjukan proposal paling lambat 2 minggu sebelum kegiatan.' + NOTE },
  { c: 'kegiatan', t: 'Penyusunan TOR', s: 'Kerangka acuan kegiatan (Term of Reference).', b: '## Isi TOR\n- Latar belakang dan tujuan.\n- Bentuk dan sasaran kegiatan.\n- Waktu, tempat, dan peserta.\n- Narasumber/pengisi acara.\n- Luaran yang diharapkan.\n- Penanggung jawab dan anggaran garis besar.' + NOTE },
  { c: 'kegiatan', t: 'Penyusunan rundown', s: 'Jadwal acara yang rinci.', b: '## Isi\n- Waktu mulai dan selesai tiap sesi.\n- Nama kegiatan dan penanggung jawab.\n- Perlengkapan tiap sesi.\n\n## Tips\n- Sisipkan waktu penyangga.\n- Bagikan rundown ke seluruh panitia sebelum hari H.' + NOTE },
  { c: 'kegiatan', t: 'Daftar hadir', s: 'Format dan pengelolaan daftar hadir.', b: '## Isi\n- Judul kegiatan, tanggal, dan tempat.\n- Nomor, nama, NIM, jabatan/angkatan, dan tanda tangan.\n\n## Aturan\n- Satu peserta satu tanda tangan.\n- Pindai daftar hadir dan arsipkan bersama LPJ.' + NOTE },
  { c: 'kegiatan', t: 'Berita acara', s: 'Dokumen yang mencatat peristiwa atau hasil kegiatan.', b: '## Isi\n- Judul, hari, tanggal, waktu, dan tempat.\n- Para pihak yang hadir.\n- Uraian kejadian/hasil.\n- Penutup dan tanda tangan para pihak.\n\n## Catatan\nBerita acara memakai bahasa lugas dan ditandatangani saat itu juga.' + NOTE },
  { c: 'kegiatan', t: 'Sertifikat', s: 'Menyiapkan dan menerbitkan sertifikat peserta/panitia.', b: '## Isi\n- Nama penerima, jenis peran (peserta/panitia/narasumber).\n- Nama kegiatan, tanggal, dan tempat.\n- Nomor sertifikat dan tanda tangan pejabat.\n\n## Aplikasi\nBila memakai TTE, gunakan menu **Sertifikat TTE** agar dapat diverifikasi dengan kode QR.' + NOTE },
  { c: 'kegiatan', t: 'Laporan pertanggungjawaban kegiatan', s: 'Menyusun LPJ kegiatan.', b: '## Susunan\n1. Pendahuluan dan hasil kegiatan.\n2. Susunan panitia dan peserta.\n3. Evaluasi: kendala dan saran.\n4. Laporan keuangan dan bukti.\n5. Dokumentasi dan daftar hadir.\n6. Lembar pengesahan.\n\n## Waktu\nDisampaikan paling lambat 14 hari setelah kegiatan.' + NOTE },
  // E. Organisasi
  { c: 'organisasi', t: 'Struktur kepengurusan', s: 'Menyusun dan memperbarui struktur kepengurusan.', b: '## Isi\n- Badan pengurus harian (Ketua, Wakil, Sekretaris, Bendahara).\n- Departemen beserta kepala dan sekretaris.\n- Masa jabatan periode.\n\n## Aplikasi\nPerbarui data di **Database Pengurus** setiap pergantian periode; urutan ditata berdasarkan jabatan.' + NOTE },
  { c: 'organisasi', t: 'Surat keputusan kepengurusan', s: 'SK penetapan pengurus.', b: '## Isi\n- Dasar: hasil musyawarah/pemilihan.\n- Daftar nama dan jabatan.\n- Masa kerja dan kewajiban.\n- Ditandatangani oleh pejabat yang berwenang.\n\n## Arsip\nSimpan SK dan lampiran daftar pengurus di Manajemen Dokumen.' + NOTE },
  { c: 'organisasi', t: 'Surat mandat organisasi', s: 'Mandat mewakili organisasi dalam forum luar.', b: '## Isi\n- Forum, waktu, dan tempat.\n- Nama penerima mandat.\n- Batas dan hak suara bila ada.\n- Kewajiban melapor ke organisasi.' + NOTE },
  { c: 'organisasi', t: 'Notulensi rapat', s: 'Mencatat jalannya dan hasil rapat.', b: '## Format\n- Judul, hari/tanggal, waktu, tempat, dan pimpinan rapat.\n- Daftar hadir.\n- Pokok bahasan dan pendapat penting.\n- Keputusan, penanggung jawab, dan tenggat.\n- Penutup dan tanda tangan notulis dan pimpinan.\n\n## Tip\nBagikan notulensi maksimal 2 hari setelah rapat.' + NOTE },
  { c: 'organisasi', t: 'Berita acara musyawarah', s: 'Catatan resmi hasil musyawarah.', b: '## Isi\n- Nama forum, waktu, dan tempat.\n- Peserta dan kuorum.\n- Agenda, jalannya sidang, dan keputusan.\n- Tanda tangan pimpinan sidang dan sekretaris.\n\n## Catatan\nSimpan sebagai arsip permanen periode.' + NOTE },
  { c: 'organisasi', t: 'Inventaris organisasi', s: 'Mendata dan menjaga aset organisasi.', b: '## Pendataan\n- Nama barang, jumlah, kondisi, tahun perolehan, dan lokasi.\n- Penanggung jawab penggunaan.\n\n## Aturan\n1. Perbarui inventaris tiap awal dan akhir periode.\n2. Catat peminjaman dan pengembalian.\n3. Barang rusak/hilang dilaporkan tertulis.' + NOTE },
  { c: 'organisasi', t: 'Arsip periode kepengurusan', s: 'Serah terima arsip antarperiode.', b: '## Isi arsip\n- SK, proposal, LPJ, notulensi, dan laporan keuangan.\n- Data pengurus dan inventaris.\n\n## Aplikasi\nGunakan filter **Periode** di Manajemen Dokumen dan unduh ZIP per periode untuk serah terima. Periode kabinet diatur Super Admin.\n\n## Serah terima\nBuat berita acara serah terima arsip.' + NOTE },
];
