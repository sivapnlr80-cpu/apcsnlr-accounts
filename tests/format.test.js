const test = require('node:test'), eq = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
// The browser files, with the same workbook library the site uses. The workbook is made up.
const dir = path.join(__dirname, '../docs'), ctx = vm.createContext({ console, setTimeout, clearTimeout, setImmediate, queueMicrotask, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, Blob, Buffer, process, URL });
ctx.window = ctx.self = ctx.globalThis = ctx;
for (const f of ['vendor/exceljs.min.js', 'audit/engine.js', 'audit/calc.js', 'audit/format.js', 'audit/sheets.js', 'audit/pdf-out.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), ctx);
test('the lists behind dropdowns are not on the page, and are offered as choices', async () => {
  const X = vm.runInContext('ExcelJS', ctx), wb = new X.Workbook(), d = wb.addWorksheet('DATA'), r = wb.addWorksheet('Report');
  d.getCell('A1').value = 'Mandal'; d.getCell('B1').value = 'Two'; d.getCell('B1').dataValidation = { type: 'list', formulae: ['$G$2:$G$4'] }; ['One', 'Two', 'Three'].forEach((t, i) => { d.getCell('G' + (i + 2)).value = t; });
  d.getCell('A9').value = 'Kind'; d.getCell('A9').worksheet.getRow(9).hidden = true; d.getRow(10).hidden = true; d.getCell('A10').value = 4500; d.getCell('Q1').value = 'REPORT';
  r.pageSetup.printArea = 'A1:C5'; r.getCell('A1').value = 'REPORT'; r.getCell('B2').value = 'Total 2025-26'; r.getCell('H1').value = 'DATA'; r.getCell('H2').value = 'Note outside';
  const doc = await vm.runInContext('Format', ctx).openXlsx(await wb.xlsx.writeBuffer());
  eq.deepEqual([...doc.units.map(u => u.at + '=' + u.text)], ['DATA!A1=Mandal', 'DATA!B1=Two', 'DATA!Q1=REPORT', 'DATA!A10=4500', 'Report!A1=REPORT', 'Report!B2=Total 2025-26', 'Report!H2=Note outside']);
  eq.deepEqual([...doc.units[1].list], ['One', 'Two', 'Three']); eq.equal(new Set(doc.units.map(u => u.id)).size, 7); eq.ok(doc.units[3].id > 5);
  const out = new X.Workbook(); await out.xlsx.load(await doc.save(u => ({ text: u.at === 'DATA!B1' ? 'Three' : u.text }))); const o = out.getWorksheet('DATA'); eq.deepEqual([o.getCell('B1').value, o.getCell('G3').value, o.getCell('B1').dataValidation.type], ['Three', 'Two', 'list']);
});
test('the statements of last year\'s workbook are filled from the books', async () => {
  const X = vm.runInContext('ExcelJS', ctx), wb = new X.Workbook(), d = wb.addWorksheet('DATA'), r = wb.addWorksheet('R&P'), b = wb.addWorksheet('Balance Sheet'), rows = (ws, l) => l.forEach((v, i) => v.forEach((x, k) => { if (x != null) ws.getCell(i + 1, k + 1).value = x; }));
  rows(d, [['Opening Cash Balance', ':', 40]]);
  rows(r, [['RECEIPTS AND PAYMENTS 2025-26'], ['Sl. No.', 'RECEIPTS', 'AMOUNT Rs.', 'PAYMENTS', 'AMOUNT Rs.'], [1, 'Old receipt', 60, 'Old payment', 10], [], [null, 'Total', { formula: 'SUM(C3:C4)', result: 60 }, 'Total', { formula: 'SUM(E3:E4)', result: 10 }], [null, 'O.B.', { formula: 'DATA!C1', result: 40 }, 'C.B.', { formula: 'C7-E5', result: 90 }], [null, 'Grand Total', { formula: 'SUM(C5:C6)', result: 100 }, 'Grand Total', { formula: 'SUM(E5:E6)', result: 100 }]]);
  rows(b, [['BALANCE SHEET'], ['Sl. No.', 'LIABILITIES', 'As on 31-03-2026', 'As on 31-03-2025'], [1, 'Share Capital', 90, 40], [null, 'Total', { formula: 'SUM(C3:C3)', result: 90 }, { formula: 'SUM(D3:D3)', result: 40 }], [], ['Sl. No.', 'ASSETS', 'As on 31-03-2026', 'As on 31-03-2025'], [1, 'Cash on hand', { formula: "'R&P'!E6", result: 90 }, 40], [null, 'Total', { formula: 'SUM(C7:C7)', result: 90 }, { formula: 'SUM(D7:D7)', result: 40 }]]);
  const buf = await wb.xlsx.writeBuffer(), F = vm.runInContext('Format', ctx), S = vm.runInContext('Sheets', ctx), heads = [['Fees', 'income'], ['Rent', 'income'], ['Interest', 'income'], ['Salary', 'expense'], ['Share Capital', 'liability'], ['Furniture', 'asset']].map(([name, type]) => ({ name, type }));
  const st = { audit: { name: 'S', year: '2026-27', heads, adj: [], answers: {}, prev: { year: '2025-26', ie: [], bs: [{ side: 'L', name: 'Share Capital', amount: 90, kind: 'other' }, { side: 'A', name: 'Cash on hand', amount: 90, kind: 'cash' }] } }, pages: [{ id: 'a', n: 1, date: '2026-04-01', opening: 90, entries: [['R', 'Fees', 30], ['R', 'Rent', 20], ['R', 'Interest', 5], ['R', 'Share Capital', 10], ['P', 'Salary', 45], ['P', 'Furniture', 15]].map(([side, head, cash]) => ({ side, head, cash, bank: 0 })) }] };
  const doc = await F.openXlsx(buf), get = F.resolver(st, { set: {}, keep: {}, why: {} }, {}), B = await doc.build(get, st), v = n => Object.fromEntries(S.cells(B, n).map(c => [vm.runInContext('Calc', ctx).colName(c.c) + c.r, c.text]));
  const p = v('R&P'), q = v('Balance Sheet'); eq.deepEqual([p.B3, p.C3, p.B6, p.C6, p.D4, p.E4], ['Fees', '30.00', 'Share Capital', '10.00', 'Furniture', '15.00']);
  eq.deepEqual([p.B7, p.C7, p.E7, p.C8, p.E8, p.C9, p.E9], ['Total', '65', '60', '90', '95', '155', '155']);
  eq.deepEqual([q.C3, q.D3, q.B4, q.C4, q.C5, q.B8, q.C8, q.B9, q.C9, q.C10, q.D10], ['100.00', '90.00', 'Accumulated surplus', '10.00', '110', 'Cash on hand', '95', 'Furniture', '15.00', '110', '90']);
  eq.deepEqual([...B.sheets.filter(s => s.helper).map(s => s.name)], ['DATA']);
  const out = new X.Workbook(); await out.xlsx.load(await doc.save(get, st)); eq.equal(out.getWorksheet('DATA').state, 'hidden'); for (const n of ['R&P', 'Balance Sheet']) eq.deepEqual([out.getWorksheet(n).pageSetup.paperSize, out.getWorksheet(n).pageSetup.orientation], [5, 'portrait']);
  const pdf = Buffer.from(await vm.runInContext('PdfOut', ctx).workbook(B, 'S')).toString('latin1'); eq.match(pdf, /^%PDF-1\.4/); eq.equal((pdf.match(/MediaBox\[0 0 612 1008\]/g) || []).length, 2);
});
