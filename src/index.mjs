// Şimşek derleyicisi: kaynak -> WebAssembly. Node'da ve tarayıcıda çalışır.
import { parse, SimError } from './parser.mjs';
import { Checker } from './checker.mjs';
import { Optimizer } from './opt.mjs';
import { Gen, IMPORTS } from './codegen.mjs';
import { PRELUDE } from './prelude.mjs';
import { Escape } from './kacis.mjs';
export { SimError };
const LIB = 100000001, MOD = 100000; // hazır kütüphanenin ve modüllerin satırları bu sayılardan başlar
export const place = (line, files) => !line || line >= LIB ? { line: 0, file: 0 } : { line: line % MOD, file: Math.floor(line / MOD), name: files?.[Math.floor(line / MOD)]?.name };

export function compile(src, opt = {}) {
  const files = [{ name: opt.name || '', src }], prog = { fns: [], structs: [], enums: [], top: [] };
  const load = (k, dir) => { // modüller bir kez yüklenir, kullanılmadan önce çalışır
    const p = parse(files[k].src, k * MOD + 1);
    for (const u of p.uses) {
      if (!opt.module) throw new SimError('Bu ortamda modül yüklenemez', u.line, u.col);
      const m = opt.module(u.path, dir); if (!m) throw new SimError(`'${u.path}' modülü bulunamadı`, u.line, u.col);
      if (!files.some(f => f.id === m.id)) { files.push({ name: m.id, id: m.id, src: m.src }); load(files.length - 1, m.dir); }
    }
    for (const q in prog) prog[q].push(...p[q]);
  };
  files[0].id = opt.id; const locate = f => { try { return f(); } catch (e) { if (e instanceof SimError) { const w = place(e.line, files); e.line = w.line; e.file = w.file ? files[w.file] : null; } throw e; } };
  return locate(() => { load(0, opt.dir); return build(prog, opt, files); });
}
function build(prog, opt, files) {
  const ck = new Checker(), main = ck.program(prog, parse(PRELUDE, LIB));
  const allocFn = ck.inst.get('__alloc<>'), roots = [main, ck.strFn, allocFn]; if (ck.usesRegion) roots.push(ck.escFn);
  const maybe = ck.usesRegion && opt.kacis !== false ? new Escape(ck).run(main) : [];
  const op = new Optimizer(opt), live = op.run(roots); for (const n of maybe) op.note(n.line, 'bölge', n.msg);
  const g = new Gen(opt, ck, live, (l, k, m) => op.note(l, k, m)); g.allocFn = allocFn;
  const out = g.module(main);
  return { ...out, usesPar: ck.usesPar, files, report: op.report.filter(r => r.line < MOD).sort((a, b) => a.line - b.line) };
}

// Sonucu çalıştırmak için ortak ana bilgisayar işlevleri
export function host(mem, io, files) {
  const dec = new TextDecoder(), enc = new TextEncoder(); let ex = null;
  const u8 = () => new Uint8Array(mem.buffer), dv = () => new DataView(mem.buffer);
  const str = p => { p >>>= 0; const n = dv().getInt32(p, true); return dec.decode(u8().slice(p + 4, p + 4 + n)); };
  const put = s => { const b = enc.encode(s), p = ex.yer(b.length) >>> 0; u8().set(b, p + 4); return p; };
  const fail = (m, line) => { const w = place(line, files); throw Object.assign(new SimError(m, w.line), { file: w.file ? files[w.file] : null }); };
  const nope = n => () => fail(`${n} bu ortamda yok`);
  const e = {
    mem, print: p => io.print(str(p)), panic: (p, l) => fail(str(p), l), oob: (i, n, l) => fail(`İndis sınır dışında: ${i} (boy ${n})`, l),
    f2s: (v, p) => { let s = Number.isInteger(v) && Math.abs(v) < 1e21 ? v.toFixed(1) : String(v); s = s.replace('Infinity', 'sonsuz').replace('NaN', 'sayıdeğil'); const b = enc.encode(s); u8().set(b, p >>> 0); return b.length; },
    clock: () => performance.now() / 1000, readfile: io.readfile ? p => put(io.readfile(str(p))) : nope('dosyaOku'), writefile: io.writefile ? (p, s) => io.writefile(str(p), str(s)) : nope('dosyaYaz'), readline: io.readline ? () => put(io.readline()) : nope('satırOku'),
    par: io.par || ((s, env, lo, hi, res) => ex.tablo.get(s)(env, lo, hi, res)),
  };
  for (const n in IMPORTS) if (!(n in e)) e[n] = Math[n];
  return { imports: { e }, bind: x => { ex = x; }, str };
}
export function explain(err) { // makine tuzaklarını anlaşılır iletiye çevir
  if (err instanceof SimError) return err; const m = String(err.message);
  if (/divide by zero|remainder by zero/.test(m)) return new SimError('Sıfıra bölme'); if (/call stack/i.test(m)) return new SimError('Yığın taştı: özyineleme çok derin'); if (/overflow/.test(m) && err instanceof WebAssembly.RuntimeError) return new SimError('Bölme taşması'); return err;
}
export function runSync(src, opt = {}, io) {
  const r = compile(src, opt), mem = new WebAssembly.Memory({ initial: r.pages, maximum: 65535 }), h = host(mem, io, r.files), inst = new WebAssembly.Instance(new WebAssembly.Module(r.wasm), h.imports); h.bind(inst.exports);
  const t = performance.now(); try { inst.exports.ana(); } catch (e) { throw explain(e); } return { ...r, ms: performance.now() - t };
}
