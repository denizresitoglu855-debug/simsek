// Tüm dilleri sırayla çalıştırır (aynı anda değil), turların medyanını sonuc.json'a yazar.
// Kullanım: node olcum/kos.mjs <tur> [--py] [ad=program ...]   örnek: node olcum/kos.mjs 5 --py c=olcum_c.exe rust=olcum_rs.exe
// Adı '_gevsek' ile biten program (ör. -ffast-math) farklı sonuç verebilir, sonucu denetlenmez.
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const D = path.dirname(fileURLToPath(import.meta.url)), [t, ...ek] = process.argv.slice(2), tur = Number(t || 5);
const L = { simsek: ['node', [D + '/../simsek.mjs', D + '/olcum.simsek']], simsek_mat_yok: ['node', [D + '/../simsek.mjs', D + '/olcum.simsek', '--mat-yok']], js: ['node', [D + '/olcum.js']] };
for (const e of ek) if (e === '--py') L.py = ['python', [D + '/olcum.py']]; else L[e.slice(0, e.indexOf('='))] = [path.resolve(e.slice(e.indexOf('=') + 1)), []];
const T = {}, R = {};
for (let k = 0; k < tur; k++) for (const [l, [c, a]] of Object.entries(L)) {
  if (l === 'py' && k) continue;
  for (const s of execFileSync(c, a, { encoding: 'utf8' }).trim().split(/\r?\n/)) { const [ad, ms, r] = s.split(';'); ((T[ad] ||= {})[l] ||= []).push(+ms); if (l.endsWith('_gevsek')) continue; const v = Number(r); if (R[ad] === undefined) R[ad] = v; else if (Math.abs(R[ad] - v) > 1e-9 * Math.max(1, Math.abs(v))) throw new Error(`${ad}: ${l} farklı sonuç verdi: ${v} ≠ ${R[ad]}`); }
}
const med = a => a.sort((x, y) => x - y)[a.length >> 1], out = {}; for (const ad in T) { out[ad] = {}; for (const l in T[ad]) out[ad][l] = +med(T[ad][l]).toPrecision(4); }
fs.writeFileSync(D + '/sonuc.json', JSON.stringify(out, null, 1)); console.table(out);
