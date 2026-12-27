// Pengujian otomatis logika murni (tanpa Supabase/browser). Jalankan: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { jabatanRank, sortByJabatan, deptKey, isSekdep, parseSekdepMap, docScope, SEKDEP_ALL } from '../src/lib/jabatan.ts';
import { parsePeriods, periodOf, periodIssues } from '../src/lib/periode.ts';
import { safeName, docFileName } from '../src/lib/fileName.ts';
import { parseHidden, isMenuHidden, parseGuestHidden } from '../src/lib/sidebarMenu.ts';
import { secretaryOf } from '../src/lib/secretary.ts';

test('jabatanRank: urutan inti kepengurusan', () => {
  const r = (p: string, d?: string) => jabatanRank(p, d);
  assert.ok(r('Ketua Umum') < r('Wakil Ketua Umum'));
  assert.ok(r('Wakil Ketua Umum') < r('Sekretaris Umum 1'));
  assert.ok(r('Sekretaris Umum 1') < r('Sekretaris Umum 2'));
  assert.ok(r('Sekretaris Umum 2') < r('Bendahara Umum 1'));
  assert.ok(r('Bendahara Umum 2') < r('Kepala Departemen Riset dan Teknologi'));
  assert.ok(r('Kepala Departemen Ekonomi dan Bisnis') < r('Sekretaris Departemen Riset dan Teknologi'));
  assert.equal(r('Anggota'), 100);
  assert.equal(r(null), 100);
});

test('sortByJabatan tidak mengubah daftar asli dan urut jabatan lalu nama', () => {
  const list = [
    { full_name: 'Budi', position: 'Anggota' },
    { full_name: 'Ani', position: 'Ketua Umum' },
    { full_name: 'Cici', position: 'Anggota' },
  ];
  const out = sortByJabatan(list);
  assert.deepEqual(out.map((x) => x.full_name), ['Ani', 'Budi', 'Cici']);
  assert.equal(list[0].full_name, 'Budi');
});

test('deptKey & isSekdep', () => {
  assert.equal(deptKey('Departemen Riset dan Teknologi'), 'RISTEK');
  assert.equal(deptKey('PSDM'), 'PSDM');
  assert.equal(deptKey('Komunikasi dan Informasi'), 'KOMINFO');
  assert.equal(deptKey('Ekbis'), 'EKBIS');
  assert.equal(deptKey('lain'), null);
  assert.ok(isSekdep('Sekretaris Departemen PSDM'));
  assert.ok(!isSekdep('Sekretaris Umum 1'));
});

test('parseSekdepMap tahan data rusak', () => {
  assert.deepEqual(parseSekdepMap('bukan json'), {});
  assert.deepEqual(parseSekdepMap('[1]'), {});
  assert.deepEqual(parseSekdepMap('{"a":"g1","b":"","c":3}'), { a: 'g1' });
});

test('docScope: hanya sekretaris yang dibatasi', () => {
  const owners = [{ user_id: 'u1', position: 'Sekretaris Departemen PSDM', department: 'PSDM', status: 'active' }];
  const groups = [{ id: 'g1', name: 'PSDM', code: 'PSDM' }, { id: 'g2', name: 'RISTEK', code: 'RISTEK' }];
  assert.deepEqual(docScope('admin', 'u1', owners, groups as never, undefined), { scoped: false, groupId: null });
  assert.deepEqual(docScope('secretary', 'u1', owners, groups as never, undefined), { scoped: true, groupId: 'g1' });
  assert.deepEqual(docScope('secretary', 'u1', owners, groups as never, JSON.stringify({ u1: SEKDEP_ALL })), { scoped: false, groupId: null });
  assert.deepEqual(docScope('secretary', 'u1', owners, groups as never, JSON.stringify({ u1: 'g2' })), { scoped: true, groupId: 'g2' });
});

test('periode: parse, periodOf, periodIssues', () => {
  const raw = JSON.stringify([
    { name: '2023', start: '2023-01-01', end: '2023-12-31' },
    { name: '2024', start: '2024-01-01', end: '2024-12-31', color: '#112233' },
    { name: 'rusak', start: '2025-05-01', end: '2025-01-01' },
    { name: '', start: '2020-01-01', end: '2020-12-31' },
  ]);
  const p = parsePeriods(raw);
  assert.deepEqual(p.map((x) => x.name), ['2024', '2023']);
  assert.equal(p[0].color, '#112233');
  assert.equal(periodOf('2023-06-01', p), '2023');
  assert.equal(periodOf('2022-06-01', p), '');
  assert.equal(periodOf('', p), '');
  assert.deepEqual(parsePeriods('xx'), []);
  assert.deepEqual(parsePeriods(null), []);
  assert.ok(periodIssues([{ name: 'A', start: '2024-02-01', end: '2024-01-01' }]).length > 0);
  assert.ok(periodIssues([{ name: 'A', start: '2024-01-01', end: '2024-02-01' }, { name: 'a', start: '2025-01-01', end: '2025-02-01' }]).length > 0);
});

test('nama berkas aman', () => {
  assert.equal(safeName('a/b:c*?"<>|d'), 'a-b-c-d');
  assert.equal(safeName('  ..judul..  '), 'judul');
  assert.equal(docFileName('Perihal', '001/HMTE/2024'), '001-HMTE-2024 - Perihal.pdf');
  assert.equal(docFileName('', ''), 'dokumen.pdf');
  assert.equal(docFileName('Saja', null, 'docx'), 'Saja.docx');
  assert.ok(safeName('x'.repeat(500)).length <= 100);
});

test('menu sidebar per peran', () => {
  assert.deepEqual(parseHidden('rusak'), {});
  const raw = JSON.stringify({ secretary: ['/tembusan', '/tidak-ada'], signer: [] });
  assert.deepEqual(parseHidden(raw).secretary, ['/tembusan']);
  assert.ok(isMenuHidden(raw, 'secretary', '/tembusan'));
  assert.ok(!isMenuHidden(raw, 'admin', '/tembusan'));
  assert.ok(!isMenuHidden(raw, 'signer', '/tembusan'));
  assert.deepEqual(parseGuestHidden('xx'), []);
});

test('secretaryOf: pilihan eksplisit atau otomatis', () => {
  const s = (id: string, position: string, status = 'active') => ({ id, position, status, full_name: id, phone: '1' }) as never;
  const list = [s('a', 'Ketua Umum'), s('b', 'Sekretaris Umum 1'), s('c', 'Sekretaris Umum 2', 'inactive')];
  assert.equal(secretaryOf('', list)?.id, 'b');
  assert.equal(secretaryOf('owner:a', list)?.id, 'a');
  assert.equal(secretaryOf('owner:zzz', list), undefined);
  assert.equal(secretaryOf(null, [s('a', 'Ketua Umum')]), undefined);
});

import { matches, searchAll } from '../src/lib/globalSearch.ts';
test('pencarian global', () => {
  assert.ok(matches(['001/HMTE/2024', 'Undangan Rapat'], 'rapat 001'));
  assert.ok(!matches(['001/HMTE/2024'], 'xyz'));
  assert.ok(!matches(['a'], '   '));
  const docs = [{ id: '1', document_number: '001/HMTE/2024', title: 'Undangan Rapat', signer_name: 'Ani' }] as never;
  const sg = [{ id: 's1', full_name: 'Ani Wijaya', student_id: '123', position: 'Ketua Umum', department: null }] as never;
  const r = searchAll('ani', docs, sg, [{ label: 'Surat Masuk', path: '/surat-masuk' }]);
  assert.equal(r.dokumen.length, 1);
  assert.equal(r.pengurus.length, 1);
  assert.equal(r.menu.length, 0);
  assert.equal(searchAll('a', docs, sg, []).dokumen.length, 0);
  assert.equal(searchAll('surat', docs, sg, [{ label: 'Surat Masuk', path: '/surat-masuk' }]).menu[0].to, '/surat-masuk');
  assert.ok(r.dokumen[0].to.startsWith('/dokumen?q='));
});

import { parseNames, namesFromRows, parseDraft, draftMatches, nameMismatch } from '../src/lib/bulkCert.ts';
test('sertifikat massal: nama & draf', () => {
  assert.deepEqual(parseNames(' Ani  Wijaya \n\n Budi\r\n'), ['Ani Wijaya', 'Budi']);
  assert.deepEqual(namesFromRows([['No', 'Nama', 'NIM'], ['1', 'Ani', '1'], ['2', ' Budi  S ', '2'], ['', '', '']]), ['Ani', 'Budi S']);
  assert.deepEqual(namesFromRows([['Ani'], ['Budi']]), ['Ani', 'Budi']);
  assert.deepEqual(namesFromRows([]), []);
  const p = { x: 0.1, y: 0.2, w: 0.3 };
  const d = { v: 1, file: 'a.pdf', total: 3, title: 't', groupId: '', format: '{no}', start: 1, digits: 3, qrPos: p, noPos: p, namePos: p, names: ['a'], published: 2, savedAt: 'x' };
  const ok = parseDraft(JSON.stringify(d))!;
  assert.ok(ok && draftMatches(ok, 'a.pdf', 3) && !draftMatches(ok, 'a.pdf', 4) && !draftMatches(ok, 'b.pdf', 3));
  assert.equal(parseDraft('rusak'), null);
  assert.equal(parseDraft(JSON.stringify({ ...d, published: 9 })), null);
  assert.equal(parseDraft(JSON.stringify({ ...d, namePos: { x: 'a' } })), null);
  assert.ok(nameMismatch(['a'], 3).includes('lebih sedikit'));
  assert.ok(nameMismatch(['a', 'b'], 1).includes('lebih banyak'));
  assert.equal(nameMismatch([], 3), '');
});

import { inRange, docInRange, filePaths, backupName, zipSafe, BACKUP_TABLES } from '../src/lib/backup.ts';
test('cadangan data', () => {
  const r = { from: '2023-01-01', to: '2023-12-31' };
  assert.ok(inRange('2023-05-01T10:00:00Z', r) && !inRange('2024-01-01', r) && !inRange(null, r) && inRange(null, null));
  assert.ok(docInRange({ issued_at: null, created_at: '2023-02-02T00:00:00Z' }, r));
  assert.ok(!docInRange({ issued_at: '2024-02-02', created_at: '2023-02-02' }, r));
  const f = filePaths([{ file_path: 'a.pdf', original_file_path: 'a.pdf' }, { file_path: 'b.pdf' }, { file_path: null }], [{ file_path: 'c.pdf' }, { file_path: 'b.pdf' }]);
  assert.deepEqual(f.map((x) => x.path), ['a.pdf', 'b.pdf', 'c.pdf']);
  assert.equal(backupName('Periode 2023/2024', '2026-12-27'), 'cadangan-hmte-periode-2023-2024-2026-12-27.zip');
  assert.equal(backupName('', '2026-12-27'), 'cadangan-hmte-semua-2026-12-27.zip');
  assert.equal(zipSafe('../x/../y\\z.pdf'), 'x/y/z.pdf');
  assert.ok(BACKUP_TABLES.every((t) => t.scope !== 'range' || t.dateCol));
});

import { PANDUAN, defaultPanduan } from '../src/features/panduan/panduanData.ts';
test('panduan pengguna', () => {
  assert.deepEqual(PANDUAN.map((p) => p.id), ['secretary', 'signer', 'admin']);
  assert.ok(PANDUAN.every((p) => p.steps.length >= 3 && p.tips.length >= 1 && p.steps.every((s) => s.title && s.body)));
  assert.equal(defaultPanduan('signer'), 'signer');
  assert.equal(defaultPanduan('super_admin'), 'admin');
  assert.equal(defaultPanduan(null), 'secretary');
});

import { nextPending, phoneForStep, chainNote } from '../src/lib/signFlow.ts';
test('alur tanda tangan berurutan', () => {
  const st = [
    { id: 'a', step: 1, status: 'signed', signer_name: 'Ani' },
    { id: 'b', step: 2, status: 'pending', signer_name: 'Budi', owner_id: 'o2' },
    { id: 'c', step: 3, status: 'pending', signer_name: 'Cici', user_id: 'u3' },
  ];
  assert.equal(nextPending(st, 'a')?.id, 'b');
  assert.equal(nextPending(st.slice(0, 1), 'a'), undefined);
  assert.equal(nextPending(st, 'b')?.id, 'c');
  const owners = [{ id: 'o2', phone: '0811' }, { id: 'o3', user_id: 'u3', phone: '0822' }];
  assert.equal(phoneForStep(st[1], owners), '0811');
  assert.equal(phoneForStep(st[2], owners), '0822');
  assert.equal(phoneForStep({ owner_id: null, user_id: null }, owners), null);
  assert.equal(chainNote(st, 'b'), 'Giliran Anda (urutan ke-2 dari 3). Sudah ditandatangani: Ani.');
  assert.equal(chainNote(st.map((s) => (s.id === 'b' ? { ...s, status: 'pending' } : s)), 'c', 'b'), 'Giliran Anda (urutan ke-3 dari 3). Sudah ditandatangani: Ani, Budi.');
  assert.equal(chainNote(st, 'zzz'), '');
});

import { roleLabel, peopleForPeriod } from '../src/lib/bulkCert.ts';
test('pengurus per periode untuk sertifikat', () => {
  assert.equal(roleLabel('Ketua Umum', null), 'Ketua Umum');
  assert.equal(roleLabel('Kepala Departemen', 'Ristek'), 'Kepala Departemen Ristek');
  assert.equal(roleLabel('Kepala Departemen Ristek', 'Ristek'), 'Kepala Departemen Ristek');
  const all = [
    { full_name: 'A', position: 'x', period: '2023/2024', status: 'active' },
    { full_name: 'B', position: 'x', period: 'Kabinet Resonansi', status: 'archived' },
    { full_name: 'C', position: 'x', period: 'kabinet resonansi', status: 'inactive' },
    { full_name: 'D', position: 'x', period: 'Lain', status: 'active' },
    { full_name: 'E', position: 'x', period: null },
  ];
  assert.deepEqual(peopleForPeriod(all, { name: '2023/2024', jargon: 'Kabinet Resonansi' }).map((x) => x.full_name), ['A', 'B']);
  assert.deepEqual(peopleForPeriod(all, { name: 'Lain' }).map((x) => x.full_name), ['D']);
});

import { parseDesign } from '../src/lib/bulkCert.ts';
test('desain sertifikat pengurus', () => {
  const p = { x: 0.1, y: 0.2, w: 0.5 };
  const ok = parseDesign(JSON.stringify({ v: 1, name: p, role: p, no: p, qr: p, format: '{no}/S', digits: 9 }))!;
  assert.ok(ok && ok.digits === 6 && ok.format === '{no}/S');
  assert.ok(parseDesign(JSON.stringify({ v: 1, name: p, role: p, no: p, qr: p, format: 'tanpa' }))!.format.includes('{no}'));
  assert.equal(parseDesign(JSON.stringify({ v: 1, name: p, role: p, no: p })), null);
  assert.equal(parseDesign(JSON.stringify({ v: 1, name: { ...p, w: 2 }, role: p, no: p, qr: p })), null);
  assert.equal(parseDesign(''), null);
  assert.equal(parseDesign('xx'), null);
});

import { parseCertAccess, canCert } from '../src/lib/certAccess.ts';
test('izin sertifikat pengurus', () => {
  const d = parseCertAccess('');
  assert.deepEqual(d, { print: ['admin', 'secretary'], design: [] });
  assert.ok(canCert('super_admin', 'design', d) && canCert('admin', 'print', d) && canCert('secretary', 'print', d));
  assert.ok(!canCert('admin', 'design', d) && !canCert('signer', 'print', d) && !canCert(null, 'print', d));
  const a = parseCertAccess(JSON.stringify({ print: ['secretary', 'hacker'], design: ['admin'] }));
  assert.deepEqual(a, { print: ['secretary'], design: ['admin'] });
  assert.ok(!canCert('admin', 'print', a) && canCert('admin', 'design', a));
  assert.deepEqual(parseCertAccess('rusak'), d);
  assert.deepEqual(parseCertAccess(JSON.stringify({ print: [] })).print, []);
});
