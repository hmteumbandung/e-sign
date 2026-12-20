// Pembuat berkas .docx (Word) sederhana tanpa dependensi, dipakai untuk "template awal" tiap jenis surat.
// Hanya berisi kerangka isi; bagian yang harus diisi ditulis dalam [kurung siku] dan diberi sorotan kuning.
// Super Admin dapat menggantinya dengan format resmi (kop, tata letak) lewat menu Template Surat.
import { makeZip } from './zip';

const enc = new TextEncoder();
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

type RunOpt = { b?: boolean; i?: boolean; sz?: number; color?: string };
const rpr = (o: RunOpt, hl = false) =>
  `<w:rPr>${o.b ? '<w:b/>' : ''}${o.i ? '<w:i/>' : ''}${o.color ? `<w:color w:val="${o.color}"/>` : ''}${o.sz ? `<w:sz w:val="${o.sz}"/><w:szCs w:val="${o.sz}"/>` : ''}${hl ? '<w:highlight w:val="yellow"/>' : ''}</w:rPr>`;

/** Teks biasa; bagian [dalam kurung siku] disorot kuning sebagai isian. */
function runs(text: string, o: RunOpt = {}): string {
  return text
    .split(/(\[[^\]]*\])/)
    .filter((x) => x !== '')
    .map((part) => `<w:r>${rpr(o, /^\[[^\]]*\]$/.test(part))}<w:t xml:space="preserve">${esc(part)}</w:t></w:r>`)
    .join('');
}
const tab = '<w:r><w:tab/></w:r>';

type ParaOpt = { jc?: 'left' | 'center' | 'right' | 'both'; before?: number; after?: number; left?: number; hanging?: number; first?: number; keepNext?: boolean; borderBottom?: boolean; pageBreakBefore?: boolean; tabs?: number[]; line?: number };
function para(inner: string, o: ParaOpt = {}): string {
  const ppr =
    (o.keepNext ? '<w:keepNext/>' : '') +
    (o.pageBreakBefore ? '<w:pageBreakBefore/>' : '') +
    (o.borderBottom ? '<w:pBdr><w:bottom w:val="single" w:sz="18" w:space="4" w:color="000000"/></w:pBdr>' : '') +
    (o.tabs ? `<w:tabs>${o.tabs.map((t) => `<w:tab w:val="left" w:pos="${t}"/>`).join('')}</w:tabs>` : '') +
    `<w:spacing w:before="${o.before ?? 0}" w:after="${o.after ?? 120}" w:line="${o.line ?? 276}" w:lineRule="auto"/>` +
    (o.left || o.hanging || o.first ? `<w:ind w:left="${o.left ?? 0}"${o.hanging ? ` w:hanging="${o.hanging}"` : ''}${o.first ? ` w:firstLine="${o.first}"` : ''}/>` : '') +
    (o.jc ? `<w:jc w:val="${o.jc}"/>` : '');
  return `<w:p><w:pPr>${ppr}</w:pPr>${inner}</w:p>`;
}
const P = (text: string, o: ParaOpt & RunOpt = {}) => para(runs(text, o), { jc: 'both', ...o });
const C = (text: string, o: ParaOpt & RunOpt = {}) => para(runs(text, o), { jc: 'center', ...o });
const blank = (n = 1) => Array.from({ length: n }, () => para('', { after: 0 })).join('');

/** Baris isian "Label : nilai" dengan tab sejajar. */
function field(label: string, value: string, w = 2268): string {
  return para(runs(label) + tab + runs(':') + tab + runs(value), { jc: 'left', after: 40, tabs: [w, w + 284], left: w + 284, hanging: w + 284 });
}
/** Butir bernomor/huruf dengan indentasi gantung. */
function item(marker: string, text: string, left = 567, o: ParaOpt = {}): string {
  return para(runs(marker) + tab + runs(text), { jc: 'both', after: 60, left: left + 425, hanging: 425, tabs: [left + 425], ...o });
}

function table(rows: string[][], widths: number[], header = true): string {
  const total = widths.reduce((a, b) => a + b, 0);
  const cell = (t: string, w: number, bold: boolean) =>
    `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${bold ? '<w:shd w:val="clear" w:color="auto" w:fill="E7EDF6"/>' : ''}</w:tcPr>${para(runs(t, { b: bold }), { jc: 'left', after: 40, before: 40 })}</w:tc>`;
  const b = (n: string) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`;
  return (
    `<w:tbl><w:tblPr><w:tblW w:w="${total}" w:type="dxa"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr>` +
    `<w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>` +
    rows.map((r, i) => `<w:tr>${i === 0 ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${r.map((t, j) => cell(t, widths[j], header && i === 0)).join('')}</w:tr>`).join('') +
    `</w:tbl>` + para('', { after: 120 })
  );
}

const KOP = () =>
  C('HIMPUNAN MAHASISWA TEKNIK ELEKTRO', { b: true, sz: 28, after: 0 }) +
  C('UNIVERSITAS MUHAMMADIYAH BANDUNG', { b: true, sz: 28, after: 0 }) +
  C('[Alamat sekretariat] · [Email] · [Kontak]', { sz: 20, after: 200, borderBottom: true }) +
  blank(1);

const TTD = (pihak = 'Hormat kami,') =>
  para('', { after: 0 }) +
  P(pihak, { jc: 'left', left: 5103, after: 0, keepNext: true }) +
  P('[Jabatan penandatangan]', { jc: 'left', left: 5103, after: 0, keepNext: true }) +
  blank(4) + // ruang tanda tangan elektronik
  P('[Nama lengkap]', { jc: 'left', left: 5103, after: 0, b: true }) +
  P('NIM. [NIM]', { jc: 'left', left: 5103, after: 120 });

const TEMBUSAN = () => P('Tembusan:', { jc: 'left', after: 40, before: 120, sz: 22 }) + item('1.', '[Pihak tembusan 1]', 0, { after: 20 }) + item('2.', '[Pihak tembusan 2]', 0, { after: 20 });

const SALAM = () => P("Assalamu'alaikum Warahmatullahi Wabarakatuh,", { jc: 'left', before: 120 });
const SALAM_TUTUP = () => P("Wassalamu'alaikum Warahmatullahi Wabarakatuh.", { jc: 'left', before: 120 });
const TUTUP = () => P('Demikian surat ini kami sampaikan. Atas perhatian dan kerja samanya, kami ucapkan terima kasih.');

/** Kepala surat bernomor: tempat/tanggal, nomor, lampiran, hal, dan alamat tujuan. */
function headSurat(hal: string): string {
  return (
    P('[Kota], [tanggal surat]', { jc: 'right', after: 160 }) +
    field('Nomor', '[Nomor surat]', 1134) +
    field('Lampiran', '[-]', 1134) +
    field('Hal', hal, 1134) +
    para('', { after: 60 }) +
    P('Yth. [Nama/jabatan penerima]', { jc: 'left', after: 0 }) +
    P('di', { jc: 'left', after: 0 }) +
    P('[Tempat]', { jc: 'left', after: 120, left: 284 })
  );
}

type Spec = (name: string) => string;
const suratBiasa = (hal: string, isi: string[]): Spec => () =>
  KOP() + headSurat(hal) + SALAM() + isi.map((t) => P(t, { first: 567 })).join('') + TUTUP() + SALAM_TUTUP() + TTD() + TEMBUSAN();

const judulSurat = (judul: string) => C(judul, { b: true, sz: 26, after: 0 }) + C('Nomor: [Nomor surat]', { after: 240 });
const dataDiri = () => field('Nama', '[Nama lengkap]') + field('NIM', '[NIM]') + field('Jabatan', '[Jabatan]') + field('Departemen', '[Badan/departemen]') + para('', { after: 60 });

const SPECS: Record<string, Spec> = {
  // 01 Surat Ketetapan
  '01': () =>
    KOP() + judulSurat('SURAT KETETAPAN') + C('[Judul ketetapan]', { b: true, after: 200 }) +
    P('Menimbang:', { jc: 'left', after: 40, b: true }) + item('a.', '[Pertimbangan pertama];', 0) + item('b.', '[Pertimbangan kedua].', 0) +
    P('Mengingat:', { jc: 'left', after: 40, before: 120, b: true }) + item('1.', '[Dasar hukum/AD-ART pertama];', 0) + item('2.', '[Dasar hukum/AD-ART kedua].', 0) +
    C('MENETAPKAN', { b: true, before: 200, after: 120 }) +
    field('Kesatu', '[Isi ketetapan pertama]', 1418) + field('Kedua', '[Isi ketetapan kedua]', 1418) + field('Ketiga', 'Ketetapan ini berlaku sejak tanggal ditetapkan.', 1418) +
    P('Ditetapkan di : [Kota]', { jc: 'left', before: 240, left: 5103, after: 0 }) + P('Pada tanggal : [Tanggal]', { jc: 'left', left: 5103, after: 0 }) + TTD('[Jabatan penetap],'),
  // 02 Surat Keputusan
  '02': () =>
    KOP() + judulSurat('SURAT KEPUTUSAN') + C('[Tentang ... ]', { b: true, after: 200 }) +
    P('Menimbang:', { jc: 'left', after: 40, b: true }) + item('a.', '[Pertimbangan pertama];', 0) + item('b.', '[Pertimbangan kedua].', 0) +
    P('Mengingat:', { jc: 'left', after: 40, before: 120, b: true }) + item('1.', '[Dasar pertama];', 0) + item('2.', '[Dasar kedua].', 0) +
    C('MEMUTUSKAN', { b: true, before: 200, after: 120 }) +
    P('Menetapkan:', { jc: 'left', after: 60, b: true }) +
    field('Kesatu', '[Isi keputusan pertama]', 1418) + field('Kedua', '[Isi keputusan kedua]', 1418) + field('Ketiga', 'Keputusan ini mulai berlaku pada tanggal ditetapkan, dengan ketentuan apabila terdapat kekeliruan akan diperbaiki sebagaimana mestinya.', 1418) +
    P('Ditetapkan di : [Kota]', { jc: 'left', before: 240, left: 5103, after: 0 }) + P('Pada tanggal : [Tanggal]', { jc: 'left', left: 5103, after: 0 }) + TTD('[Jabatan penetap],'),
  // 03 Rekomendasi
  '03': () =>
    KOP() + judulSurat('SURAT REKOMENDASI') + SALAM() +
    P('Yang bertanda tangan di bawah ini:', { jc: 'left' }) + dataDiri() +
    P('Dengan ini memberikan rekomendasi kepada:', { jc: 'left' }) + dataDiri() +
    P('untuk [tujuan rekomendasi]. Yang bersangkutan merupakan anggota aktif yang berkelakuan baik dan berprestasi sehingga layak mendapatkan rekomendasi ini.', { first: 567 }) +
    TUTUP() + SALAM_TUTUP() + TTD() + TEMBUSAN(),
  // 04 Undangan
  '04': () =>
    KOP() + headSurat('Undangan [nama kegiatan]') + SALAM() +
    P('Sehubungan dengan akan dilaksanakannya [nama kegiatan], kami mengundang Saudara/i untuk hadir pada:', { first: 567 }) +
    field('Hari/tanggal', '[Hari, tanggal]', 1985) + field('Waktu', '[Pukul] WIB s.d. selesai', 1985) + field('Tempat', '[Tempat]', 1985) + field('Acara', '[Acara]', 1985) + field('Pakaian', '[Ketentuan pakaian]', 1985) + para('', { after: 60 }) +
    P('Mengingat pentingnya acara tersebut, kami berharap Saudara/i dapat hadir tepat waktu.', { first: 567 }) +
    TUTUP() + SALAM_TUTUP() + TTD() + TEMBUSAN(),
  // 05 Tugas
  '05': () =>
    KOP() + judulSurat('SURAT TUGAS') + P('Yang bertanda tangan di bawah ini, [Jabatan penandatangan] Himpunan Mahasiswa Teknik Elektro Universitas Muhammadiyah Bandung, menugaskan kepada:', { jc: 'left' }) +
    dataDiri() + P('Untuk melaksanakan tugas sebagai berikut:', { jc: 'left' }) +
    field('Tugas', '[Uraian tugas]', 1985) + field('Hari/tanggal', '[Hari, tanggal]', 1985) + field('Tempat', '[Tempat]', 1985) + para('', { after: 60 }) +
    P('Surat tugas ini dibuat untuk dilaksanakan dengan penuh tanggung jawab dan melaporkan hasilnya kepada pemberi tugas.', { first: 567 }) + TTD('Pemberi tugas,'),
  // 06 Mandat
  '06': () =>
    KOP() + judulSurat('SURAT MANDAT') + P('Yang bertanda tangan di bawah ini:', { jc: 'left' }) + dataDiri() +
    P('Dengan ini memberikan mandat kepada:', { jc: 'left' }) + dataDiri() +
    P('Untuk mewakili dan bertindak atas nama kami dalam [uraian mandat] pada [hari, tanggal] bertempat di [tempat]. Mandat ini berlaku sampai dengan [batas waktu].', { first: 567 }) +
    P('Demikian surat mandat ini dibuat untuk dipergunakan sebagaimana mestinya.', { first: 567 }) + TTD('Pemberi mandat,'),
  // 07 Izin
  '07': suratBiasa('Izin [kegiatan/penggunaan]', ['Menindaklanjuti surat permohonan dari [pemohon] nomor [nomor surat pemohon] tanggal [tanggal] perihal [perihal], dengan ini kami memberikan izin untuk [uraian izin] pada [hari, tanggal] bertempat di [tempat].', 'Izin ini diberikan dengan ketentuan menjaga ketertiban, kebersihan, dan keamanan selama kegiatan berlangsung.']),
  // 08 Permohonan
  '08': suratBiasa('Permohonan [uraian permohonan]', ['Sehubungan dengan akan dilaksanakannya [nama kegiatan] pada [hari, tanggal] bertempat di [tempat], dengan ini kami mengajukan permohonan [uraian permohonan].', '[Alasan/keterangan tambahan permohonan].']),
  // 09 Peringatan
  '09': suratBiasa('Surat Peringatan ke-[1]', ['Berdasarkan hasil evaluasi, kami menyampaikan bahwa Saudara/i [nama] telah [uraian pelanggaran/kelalaian] pada [tanggal/kegiatan].', 'Dengan surat ini kami memberikan peringatan agar [tindakan yang diharapkan] paling lambat [batas waktu]. Apabila tidak diindahkan, akan dikenakan [konsekuensi] sesuai ketentuan yang berlaku.']),
  // 10 Pemberitahuan
  '10': suratBiasa('Pemberitahuan [pokok pemberitahuan]', ['Dengan ini kami memberitahukan bahwa [isi pemberitahuan] yang akan dilaksanakan pada [hari, tanggal] bertempat di [tempat].', '[Keterangan tambahan yang perlu diperhatikan].']),
  // 11 Peminjaman
  '11': suratBiasa('Peminjaman [barang/ruangan]', ['Sehubungan dengan kegiatan [nama kegiatan], kami bermaksud meminjam [barang/ruangan] pada [hari, tanggal] pukul [waktu] bertempat di [tempat] untuk keperluan [keperluan].', 'Kami bertanggung jawab menjaga dan mengembalikan [barang/ruangan] dalam kondisi baik sesuai waktu yang disepakati.']),
  // 12 Pernyataan
  '12': () =>
    KOP() + judulSurat('SURAT PERNYATAAN') + P('Yang bertanda tangan di bawah ini:', { jc: 'left' }) + dataDiri() +
    P('Dengan ini menyatakan dengan sebenar-benarnya bahwa [isi pernyataan].', { first: 567 }) +
    P('Demikian surat pernyataan ini dibuat dengan sadar dan tanpa paksaan dari pihak mana pun, serta dapat dipertanggungjawabkan.', { first: 567 }) +
    P('[Kota], [tanggal]', { jc: 'left', left: 5103, before: 200, after: 0 }) + TTD('Yang menyatakan,'),
  // 13 Keterangan
  '13': () =>
    KOP() + judulSurat('SURAT KETERANGAN') + P('Yang bertanda tangan di bawah ini, [Jabatan penandatangan] Himpunan Mahasiswa Teknik Elektro Universitas Muhammadiyah Bandung, menerangkan bahwa:', { jc: 'left' }) +
    dataDiri() + P('Adalah benar [isi keterangan] pada periode [periode].', { first: 567 }) +
    P('Demikian surat keterangan ini dibuat untuk dipergunakan sebagaimana mestinya.', { first: 567 }) + P('[Kota], [tanggal]', { jc: 'left', left: 5103, before: 200, after: 0 }) + TTD('[Jabatan],'),
  // 14 Pemanggilan
  '14': () =>
    KOP() + headSurat('Pemanggilan') + SALAM() +
    P('Berdasarkan [dasar pemanggilan], kami memanggil Saudara/i untuk hadir pada:', { first: 567 }) +
    field('Hari/tanggal', '[Hari, tanggal]', 1985) + field('Waktu', '[Pukul] WIB', 1985) + field('Tempat', '[Tempat]', 1985) + field('Keperluan', '[Keperluan]', 1985) + para('', { after: 60 }) +
    P('Dimohon hadir tepat waktu dan membawa [kelengkapan yang diminta].', { first: 567 }) + TUTUP() + SALAM_TUTUP() + TTD() + TEMBUSAN(),
  // 15 Balasan
  '15': suratBiasa('Balasan [perihal surat yang dibalas]', ['Menindaklanjuti surat Saudara nomor [nomor surat] tanggal [tanggal] perihal [perihal], dengan ini kami sampaikan bahwa [isi balasan].', '[Keterangan tambahan].']),
  // 16 Sertifikat
  '16': () =>
    KOP() + C('SERTIFIKAT', { b: true, sz: 44, before: 360, after: 60 }) + C('Nomor: [Nomor sertifikat]', { after: 360 }) +
    C('Diberikan kepada:', { after: 160 }) + C('[Nama penerima]', { b: true, sz: 36, after: 160 }) +
    C('sebagai', { after: 60 }) + C('[Peran: peserta/panitia/pemateri/juara]', { b: true, sz: 28, after: 160 }) +
    C('dalam kegiatan [nama kegiatan] yang diselenggarakan oleh Himpunan Mahasiswa Teknik Elektro Universitas Muhammadiyah Bandung pada [hari, tanggal] bertempat di [tempat].', { after: 360 }) +
    P('[Kota], [tanggal]', { jc: 'left', left: 5103, after: 0 }) + TTD('[Jabatan],'),
  // 17 Proposal
  '17': () =>
    C('PROPOSAL KEGIATAN', { b: true, sz: 36, before: 2400, after: 120 }) + C('[NAMA KEGIATAN]', { b: true, sz: 32, after: 120 }) + C('[Tema kegiatan]', { i: true, after: 1800 }) +
    C('HIMPUNAN MAHASISWA TEKNIK ELEKTRO', { b: true, sz: 28, after: 0 }) + C('UNIVERSITAS MUHAMMADIYAH BANDUNG', { b: true, sz: 28, after: 0 }) + C('[Tahun]', { sz: 26 }) +
    C('BAB I – PENDAHULUAN', { b: true, pageBreakBefore: true, after: 160 }) +
    P('A. Latar Belakang', { jc: 'left', b: true, after: 60 }) + P('[Uraian latar belakang kegiatan].', { first: 567 }) +
    P('B. Tujuan', { jc: 'left', b: true, after: 60 }) + item('1.', '[Tujuan pertama];', 0) + item('2.', '[Tujuan kedua].', 0) +
    P('C. Manfaat', { jc: 'left', b: true, after: 60, before: 120 }) + item('1.', '[Manfaat pertama];', 0) + item('2.', '[Manfaat kedua].', 0) +
    C('BAB II – GAMBARAN UMUM KEGIATAN', { b: true, before: 240, after: 160 }) +
    field('Nama kegiatan', '[Nama kegiatan]', 2268) + field('Tema', '[Tema]', 2268) + field('Waktu', '[Hari, tanggal]', 2268) + field('Tempat', '[Tempat]', 2268) + field('Sasaran', '[Peserta]', 2268) +
    C('BAB III – SUSUNAN PANITIA', { b: true, before: 240, after: 160 }) + table([['Jabatan', 'Nama', 'NIM'], ['Ketua pelaksana', '[Nama]', '[NIM]'], ['Sekretaris', '[Nama]', '[NIM]'], ['Bendahara', '[Nama]', '[NIM]']], [3000, 4000, 2000]) +
    C('BAB IV – RENCANA ANGGARAN BIAYA', { b: true, before: 240, after: 160 }) + table([['No', 'Uraian', 'Jumlah', 'Harga satuan', 'Total'], ['1', '[Uraian]', '[Jml]', '[Rp]', '[Rp]'], ['', 'Total', '', '', '[Rp]']], [600, 3600, 1200, 1800, 1800]) +
    C('BAB V – PENUTUP', { b: true, before: 240, after: 160 }) + P('Demikian proposal ini kami susun. Atas perhatian dan dukungannya, kami ucapkan terima kasih.', { first: 567 }) + P('[Kota], [tanggal]', { jc: 'left', left: 5103, before: 200, after: 0 }) + TTD('Ketua pelaksana,') + P('Mengetahui,', { jc: 'left', left: 5103, after: 0 }) + P('[Jabatan pengesah]', { jc: 'left', left: 5103, after: 0 }) + blank(4) + P('[Nama pengesah]', { jc: 'left', left: 5103, b: true, after: 0 }),
  // 18 LPJ
  '18': () =>
    C('LAPORAN PERTANGGUNGJAWABAN', { b: true, sz: 36, before: 2400, after: 120 }) + C('[NAMA KEGIATAN]', { b: true, sz: 32, after: 1800 }) +
    C('HIMPUNAN MAHASISWA TEKNIK ELEKTRO', { b: true, sz: 28, after: 0 }) + C('UNIVERSITAS MUHAMMADIYAH BANDUNG', { b: true, sz: 28, after: 0 }) + C('[Tahun]', { sz: 26 }) +
    C('BAB I – PENDAHULUAN', { b: true, pageBreakBefore: true, after: 160 }) + P('A. Latar Belakang', { jc: 'left', b: true, after: 60 }) + P('[Uraian].', { first: 567 }) + P('B. Tujuan', { jc: 'left', b: true, after: 60 }) + item('1.', '[Tujuan].', 0) +
    C('BAB II – PELAKSANAAN KEGIATAN', { b: true, before: 240, after: 160 }) + field('Hari/tanggal', '[Hari, tanggal]') + field('Tempat', '[Tempat]') + field('Jumlah peserta', '[Jumlah]') + P('[Uraian jalannya kegiatan].', { first: 567, before: 120 }) +
    C('BAB III – EVALUASI', { b: true, before: 240, after: 160 }) + item('1.', '[Hal yang berjalan baik];', 0) + item('2.', '[Kendala dan solusi].', 0) +
    C('BAB IV – LAPORAN KEUANGAN', { b: true, before: 240, after: 160 }) + table([['No', 'Uraian', 'Pemasukan', 'Pengeluaran'], ['1', '[Uraian]', '[Rp]', '[Rp]'], ['', 'Total', '[Rp]', '[Rp]'], ['', 'Saldo', '[Rp]', '']], [600, 4200, 2100, 2100]) +
    C('BAB V – PENUTUP', { b: true, before: 240, after: 160 }) + P('Demikian laporan pertanggungjawaban ini kami buat dengan sebenarnya.', { first: 567 }) + P('[Kota], [tanggal]', { jc: 'left', left: 5103, before: 200, after: 0 }) + TTD('Ketua pelaksana,'),
  // 19 Berita Acara
  '19': () =>
    KOP() + judulSurat('BERITA ACARA') + C('[Judul berita acara]', { b: true, after: 200 }) +
    P('Pada hari ini [hari] tanggal [tanggal] bulan [bulan] tahun [tahun], bertempat di [tempat], telah dilaksanakan [uraian kegiatan] dengan hasil sebagai berikut:', { first: 567 }) +
    item('1.', '[Hasil/keputusan pertama];', 0) + item('2.', '[Hasil/keputusan kedua].', 0) +
    P('Demikian berita acara ini dibuat dengan sebenarnya untuk dipergunakan sebagaimana mestinya.', { first: 567, before: 120 }) +
    table([['Pihak pertama', 'Pihak kedua'], ['[Jabatan]', '[Jabatan]'], [' ', ' '], [' ', ' '], [' ', ' '], ['[Nama]', '[Nama]']], [4500, 4500], true),
  // 20 Notulensi
  '20': () =>
    KOP() + C('NOTULENSI RAPAT', { b: true, sz: 26, after: 200 }) +
    field('Hari/tanggal', '[Hari, tanggal]', 2268) + field('Waktu', '[Pukul] WIB', 2268) + field('Tempat', '[Tempat]', 2268) + field('Pimpinan rapat', '[Nama]', 2268) + field('Notulis', '[Nama]', 2268) + field('Peserta', '[Jumlah/daftar hadir terlampir]', 2268) + para('', { after: 60 }) +
    P('Agenda', { jc: 'left', b: true, after: 40 }) + item('1.', '[Agenda pertama]', 0) + item('2.', '[Agenda kedua]', 0) +
    P('Pembahasan', { jc: 'left', b: true, after: 40, before: 120 }) + P('[Ringkasan jalannya pembahasan].', { first: 567 }) +
    P('Keputusan dan tindak lanjut', { jc: 'left', b: true, after: 60, before: 120 }) + table([['No', 'Keputusan/tindak lanjut', 'Penanggung jawab', 'Tenggat'], ['1', '[Keputusan]', '[Nama]', '[Tanggal]']], [600, 4400, 2200, 1800]) +
    P('Notulis,', { jc: 'left', left: 5103, after: 0 }) + blank(3) + P('[Nama notulis]', { jc: 'left', left: 5103, b: true, after: 0 }),
};

const FALLBACK: Spec = (name) => KOP() + headSurat(name) + SALAM() + P('[Isi surat].', { first: 567 }) + TUTUP() + SALAM_TUTUP() + TTD() + TEMBUSAN();

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

/** Menghasilkan berkas .docx dengan kerangka isi untuk kode jenis surat (01-20). */
export function buildTemplateDocx(code: string, name: string): Uint8Array {
  const body = (SPECS[code] || FALLBACK)(name);
  const doc =
    `${header}<w:document ${W}><w:body>${body}` +
    `<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles =
    `${header}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman" w:eastAsia="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="id-ID"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`;
  const contentTypes =
    `${header}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  const rels = `${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`;
  const docRels = `${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  return makeZip([
    { name: '[Content_Types].xml', data: enc.encode(contentTypes) },
    { name: '_rels/.rels', data: enc.encode(rels) },
    { name: 'word/document.xml', data: enc.encode(doc) },
    { name: 'word/styles.xml', data: enc.encode(styles) },
    { name: 'word/_rels/document.xml.rels', data: enc.encode(docRels) },
  ]);
}

export const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
