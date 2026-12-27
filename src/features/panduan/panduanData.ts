export type PanduanRole = 'secretary' | 'signer' | 'admin';
export type PanduanStep = { title: string; body: string; where?: string };
export type PanduanSection = { id: PanduanRole; label: string; intro: string; steps: PanduanStep[]; tips: string[] };

export const PANDUAN: PanduanSection[] = [
  {
    id: 'secretary', label: 'Sekretaris',
    intro: 'Sekretaris menyiapkan surat, menentukan alur tanda tangan, dan memantau sampai selesai.',
    steps: [
      { title: 'Unggah surat dan beri nomor', where: 'Manajemen Dokumen', body: 'Pilih badan/departemen dan jenis surat, isi perihal, lalu unggah PDF. Nomor surat terisi otomatis menurut format di Pengaturan; periksa sebelum menyimpan.' },
      { title: 'Atur penandatangan', where: 'Manajemen Dokumen → detail surat', body: 'Tambahkan penandatangan sesuai urutan. Penandatangan berikutnya baru mendapat giliran setelah yang sebelumnya selesai.' },
      { title: 'Kirim pengingat lewat WhatsApp', where: 'Dashboard → Perlu tindakan Anda', body: 'Tombol “Kirim WhatsApp” membuka WhatsApp dengan pesan siap kirim ke penandatangan berikutnya. Pesan dikirim manual oleh Anda.' },
      { title: 'Pantau dan unduh hasil', where: 'Manajemen Dokumen', body: 'Surat berstatus Menunggu, Terverifikasi, atau Dicabut. Surat yang sudah ditandatangani dapat diunduh dengan QR verifikasi.' },
      { title: 'Surat masuk dan template', where: 'Surat Masuk, Template Surat', body: 'Catat surat masuk dan disposisinya. Template Surat menyediakan berkas siap pakai per badan/departemen.' },
      { title: 'Sertifikat', where: 'Sertifikat', body: 'Mode Satuan untuk satu sertifikat. Mode Massal: unggah PDF (satu halaman = satu sertifikat), impor atau tempel daftar nama, atur posisi nama/nomor/barcode, lalu terbitkan. Bila halaman tertutup di tengah jalan, pilih PDF yang sama untuk melanjutkan.' },
      { title: 'Sertifikat Pengurus (1 periode)', where: 'Sertifikat Pengurus', body: 'Pilih periode, periksa daftar pengurusnya, lalu terbitkan: 1 pengurus = 1 sertifikat berisi nama, jabatan, nomor, dan barcode dengan desain tetap yang ditetapkan Super Admin. Daftar pengurus periode lama diimpor dari Excel di folder periode pada Arsip Lintas Periode.' },
      { title: 'Cari cepat', where: 'Ikon kaca pembesar (Ctrl+K)', body: 'Cari nomor surat, perihal, atau nama dari halaman mana pun.' },
    ],
    tips: ['Sekretaris Departemen hanya mengelola surat departemennya sendiri.', 'Periksa nomor surat sebelum menyimpan; nomor tidak boleh kembar.', 'Arsip surat lama ada di Arsip Lintas Periode.'],
  },
  {
    id: 'signer', label: 'Penandatangan',
    intro: 'Penandatangan membaca surat yang menunggu lalu menandatanganinya secara digital.',
    steps: [
      { title: 'Lihat surat yang menunggu', where: 'Ikon lonceng / Dashboard', body: 'Jumlah surat yang menunggu tampil sebagai angka di lonceng dan menu Penandatanganan. Di HP, pemberitahuan muncul sebagai kartu saat ada surat baru.' },
      { title: 'Buka dan periksa surat', where: 'Penandatanganan', body: 'Pilih surat, baca isinya di pratinjau. Bila ada yang salah, tolak surat dan sampaikan alasannya ke Sekretaris.' },
      { title: 'Tanda tangani', where: 'Penandatanganan', body: 'Pilih cara tanda tangan yang tersedia, letakkan tanda tangan dan barcode di tempatnya dengan menyeret, lalu terbitkan.' },
      { title: 'Cek hasil', where: 'Verifikasi Dokumen', body: 'Pindai QR pada surat atau masukkan nomor di Verifikasi Dokumen untuk memastikan keasliannya.' },
    ],
    tips: ['Tanda tangan yang sudah terbit tidak dapat diubah; hubungi Admin bila perlu dicabut.', 'Pastikan akun Anda sudah aktif dan tertaut ke data pengurus Anda.'],
  },
  {
    id: 'admin', label: 'Admin / Super Admin',
    intro: 'Admin mengelola data, akun, dan kelancaran sistem. Pengaturan seluruhnya hanya Super Admin.',
    steps: [
      { title: 'Kelola pengurus dan tanda tangan', where: 'Database Pengurus, Database Tanda Tangan', body: 'Tambah atau impor pengurus dari Excel/CSV, unggah tanda tangan, nonaktifkan atau arsipkan pengurus yang sudah selesai masa jabatannya.' },
      { title: 'Aktifkan akun dan atur peran', where: 'Manajemen Akun (Super Admin)', body: 'Aktifkan akun baru, tautkan ke pengurus, pilih peran dan jabatan.' },
      { title: 'Atur periode kabinet', where: 'Pengaturan → Super Admin', body: 'Isi periode (nama, tanggal mulai dan selesai) agar Arsip Lintas Periode mengelompokkan surat dengan benar.' },
      { title: 'Cadangan data', where: 'Pengaturan → Super Admin → Cadangan data', body: 'Unduh ZIP berisi database dan berkas PDF untuk semua periode atau satu periode, misalnya saat serah terima kepengurusan.' },
      { title: 'Pantau aktivitas', where: 'Riwayat Aktivitas', body: 'Lihat siapa mengunggah, menandatangani, mencabut, atau menghapus dokumen.' },
      { title: 'Cabut atau hapus dokumen', where: 'Manajemen Dokumen', body: 'Dokumen yang salah dapat dicabut. Hapus permanen hanya untuk surat yang memang harus hilang dan tidak dapat dikembalikan.' },
    ],
    tips: ['Lakukan cadangan sebelum pergantian periode.', 'Menu yang tampil untuk Sekretaris dan Penandatangan dapat diatur di Pengaturan.'],
  },
];

/** Panduan bawaan menurut peran akun. */
export function defaultPanduan(role: string | null | undefined): PanduanRole {
  if (role === 'signer') return 'signer';
  if (role === 'admin' || role === 'super_admin') return 'admin';
  return 'secretary';
}
