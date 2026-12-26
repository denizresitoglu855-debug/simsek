#!/usr/bin/env node
// Kullanım: simsek dosya.simsek [--rapor] [--sure] [--wasm çıktı.wasm] [--mat-yok] [--simd-yok] [--is N]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import v8 from 'node:v8';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { compile, host, explain, SimError } from './src/index.mjs';

if (!process.versions.electron) v8.setFlagsFromString('--no-liftoff'); // her işlev doğrudan en iyi makine koduna derlensin (VS Code'un motoru bu ayarla çöküyor)
if (!isMainThread) { // paralel işçi: aynı belleği paylaşır, kendi yığınından ayırır
  const { module, mem, ctl, id } = workerData, C = new Int32Array(ctl), R = new BigInt64Array(ctl, 64), h = host(mem, { print: s => fs.writeSync(1, s + '\n') }), ex = new WebAssembly.Instance(module, h.imports).exports; h.bind(ex);
  ex.hp.value = 0; ex.lim.value = 0; ex.rs.value = ex.yer(512) + 4;
  let seen = 0; Atomics.add(C, 3, 1); Atomics.notify(C, 3);
  for (;;) { Atomics.wait(C, 0, seen); seen = Atomics.load(C, 0); if (Atomics.load(C, 4)) break; work(ex, C, R, id); if (Atomics.sub(C, 1, 1) === 1) Atomics.notify(C, 1); }
} else {
  const a = process.argv.slice(2), flag = n => { const i = a.indexOf(n); if (i < 0) return false; a.splice(i, 1); return true; }, val = n => { const i = a.indexOf(n); return i < 0 ? null : a.splice(i, 2)[1]; };
  const rap = flag('--rapor'), sure = flag('--sure'), noMath = flag('--mat-yok'), noSimd = flag('--simd-yok'), wasmOut = val('--wasm'), nw = Number(val('--is') || Math.max(1, os.cpus().length)), file = a[0];
  if (!file) { console.log('Kullanım: simsek dosya.simsek [--rapor] [--sure] [--wasm çıktı.wasm] [--mat-yok] [--simd-yok] [--is N]'); process.exit(1); }
  if (!fs.existsSync(file)) { console.error(`Dosya bulunamadı: ${file}`); process.exit(1); }
  const src = fs.readFileSync(file, 'utf8'), module = (p, dir) => { const id = path.resolve(dir, p); return fs.existsSync(id) ? { id, dir: path.dirname(id), src: fs.readFileSync(id, 'utf8') } : null; }; let ws = [], C;
  let buf = []; const flush = () => { if (buf.length) { fs.writeSync(1, buf.join('\n') + '\n'); buf = []; } };
  try {
    const t0 = performance.now(), r = compile(src, { math: !noMath, simd: !noSimd, shared: nw > 1, id: path.resolve(file), dir: path.dirname(path.resolve(file)), module }); const t1 = performance.now();
    if (wasmOut) { fs.writeFileSync(wasmOut, r.wasm); console.log(`${wasmOut}: ${r.wasm.length} bayt`); process.exit(0); }
    if (rap) for (const x of r.report) console.log(`  [${x.kind}] satır ${x.line}: ${x.msg}`);
    const wmod = new WebAssembly.Module(r.wasm), mem = new WebAssembly.Memory({ initial: r.pages, maximum: 65535, shared: r.shared }), io = { print: s => { buf.push(s); if (buf.length > 512) flush(); }, readfile: p => fs.readFileSync(p, 'utf8'), writefile: (p, s) => fs.writeFileSync(p, s), readline: () => { const b = Buffer.alloc(1), o = []; try { while (fs.readSync(0, b, 0, 1) && b[0] !== 10) o.push(b[0]); } catch { /* girdi bitti */ } return Buffer.from(o).toString('utf8').replace(/\r$/, ''); } };
    let ex;
    if (r.shared) {
      const ctl = new SharedArrayBuffer(128); C = new Int32Array(ctl); const R = new BigInt64Array(ctl, 64);
      ws = Array.from({ length: nw - 1 }, (_, i) => new Worker(fileURLToPath(import.meta.url), { workerData: { module: wmod, mem, ctl, id: i + 1 } })); ws.forEach(w => { w.unref(); w.on('error', () => {}); });
      while (Atomics.load(C, 3) < nw - 1) Atomics.wait(C, 3, Atomics.load(C, 3), 1000);
      io.par = (slot, env, lo, hi, res, stride) => {
        if (hi <= lo) return; const n = hi - lo, ch = n / BigInt(nw * 8) || 1n; C[5] = slot; C[6] = env; C[7] = res; C[8] = stride; C[9] = 0; R[0] = lo; R[1] = hi; R[2] = ch;
        Atomics.store(C, 1, nw - 1); Atomics.add(C, 0, 1); Atomics.notify(C, 0); let er; try { work(ex, C, R, 0); } catch (e) { er = e; }
        for (let k; (k = Atomics.load(C, 1)) > 0;) Atomics.wait(C, 1, k, 1000); if (er) throw er; if (Atomics.load(C, 9)) throw new SimError('Paralel döngüde bir iş parçacığı hata verdi');
      };
    }
    const h = host(mem, io, r.files); ex = new WebAssembly.Instance(wmod, h.imports).exports; h.bind(ex);
    const t2 = performance.now(); try { ex.ana(); } finally { flush(); } const t3 = performance.now();
    if (sure) console.log(`derleme ${(t1 - t0).toFixed(1)} ms, hazırlık ${(t2 - t1).toFixed(1)} ms, çalışma ${(t3 - t2).toFixed(2)} ms`);
    if (C) { Atomics.store(C, 4, 1); Atomics.add(C, 0, 1); Atomics.notify(C, 0); }
  } catch (e0) {
    flush(); const e = explain(e0); if (!(e instanceof SimError)) throw e;
    const name = e.file ? path.relative('.', e.file.id) : file, text = e.file ? e.file.src : src; console.error(`Hata${e.line ? ` (${name}:${e.line}${e.col ? ':' + e.col : ''})` : ''}: ${e.message}`); if (e.line && text.split('\n')[e.line - 1] !== undefined) console.error('  ' + text.split('\n')[e.line - 1].trimEnd()); process.exit(1);
  }
}
function work(ex, C, R, id) { // parçaları ortak sayaçtan kap
  try { for (;;) { const lo = Atomics.add(R, 0, R[2]); if (lo >= R[1]) return; const hi = lo + R[2] < R[1] ? lo + R[2] : R[1]; ex.tablo.get(C[5])(C[6], lo, hi, C[7] + id * C[8]); } }
  catch (e) { Atomics.store(C, 9, 1); if (id === 0) throw e; }
}
