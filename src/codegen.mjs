// Şimşek: WebAssembly makine kodu üreticisi (sınır denetimi sürümleme + SIMD vektörleştirme dahil)
import { T, I, bin, isRef, isInt, isFlt, esz } from './checker.mjs';
import { walk, walkAll, count, ser } from './opt.mjs';
import { SimError } from './parser.mjs';

const vt = t => t === T.int ? 0x7e : t === T.float ? 0x7c : t === T.f32 ? 0x7d : t === V128 ? 0x7b : 0x7f;
const V128 = { k: 'v128', key: 'v128' };
const leb = (o, v) => { v >>>= 0; do { let b = v & 127; v >>>= 7; if (v) b |= 128; o.push(b); } while (v); };
const sleb = (o, v) => { v = BigInt(v); for (;;) { const b = Number(v & 127n); v >>= 7n; if ((v === 0n && !(b & 64)) || (v === -1n && (b & 64))) { o.push(b); return; } o.push(b | 128); } };
const fb = new DataView(new ArrayBuffer(8));
const OPI = { // int, i32, float, f32
  '+': [0x7c, 0x6a, 0xa0, 0x92], '-': [0x7d, 0x6b, 0xa1, 0x93], '*': [0x7e, 0x6c, 0xa2, 0x94], '/': [0x7f, 0x6d, 0xa3, 0x95], '%': [0x81, 0x6f], '&': [0x83, 0x71], '|': [0x84, 0x72], '^': [0x85, 0x73], '<<': [0x86, 0x74], '>>': [0x87, 0x75],
  '==': [0x51, 0x46, 0x61, 0x5b], '!=': [0x52, 0x47, 0x62, 0x5c], '<': [0x53, 0x48, 0x63, 0x5d], '>': [0x55, 0x4a, 0x64, 0x5e], '<=': [0x57, 0x4c, 0x65, 0x5f], '>=': [0x59, 0x4e, 0x66, 0x60],
};
const M1 = { sqrt: [0x9f, 0x91], abs: [0x99, 0x8b], floor: [0x9c, 0x8e], ceil: [0x9b, 0x8d], nearest: [0x9e, 0x90] };
const VEC = { // [şerit, splat, +, -, *, /, min, max, neg, sqrt, abs]
  int: { n: 2, splat: 18, ext: 29, '+': 206, '-': 209, '*': 213 }, float: { n: 2, splat: 20, ext: 33, '+': 240, '-': 241, '*': 242, '/': 243, min: 244, max: 245, neg: 237, sqrt: 239, abs: 236 },
  i32: { n: 4, splat: 17, ext: 27, '+': 174, '-': 177, '*': 181 }, f32: { n: 4, splat: 19, ext: 31, '+': 228, '-': 229, '*': 230, '/': 231, min: 232, max: 233, neg: 225, sqrt: 227, abs: 224 },
};
export const IMPORTS = { print: ['i', ''], panic: ['ii', ''], oob: ['lli', ''], f2s: ['di', 'i'], par: ['iillii', ''], clock: ['', 'd'], pow: ['dd', 'd'], atan2: ['dd', 'd'], ...Object.fromEntries(['sin', 'cos', 'tan', 'exp', 'log', 'atan', 'asin', 'acos'].map(n => [n, ['d', 'd']])), readfile: ['i', 'i'], writefile: ['ii', ''], readline: ['', 'i'] };
const SG = { i: 0x7f, l: 0x7e, d: 0x7c };
const BASE = 2048; // 0..1023 sıfır sayfası, 1024..2047 bölge yığını

export class Gen {
  constructor(opt, ck, live, note) {
    this.o = opt; this.ck = ck; this.live = [...live]; this.note = note; this.types = new Map(); this.tl = []; this.data = new Uint8Array(65536); this.dp = BASE; this.strs = new Map();
    this.gbase = this.alloc(ck.gsize, 8); this.slots = new Map(); this.elems = []; this.impIx = {}; this.regions = ck.usesRegion;
  }
  alloc(n, al = 4) { this.dp = (this.dp + al - 1) & -al; const p = this.dp; this.dp += n; if (this.dp > this.data.length) { const d = new Uint8Array(Math.max(this.dp, this.data.length * 2)); d.set(this.data); this.data = d; } return p; }
  w32(p, v) { new DataView(this.data.buffer).setInt32(p, v, true); }
  str(s) { let p = this.strs.get(s); if (p === undefined) { const b = new TextEncoder().encode(s); p = this.alloc(4 + b.length); this.w32(p, b.length); this.data.set(b, p + 4); this.strs.set(s, p); } return p; }
  unit(tag) { const k = '\0unit' + tag; let p = this.strs.get(k); if (p === undefined) { p = this.alloc(8, 8); this.w32(p, tag); this.strs.set(k, p); } return p; }
  type(ps, rs) { const k = ps + '>' + rs; let i = this.types.get(k); if (i === undefined) { i = this.tl.length; this.tl.push([ps, rs]); this.types.set(k, i); } return i; }
  slot(f) { let s = this.slots.get(f); if (s === undefined) { s = this.elems.length + 1; this.elems.push(f); this.slots.set(f, s); } return s; }

  module(main) {
    const names = Object.keys(IMPORTS); names.forEach((n, i) => { this.impIx[n] = i; });
    const idx = new Map(this.live.map((f, i) => [f, names.length + i])); this.idx = idx;
    const sigs = this.live.map(f => this.type(f.ps.map(vt), f.ret === T.void || f.ret === T.never ? [] : [vt(f.ret)]));
    const codes = this.live.map(f => this.fn(f));
    const o = [0, 97, 115, 109, 1, 0, 0, 0], sec = (id, f) => { const b = []; f(b); o.push(id); leb(o, b.length); for (const x of b) o.push(x); }, nm = (b, s) => { const e = new TextEncoder().encode(s); leb(b, e.length); b.push(...e); };
    const impT = names.map(n => this.type([...IMPORTS[n][0]].map(c => SG[c]), [...IMPORTS[n][1]].map(c => SG[c])));
    const heap = (this.alloc(0, 16) + 15) & -16, pages = Math.ceil(heap / 65536) + 16, shared = !!this.o.shared && this.ck.usesPar;
    sec(1, b => { leb(b, this.tl.length); for (const [p, r] of this.tl) { b.push(0x60); leb(b, p.length); b.push(...p); leb(b, r.length); b.push(...r); } });
    sec(2, b => { leb(b, names.length + 1); names.forEach((n, i) => { nm(b, 'e'); nm(b, n); b.push(0); leb(b, impT[i]); }); nm(b, 'e'); nm(b, 'mem'); b.push(2, shared ? 3 : 1); leb(b, pages); leb(b, 65535); });
    sec(3, b => { leb(b, sigs.length); sigs.forEach(s => leb(b, s)); });
    sec(4, b => { b.push(1, 0x70, 0); leb(b, this.elems.length + 1); });
    const gl = [heap, pages * 65536, -1, 0, 1024, 0];
    sec(6, b => { leb(b, gl.length); gl.forEach(v => { b.push(0x7f, 1, 0x41); sleb(b, v | 0); b.push(0x0b); }); });
    sec(7, b => {
      const ex = [['ana', 0, idx.get(main)], ['yer', 0, idx.get(this.ck.strFn)], ['tablo', 1, 0], ['hp', 3, 0], ['lim', 3, 1], ['rs', 3, 4]].filter(x => x[2] !== undefined);
      leb(b, ex.length); ex.forEach(([n, k, i]) => { nm(b, n); b.push(k); leb(b, i); });
    });
    if (this.elems.length) sec(9, b => { b.push(1, 0, 0x41); sleb(b, 1); b.push(0x0b); leb(b, this.elems.length); this.elems.forEach(f => leb(b, idx.get(f))); });
    { const parts = []; leb(parts, codes.length); let len = parts.length; codes.forEach(c => { const h = []; leb(h, c.length); c.h = h; len += h.length + c.length; }); o.push(10); leb(o, len); for (const x of parts) o.push(x); for (const c of codes) { for (const x of c.h) o.push(x); for (const x of c) o.push(x); } }
    // sıfır olmayan veri parçaları
    sec(11, b => { b.push(1, 0, 0x41); sleb(b, BASE); b.push(0x0b); leb(b, this.dp - BASE); for (let i = BASE; i < this.dp; i++) b.push(this.data[i]); });
    return { wasm: new Uint8Array(o), pages, shared };
  }

  fn(f) {
    this.f = f; this.c = []; this.depth = 0; this.lab = new Map(); this.regs = []; this.loc = f.locals; this.free = {}; this.unchk = new Set(); const np = f.np;
    if (f.caps) for (const c of f.caps) { this.get(0); this.load(c.t, c.off); this.set(c.l); }
    this.ss(f.body); if (f.ret !== T.void) this.c.push(0x00); this.c.push(0x0b);
    const h = [], runs = []; for (let i = np; i < this.loc.length; i++) { const v = vt(this.loc[i].t); if (runs.length && runs[runs.length - 1][1] === v) runs[runs.length - 1][0]++; else runs.push([1, v]); }
    leb(h, runs.length); for (const [n, v] of runs) { leb(h, n); h.push(v); }
    for (const x of this.c) h.push(x); return h;
  }
  tmp(t) { const k = vt(t), l = (this.free[k] ||= []).pop(); if (l !== undefined) return l; this.loc.push({ t }); return this.loc.length - 1; }
  rel(...ls) { for (const l of ls) this.free[vt(this.loc[l].t)].push(l); }
  get(l) { this.c.push(0x20); leb(this.c, l); } set(l) { this.c.push(0x21); leb(this.c, l); } tee(l) { this.c.push(0x22); leb(this.c, l); }
  gg(i) { this.c.push(0x23); leb(this.c, i); } gs(i) { this.c.push(0x24); leb(this.c, i); }
  i32(v) { this.c.push(0x41); sleb(this.c, v | 0); } i64(v) { this.c.push(0x42); sleb(this.c, BigInt.asIntN(64, BigInt(v))); }
  op(...b) { for (const x of b) this.c.push(x); }
  open(op, t) { this.c.push(op, t === undefined || t === T.void || t === T.never ? 0x40 : vt(t)); this.depth++; return this.depth; }
  end() { this.c.push(0x0b); this.depth--; }
  br(d, cond) { this.c.push(cond ? 0x0d : 0x0c); leb(this.c, this.depth - d); }
  mem(op, al, off) { this.c.push(op, al); leb(this.c, off); }
  load(t, off = 0) { t === T.int ? this.mem(0x29, 3, off) : t === T.float ? this.mem(0x2b, 3, off) : t === T.f32 ? this.mem(0x2a, 2, off) : esz(t) === 1 ? this.mem(0x2d, 0, off) : this.mem(0x28, 2, off); }
  store(t, off = 0) { t === T.int ? this.mem(0x37, 3, off) : t === T.float ? this.mem(0x39, 3, off) : t === T.f32 ? this.mem(0x38, 2, off) : esz(t) === 1 ? this.mem(0x3a, 0, off) : this.mem(0x36, 2, off); }
  call(f) { this.c.push(0x10); leb(this.c, this.idx.get(f)); } imp(n) { this.c.push(0x10); leb(this.c, this.impIx[n]); }
  simd(op) { this.c.push(0xfd); leb(this.c, op); }

  // ---- deyimler
  ss(l) { for (const s of l) this.s(s); }
  leave(to) { if (this.regs.length > to) this.unreg(this.regs[to]); }
  unreg(s) { // bölgeyi kapat: yığın işaretçisini geri al
    this.get(s[0]); this.gg(5); this.get(s[0]); this.gg(5); this.op(0x4f, 0x1b); this.gs(0); this.get(s[1]); this.gs(2); this.get(s[2]); this.gs(3);
  }
  jump(id) { const l = this.lab.get(id); this.leave(l.r); this.br(l.d); }
  s(s) {
    switch (s.k) {
      case 'set': this.e(s.e); if (s.e.t !== T.never) this.set(s.l); return;
      case 'expr': if (s.e.k === 'get' || s.e.k === 'const') return; this.e(s.e); if (s.e.t !== T.void && s.e.t !== T.never) this.op(0x1a); return;
      case 'ret': if (s.e) this.e(s.e); this.leave(0); this.op(0x0f); return;
      case 'brv': if (s.e) this.e(s.e); this.jump(s.id); return;
      case 'brk': this.jump(s.id); return;
      case 'cont': this.jump('c' + s.id); return;
      case 'gset': this.i32(this.gbase + s.g); this.e(s.e); if (isRef(s.t)) this.barrier(null, s.ln); this.store(s.t); return;
      case 'store': this.e(s.p); this.e(s.e); if (isRef(s.t) && !s.init && this.regions) { const v = this.tmp(T.i32), p = this.tmp(T.i32); this.set(v); this.tee(p); this.get(v); this.barrier(p, s.ln); this.rel(v, p); } this.store(s.t, s.off); return;
      case 'hset': this.e(s.a); this.e(s.e); if (s.off === 8 && this.regions) { const v = this.tmp(T.i32), p = this.tmp(T.i32); this.set(v); this.tee(p); this.get(v); this.barrier(p, s.ln); this.rel(v, p); } this.store(T.i32, s.off); return;
      case 'idxset': {
        const rf = isRef(s.t) && this.regions; if (!rf) { this.addr(s); const ao = this.ao; this.e(s.e); this.store(s.t, ao); return; }
        const p = this.tmp(T.i32), v = this.tmp(T.i32); this.addr(s); const ao = this.ao; this.e(s.e); this.set(v); this.tee(p); this.get(v); this.barrier(p, s.ln); this.store(s.t, ao); this.rel(p, v); return;
      }
      case 'copy': case 'fill': this.e(s.d); this.e(s.k === 'copy' ? s.s : s.v); this.e(s.n); s.k === 'copy' ? this.op(0xfc, 0x0a, 0, 0) : this.op(0xfc, 0x0b, 0); return;
      case 'wgs': this.e(s.e); this.gs(s.i); return;
      case 'region': {
        this.gg(0); this.set(s.s[0]); this.gg(2); this.set(s.s[1]); this.gg(3); this.set(s.s[2]);
        this.gg(3); this.i32(120); this.op(0x4e); this.open(0x04); this.i32(this.str('Bölgeler çok derin')); this.i32(0); this.imp('panic'); this.end();
        this.gg(4); this.gg(3); this.i32(2); this.op(0x74, 0x6a); this.gg(0); this.store(T.i32); this.gg(3); this.i32(1); this.op(0x6a); this.gs(3);
        this.get(s.s[1]); this.i32(-1); this.op(0x46); this.open(0x04); this.gg(0); this.gs(2); this.end();
        this.regs.push(s.s); this.ss(s.ss); this.regs.pop(); this.unreg(s.s); return;
      }
      case 'while': {
        this.pre(s); const b = this.open(0x02); this.lab.set(s.id, { d: b, r: this.regs.length }); const l = this.open(0x03); this.lab.set('c' + s.id, { d: l, r: this.regs.length });
        if (!(s.c.k === 'const' && s.c.v)) { this.e(s.c); this.op(0x45); this.br(b, true); } this.ss(s.body); this.br(l); this.end(); this.end(); return;
      }
      case 'for': return this.for(s);
    }
    throw new Error('deyim: ' + s.k);
  }
  barrier(p, line) { // yığında değer var; bölge değeri dışarı yazılıyorsa durdur
    if (!this.regions) return; const v = this.tmp(T.i32); this.tee(v); this.get(v); this.gg(2); this.op(0x4f); this.open(0x04); p === null ? this.i32(0) : this.get(p); this.get(v); this.i32(line || 0); this.call(this.ck.escFn); this.end(); this.rel(v);
  }
  pre(n) { // dizi başlıklarını döngüden önce yerel değişkenlere al
    for (const h of n.pre || []) { const p = this.tmp(T.i32); this.safe(h.base); this.tee(p); this.load(T.i32, 8); this.set(h.d); this.get(p); this.load(T.i32, 0); this.op(0xad); this.set(h.n); this.rel(p); }
  }
  safe(e) { // tuzağa düşmeden değerlendir: sınır dışıysa 0 (boş dizi) verir
    if (e.k === 'load') { this.safe(e.p); this.load(e.t, e.off); return; }
    if (e.k !== 'idx') return this.e(e);
    const i = this.tmp(T.int), d = this.tmp(T.i32), n = this.tmp(T.int);
    if (e.d !== undefined) { this.get(e.d); this.set(d); this.get(e.n); this.set(n); } else { this.safe(e.a); this.tee(d); this.load(T.i32, 0); this.op(0xad); this.set(n); this.get(d); this.load(T.i32, 8); this.set(d); }
    this.e(e.i); this.tee(i); this.get(n); this.op(0x54); this.open(0x04, T.i32); this.get(d); this.get(i); this.op(0xa7); this.i32(2); this.op(0x74, 0x6a); this.load(T.i32); this.op(0x05); this.i32(0); this.end(); this.rel(i, d, n);
  }
  // ---- her döngüsü
  for(n) {
    const H = this.tmp(T.int), l = n.l; this.e(n.lo); if (n.hi.k === 'const') { this.set(l); this.e(n.hi); this.set(H); } else { const a = this.tmp(T.int); this.set(a); this.e(n.hi); this.set(H); this.get(a); this.set(l); this.rel(a); }
    if (n.jump) this.jumpLoop(n, H);
    const b = this.open(0x02); this.lab.set(n.id, { d: b, r: this.regs.length });
    this.get(l); this.get(H); this.op(0x59); this.br(b, true); this.pre(n);
    const inner = !count(n.body, x => x.k === 'for' || x.k === 'while'), v = inner && this.o.bounds !== false && !n.jump ? this.versions(n) : null;
    let won = !!n.jump;
    if (v && v.conds.length) {
      v.conds.forEach((c, i) => { this.cond(c, l, H); if (i) this.op(0x71); }); this.open(0x04);
      this.unchk.add(n); const vec = this.o.simd !== false ? this.vector(n, v) : null; if (vec) { won = true; this.vecLoop(n, vec, H); this.get(l); this.get(H); this.op(0x59); this.br(b, true); }
      this.scalar(n, H); this.unchk.delete(n); this.br(b); this.end();
    }
    if (n.strict && !won && this.o.math !== false && this.o.simd !== false && this.o.bounds !== false && this.o.inline !== false) { // verilen hız sözü tutulamıyorsa derleme durur
      const arr = count(n.body, x => x.k === 'idx' || x.k === 'idxset') > 0;
      throw new SimError(`'hızlı her' sözü tutulamadı: ${!inner ? 'yalnızca en içteki döngü vektörleştirilebilir' : arr ? 'dizi erişimleri SIMD için uygun değil (koşul, çağrı, karışık eleman tipi, kaydırmalı bağımlılık veya desteklenmeyen işlem)' : n.why || 'döngü hızlandırılamıyor'}. Döngüyü değiştir ya da 'hızlı' sözcüğünü kaldır`, n.line);
    }
    this.scalar(n, H); this.end(); this.rel(H);
  }
  scalar(n, H) {
    const t = this.open(0x03), hasC = count(n.body, x => x.k === 'cont' && x.id === n.id);
    if (hasC) { const c = this.open(0x02); this.lab.set('c' + n.id, { d: c, r: this.regs.length }); } this.ss(n.body); if (hasC) this.end();
    this.get(n.l); this.i64(1); this.op(0x7c); this.tee(n.l); this.get(H); this.op(0x53); this.br(t, true); this.end();
  }
  // Dizi indisleri s*i + e biçimindeyse sınırları döngüden önce bir kez denetle
  versions(n) {
    const asg = n.asg || new Set(), conds = new Map(); let any = false, over = false; if (!n.asg) return null;
    const inv = e => e.k === 'const' || (e.k === 'get' && !asg.has(e.l) && e.l !== n.l) || (e.k === 'bin' && ['+', '-', '*'].includes(e.o) && inv(e.a) && inv(e.b));
    const aff = e => { // {s, e} : s*i + e
      if (e.t !== T.int) return null; if (e.k === 'get' && e.l === n.l) return { s: I.i(1), e: I.i(0) }; if (inv(e)) return { s: I.i(0), e };
      if (e.k !== 'bin') return null; const a = aff(e.a), b = aff(e.b); if (!a || !b) return null;
      if (e.o === '+') return { s: bin('+', a.s, b.s), e: bin('+', a.e, b.e) }; if (e.o === '-' && b.s.k === 'const' && b.s.v === 0n) return { s: a.s, e: bin('-', a.e, b.e) };
      if (e.o === '*') { if (a.s.k === 'const' && a.s.v === 0n) return { s: bin('*', b.s, a.e), e: bin('*', b.e, a.e) }; if (b.s.k === 'const' && b.s.v === 0n) return { s: bin('*', a.s, b.e), e: bin('*', a.e, b.e) }; } return null;
    };
    walkAll(n.body, x => {
      if ((x.k !== 'idx' && x.k !== 'idxset') || x.d === undefined || x.nochk) return; any = true; const a = aff(x.i); if (!a || (a.s.k === 'const' && a.s.v === 0n)) return;
      const k = `${x.n}|${ser(a.s)}|${ser(a.e)}`; if (!conds.has(k)) { if (conds.size >= 12) { over = true; return; } conds.set(k, { n: x.n, ...a }); }
      x.vf = n; x.af = a;
    });
    return { conds: [...conds.values()], any, over };
  }
  cond(c, l, H) {
    if (c.s.k === 'const' && c.s.v === 1n) { // A = l+e >= 0, A <= B, B = H+e <= n
      const A = this.tmp(T.int), B = this.tmp(T.int); this.get(l); this.e(c.e); this.op(0x7c); this.tee(A); this.i64(0); this.op(0x59); this.get(H); this.e(c.e); this.op(0x7c); this.tee(B); this.get(c.n); this.op(0x57, 0x71); this.get(A); this.get(B); this.op(0x57, 0x71); this.rel(A, B); return;
    }
    const s = this.tmp(T.int), e = this.tmp(T.int); this.e(c.s); this.set(s); this.e(c.e); this.set(e);
    this.get(s); this.i64(1n << 31n); this.op(0x54); this.get(H); this.i64(1n << 31n); this.op(0x54, 0x71); this.get(l); this.i64(0); this.op(0x59, 0x71); this.get(e); this.i64(1n << 61n); this.op(0x7c); this.i64(1n << 62n); this.op(0x54, 0x71);
    this.get(l); this.get(s); this.op(0x7e); this.get(e); this.op(0x7c); this.i64(0); this.op(0x59, 0x71); this.get(H); this.i64(1); this.op(0x7d); this.get(s); this.op(0x7e); this.get(e); this.op(0x7c); this.get(c.n); this.op(0x53, 0x71); this.rel(s, e);
  }
  // ---- SIMD
  vector(n, v) {
    if (v.over) return null; let el = null, cost = 0; const writes = [], reads = [], reds = [], priv = new Map(), splats = new Map(), asg = n.asg;
    const inv = e => e.k === 'const' || (e.k === 'get' && !asg.has(e.l) && e.l !== n.l) || (e.k === 'bin' && ['+', '-', '*'].includes(e.o) && inv(e.a) && inv(e.b));
    const ty = t => { if (![T.int, T.float, T.i32, T.f32].includes(t)) return false; el ||= t; return el === t; }, one = x => x.vf === n && x.af.s.k === 'const' && x.af.s.v === 1n;
    const ok = e => {
      if (!ty(e.t)) return false; cost++; if (inv(e)) { const k = ser(e); if (!splats.has(k)) splats.set(k, { e }); return true; }
      switch (e.k) {
        case 'get': return priv.has(e.l); case 'idx': if (!one(e)) return false; reads.push(e); return true;
        case 'bin': if (e.o === '<<' && isInt(e.t) && e.b.k === 'const') return ok(e.a); return e.t !== T.bool && !!VEC[e.t.k][e.o] && ok(e.a) && ok(e.b);
        case 'neg': return isFlt(e.t) && ok(e.a); case 'm1': return ['sqrt', 'abs'].includes(e.o) && ok(e.a); case 'm2': return isFlt(e.t) && ok(e.a) && ok(e.b);
        case 'seq': return e.ss.every(st) && !!e.e && ok(e.e);
      }
      return false;
    };
    const st = s => {
      if (s.k === 'expr' && s.e.k === 'seq') return s.e.ss.every(st) && (!s.e.e || ok(s.e.e));
      if (s.k === 'idxset') { if (!one(s) || !ty(s.t) || !ok(s.e)) return false; writes.push(s); return true; }
      if (s.k !== 'set') return false; const inB = count(n.body, x => (x.k === 'get' || x.k === 'set') && x.l === s.l), all = count(this.f.body, x => (x.k === 'get' || x.k === 'set') && x.l === s.l);
      if (inB === all && !priv.has(s.l)) { if (!ok(s.e)) return false; priv.set(s.l, null); return true; }
      const e = s.e; if (e.k !== 'bin' || e.o !== '+' || inB !== 2 || !(isInt(e.t) || n.fast)) return false;
      const x = e.a.k === 'get' && e.a.l === s.l ? e.b : e.b.k === 'get' && e.b.l === s.l ? e.a : null; if (!x || !ok(x)) return false; reds.push({ l: s.l, x }); s.red = reds[reds.length - 1]; return true;
    };
    if (!n.body.every(st) || !el || (!writes.length && !reds.length) || (!reads.length && !writes.length)) return null;
    const alias = []; for (const w of writes) for (const r of [...reads, ...writes]) { if (r === w) continue; if (r.d === w.d) { if (ser(r.af.e) !== ser(w.af.e)) return null; } else if (!alias.some(a => a[0] === w.d && a[1] === r.d)) alias.push([w.d, r.d]); }
    return { el, reds, alias, splats, U: cost > 14 ? 2 : 4, priv };
  }
  vecLoop(n, v, H) {
    const Z = VEC[v.el.k], sh = esz(v.el) === 8 ? 3 : 2, step = Z.n * v.U, l = n.l; this.note(n.line, 'simd', `dizi döngüsü SIMD ile ${step}'li gruplar halinde işleniyor`);
    this.get(H); this.get(l); this.op(0x7d); this.i64(step * 2); this.op(0x59); for (const [a, b] of v.alias) { this.get(a); this.get(b); this.op(0x47, 0x71); }
    this.open(0x04);
    for (const s of v.splats.values()) { s.l = this.tmp(V128); this.e(s.e); this.simd(Z.splat); this.set(s.l); }
    for (const r of v.reds) { r.acc = Array.from({ length: v.U }, () => this.tmp(V128)); for (const a of r.acc) { this.e(I.c(v.el, v.el === T.int ? 0n : 0)); this.simd(Z.splat); this.set(a); } }
    const pv = new Map(); const top = this.open(0x03);
    const ve = (e, u) => {
      const sp = v.splats.get(ser(e)); if (sp) return this.get(sp.l);
      switch (e.k) {
        case 'get': return this.get(pv.get(e.l)); case 'idx': this.vaddr(e, sh); this.simd(0); this.c.push(3); leb(this.c, u * 16); return;
        case 'bin': ve(e.a, u); if (e.o === '<<') { this.i32(Number(e.b.v)); return this.simd(v.el === T.int ? 203 : 171); } ve(e.b, u); return this.simd(Z[e.o]);
        case 'neg': ve(e.a, u); return this.simd(Z.neg); case 'm1': ve(e.a, u); return this.simd(Z[e.o]); case 'm2': ve(e.a, u); ve(e.b, u); return this.simd(Z[e.o]); case 'seq': e.ss.forEach(s => vs(s, u)); return ve(e.e, u);
      }
    };
    const vs = (s, u) => {
      if (s.k === 'expr') { s.e.ss.forEach(x => vs(x, u)); return; } if (s.k === 'idxset') { this.vaddr(s, sh); ve(s.e, u); this.simd(11); this.c.push(3); leb(this.c, u * 16); return; }
      if (s.red) { this.get(s.red.acc[u]); ve(s.red.x, u); this.simd(Z['+']); this.set(s.red.acc[u]); return; }
      if (!pv.has(s.l)) pv.set(s.l, this.tmp(V128)); ve(s.e, u); this.set(pv.get(s.l));
    };
    for (let u = 0; u < v.U; u++) n.body.forEach(s => vs(s, u));
    this.get(l); this.i64(step); this.op(0x7c); this.tee(l); this.i64(step); this.op(0x7c); this.get(H); this.op(0x57); this.br(top, true); this.end();
    const L = Z['+'], add = v.el === T.int ? 0x7c : v.el === T.float ? 0xa0 : v.el === T.i32 ? 0x6a : 0x92;
    for (const r of v.reds) { const a = r.acc[0]; for (let u = 1; u < v.U; u++) { this.get(a); this.get(r.acc[u]); this.simd(L); this.set(a); } this.get(r.l); for (let i = 0; i < Z.n; i++) { this.get(a); this.simd(Z.ext); this.c.push(i); this.op(add); } this.set(r.l); this.rel(...r.acc); }
    for (const s of v.splats.values()) this.rel(s.l); this.rel(...pv.values()); this.end();
    walkAll(n.body, x => { if (x.red) delete x.red; });
  }
  vaddr(x, sh) { this.get(x.d); this.get(this.curL ?? x.vf.l); if (!(x.af.e.k === 'const' && x.af.e.v === 0n)) { this.e(x.af.e); this.op(0x7c); } this.op(0xa7); this.i32(sh); this.op(0x74, 0x6a); }

  // ---- Matematik motoru: v = M^adet * v (ikili üs alma, kuvvetler derleme anında hesaplanır)
  jumpLoop(n, H) {
    const { L, outs, mons, mat, Q } = n.jump, N = mons.length, Mo = 1n << 64n, l = n.l, W = N * N;
    const tab = []; let m = mat; for (let b = 0; b < 63; b++) { tab.push(m); const r = new Array(N); for (let i = 0; i < N; i++) { r[i] = new Array(N).fill(0n); for (let k = 0; k < N; k++) { const x = m[i][k]; if (x) for (let j = 0; j < N; j++) if (m[k][j]) r[i][j] = (r[i][j] + x * m[k][j]) % Mo; } } m = r; }
    const nz = []; for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (tab.some(t => t[i][j])) nz.push([i, j]);
    const base = this.alloc(63 * nz.length * 8, 8), dv = new DataView(this.data.buffer); tab.forEach((t, b) => nz.forEach(([i, j], k) => dv.setBigUint64(base + (b * nz.length + k) * 8, t[i][j], true)));
    const minN = BigInt(24 + 2 * W) * L; this.get(H); this.get(l); this.op(0x7d); this.i64(minN + 2n * L); this.op(0x59); this.get(H); this.get(l); this.op(0x55, 0x71);
    if (L > 1n) { this.get(l); this.i64(0); this.op(0x59, 0x71); this.get(H); this.i64(1n << 62n); this.op(0x53, 0x71); }
    this.open(0x04); const q = this.tmp(T.int), cnt = this.tmp(T.int), p = this.tmp(T.i32);
    if (L > 1n) { // i'yi L'nin katına (en az L) getir
      const h = this.tmp(T.int); this.get(l); this.i64(L - 1n); this.op(0x7c); this.i64(L); this.op(0x7f); this.i64(L); this.op(0x7e); this.set(h); this.get(h); this.op(0x50); this.open(0x04); this.i64(L); this.set(h); this.end();
      this.get(l); this.get(h); this.op(0x53); this.open(0x04); const sv = n.jump; n.jump = null; this.lab.set(n.id, { d: this.depth, r: this.regs.length }); this.scalar(n, h); n.jump = sv; this.end(); this.rel(h);
      this.get(l); this.i64(L); this.op(0x7f); this.set(q); this.get(H); this.get(l); this.op(0x7d); this.i64(L); this.op(0x7f); this.set(cnt);
    } else { this.get(l); this.set(q); this.get(H); this.get(l); this.op(0x7d); this.set(cnt); }
    this.get(l); this.get(cnt); this.i64(L); this.op(0x7e, 0x7c); this.set(l);
    const v = mons.map(() => this.tmp(T.int)), w = mons.map(() => this.tmp(T.int));
    mons.forEach((mo, i) => { if (!mo.length) this.i64(1); else mo.forEach((x, k) => { this.get(x === Q ? q : x); if (k) this.op(0x7e); }); this.set(v[i]); });
    this.i32(base); this.set(p); const t = this.open(0x03); this.get(cnt); this.op(0xa7); this.i32(1); this.op(0x71); this.open(0x04);
    for (let i = 0; i < N; i++) { let first = true; nz.forEach(([a, j], k) => { if (a !== i) return; this.get(v[j]); this.get(p); this.load(T.int, k * 8); this.op(0x7e); if (!first) this.op(0x7c); first = false; }); if (first) this.i64(0); this.set(w[i]); }
    for (let i = 0; i < N; i++) { this.get(w[i]); this.set(v[i]); } this.end();
    this.get(p); this.i32(nz.length * 8); this.op(0x6a); this.set(p); this.get(cnt); this.i64(1); this.op(0x88); this.tee(cnt); this.op(0x50, 0x45); this.br(t, true); this.end();
    outs.forEach((o, i) => { this.get(v[i]); this.set(o); }); this.rel(q, cnt, p, ...v, ...w); this.end();
  }
  // ---- ifadeler
  addr(x) { // yığına eleman adresini koyar, sabit kaydırma this.ao
    const sh = Math.log2(esz(x.t)); let ao = 0;
    const scale = () => { this.op(0xa7); if (sh) { this.i32(sh); this.op(0x74); } this.op(0x6a); };
    if (x.vf && this.unchk.has(x.vf)) { let e = x.i; if (e.k === 'bin' && e.o === '+' && e.b.k === 'const' && e.b.v > 0n && e.b.v < 100000n) { ao = Number(e.b.v) << sh; e = e.a; } this.get(x.d); this.e(e); scale(); this.ao = ao; return; }
    if (x.nochk) { this.e(x.a); this.load(T.i32, 8); this.e(x.i); scale(); this.ao = 0; return; }
    const i = this.tmp(T.int), n = this.tmp(T.int); let p = null;
    if (x.d !== undefined) { this.e(x.i); this.tee(i); this.get(x.n); } else { p = this.tmp(T.i32); this.e(x.a); this.set(p); this.e(x.i); this.tee(i); this.get(p); this.load(T.i32, 0); this.op(0xad); }
    this.op(0x5a); this.open(0x04); this.get(i); if (x.d !== undefined) this.get(x.n); else { this.get(p); this.load(T.i32, 0); this.op(0xad); } this.i32(x.line || 0); this.imp('oob'); this.op(0x00); this.end();
    if (x.d !== undefined) this.get(x.d); else { this.get(p); this.load(T.i32, 8); } this.get(i); scale(); this.rel(i, n); if (p !== null) this.rel(p); this.ao = 0;
  }
  bop(o, t) { const r = OPI[o]; this.op(r[t === T.int ? 0 : t === T.float ? 2 : t === T.f32 ? 3 : 1]); }
  e(e) {
    switch (e.k) {
      case 'const': if (e.t === T.int) return this.i64(e.v); if (e.t === T.float) { fb.setFloat64(0, e.v, true); this.c.push(0x44); for (let i = 0; i < 8; i++) this.c.push(fb.getUint8(i)); return; } if (e.t === T.f32) { fb.setFloat32(0, e.v, true); this.c.push(0x43); for (let i = 0; i < 4; i++) this.c.push(fb.getUint8(i)); return; } return this.i32(Number(e.v));
      case 'get': return this.get(e.l); case 'gget': this.i32(this.gbase + e.g); return this.load(e.t);
      case 'str': return this.i32(this.str(e.s)); case 'unit': return this.i32(this.unit(e.tag)); case 'slot': return this.i32(this.slot(e.f));
      case 'bin': {
        const t = e.a.t; if (e.b.k === 'const' && (e.o === '==' || e.o === '!=') && !isFlt(t) && BigInt(e.b.v) === 0n) { this.e(e.a); this.op(t === T.int ? 0x50 : 0x45); if (e.o === '!=') this.op(0x45); return; }
        if (t === T.int && e.b.k === 'const' && e.b.v > 1n && (e.b.v & (e.b.v - 1n)) === 0n && e.o === '*') { this.e(e.a); this.i64(e.b.v.toString(2).length - 1); return this.op(0x86); }
        if (t === T.int && e.o === '%' && e.b.k === 'const' && e.b.v === 2n && 0) return; this.e(e.a); this.e(e.b); return this.bop(e.o, t);
      }
      case 'and': this.e(e.a); this.open(0x04, T.i32); this.e(e.b); this.op(0x05); this.i32(0); return this.end();
      case 'or': this.e(e.a); this.open(0x04, T.i32); this.i32(1); this.op(0x05); this.e(e.b); return this.end();
      case 'not': this.e(e.a); return this.op(0x45); case 'neg': this.e(e.a); return this.op(e.t === T.float ? 0x9a : 0x8c);
      case 'cast': return this.e(e.a); case 'reint': this.e(e.a); return this.op(0xbd); case 'ult': this.e(e.a); this.e(e.b); return this.op(0x49); case 'grow': this.e(e.a); return this.op(0x40, 0); case 'wg': return this.gg(e.i);
      case 'conv': return this.conv(e);
      case 'm1': this.e(e.a); return this.op(M1[e.o][e.t === T.float ? 0 : 1]);
      case 'm2': this.e(e.a); this.e(e.b); if (isFlt(e.t)) return this.op({ min: [0xa4, 0x96], max: [0xa5, 0x97] }[e.o][e.t === T.float ? 0 : 1]); { const a = this.tmp(e.t), b = this.tmp(e.t); this.set(b); this.tee(a); this.get(b); this.get(a); this.get(b); this.bop(e.o === 'min' ? '<' : '>', e.t); this.op(0x1b); return this.rel(a, b); }
      case 'sel': this.e(e.a); this.e(e.b); this.e(e.c); return this.op(0x1b);
      case 'len': if (e.n !== undefined) return this.get(e.n); this.e(e.a); this.load(T.i32, 0); return this.op(0xad); case 'slen': this.e(e.a); this.load(T.i32, 0); return this.op(0xad);
      case 'load': this.e(e.p); return this.load(e.t, e.off);
      case 'idx': this.addr(e); return this.load(e.t, this.ao);
      case 'sidx': { const p = this.tmp(T.i32), i = this.tmp(T.int); this.e(e.a); this.set(p); this.e(e.i); this.tee(i); this.get(p); this.load(T.i32, 0); this.op(0xad, 0x5a); this.open(0x04); this.get(i); this.get(p); this.load(T.i32, 0); this.op(0xad); this.i32(e.line || 0); this.imp('oob'); this.op(0x00); this.end(); this.get(p); this.get(i); this.op(0xa7, 0x6a); this.load(T.byte, 4); return this.rel(p, i); }
      case 'call': e.args.forEach(a => this.e(a)); this.call(e.f); if (e.f.ret === T.never) this.op(0x00); return;
      case 'imp': e.args.forEach(a => this.e(a)); return this.imp(e.name);
      case 'icall': { const p = this.tmp(T.i32); this.e(e.fn); this.set(p); const q = this.loc.push({ t: T.i32 }) - 1; this.get(p); this.set(q); this.rel(p); this.get(q); e.args.forEach(a => this.e(a)); this.get(q); this.load(T.i32, 0); this.c.push(0x11); leb(this.c, this.type([0x7f, ...e.args.map((a, i) => vt(e.fn.t.ps[i]))], e.t === T.void || e.t === T.never ? [] : [vt(e.t)])); this.c.push(0); return; }
      case 'closure': {
        const s = this.slot(e.f); if (!e.caps.length) { const k = '\0fn' + s; let p = this.strs.get(k); if (p === undefined) { p = this.alloc(4); this.w32(p, s); this.strs.set(k, p); } return this.i32(p); }
        const p = this.loc.push({ t: T.i32 }) - 1; this.i32(e.f.envSize); this.call(this.allocFn); this.set(p); this.get(p); this.i32(s); this.store(T.i32); e.caps.forEach((c, i) => { this.get(p); this.e(c); this.store(e.f.caps[i].t, e.f.caps[i].off); }); return this.get(p);
      }
      case 'seq': this.ss(e.ss); if (e.e) this.e(e.e); else if (e.t !== T.void) this.op(0x00); return;
      case 'if': {
        { const one = a => { while (a?.k === 'seq' && !a.ss.length && a.e) a = a.e; return a && (a.k === 'get' || (a.k === 'const' && a.t !== T.never)) ? a : null; }, x = one(e.a), y = one(e.b); if (x && y && e.t !== T.void && e.t !== T.never) { this.e(x); this.e(y); this.e(e.c); this.op(0x1b); return; } }
        this.e(e.c); const v = e.t !== T.void && e.t !== T.never; this.open(0x04, e.t); this.arm(e.a, v); if (e.b) { this.op(0x05); this.arm(e.b, v); } this.end(); if (e.t === T.never) this.op(0x00); return;
      }
      case 'inl': { const d = this.open(0x02, e.t); this.lab.set(e.id, { d, r: this.regs.length }); this.ss(e.ss); if (e.t !== T.void) this.op(0x00); this.end(); return; }
      case 'trap': this.e(e.e); e.le ? this.e(e.le) : this.i32(e.line || 0); this.imp('panic'); return this.op(0x00);
    }
    throw new Error('ifade: ' + e.k);
  }
  arm(a, v) { this.e(a); if (!v && a.t !== T.void && a.t !== T.never) this.op(0x1a); }
  conv(e) {
    const a = e.a.t, t = e.t; this.e(e.a); const ai = a === T.int ? 'l' : isFlt(a) ? (a === T.float ? 'd' : 'f') : 'i', ti = t === T.int ? 'l' : isFlt(t) ? (t === T.float ? 'd' : 'f') : 'i', un = a === T.byte || a === T.bool;
    if (ai !== ti) { const m = { il: [un ? 0xad : 0xac], id: [un ? 0xb8 : 0xb7], if: [0xb2], li: [0xa7], ld: [0xb9], lf: [0xb4], dl: [0xfc, 6], di: [0xfc, 2], df: [0xb6], fl: [0xfc, 4], fi: [0xfc, 0], fd: [0xbb] }[ai + ti]; this.op(...m); }
    if (t === T.byte && a !== T.byte && a !== T.bool) { this.i32(255); this.op(0x71); }
  }
}
void walk;
