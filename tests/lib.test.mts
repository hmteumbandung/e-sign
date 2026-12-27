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
