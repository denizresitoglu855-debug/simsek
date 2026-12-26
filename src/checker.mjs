// Şimşek: tip denetimi, tip çıkarımı, tek-biçimleştirme (monomorphization) ve ara dil (IR) üretimi
import { SimError, lex, Parser } from './parser.mjs';
import { walk } from './opt.mjs';

const prim = k => ({ k, key: k });
export const T = Object.fromEntries(['int', 'i32', 'float', 'f32', 'byte', 'bool', 'str', 'void', 'never'].map(k => [k, prim(k)]));
const TALIAS = { tam: 'int', 'ondalık': 'float', metin: 'str', 'mantık': 'bool', bayt: 'byte', Map: 'Sözlük', Option: 'Belki', Result: 'Sonuç' };
const FALIAS = { // İngilizce ad -> hazır kütüphanedeki Türkçe ad
  print: 'yaz', push: 'ekle', pop: 'çıkar', map: 'eşlem', filter: 'süz', fold: 'katla', sum: 'topla', sort: 'sırala', sortBy: 'sıralaGöre', reverse: 'ters',
  contains: 'içerir', find: 'bul', join: 'birleştir', split: 'böl', trim: 'kırp', replace: 'değiştir', parseInt: 'tamOku', sqrt: 'karekök', floor: 'taban', ceil: 'tavan',
  abs: 'mutlak', min: 'enk', max: 'enb', pow: 'üs', ln: 'log', panic: 'panik', clock: 'saat', assert: 'iddia', gcd: 'obeb', random: 'rastgele', hash: 'özet', chr: 'karakter',
  startsWith: 'başlar', any: 'herhangi', all: 'hepsi', upper: 'büyükHarf', lower: 'küçükHarf',
};
const MALIAS = { get: 'al', set: 'koy', has: 'var_mı', remove: 'sil', getOr: 'alVeya', new: 'yeni' };
export const isInt = t => t === T.int || t === T.i32 || t === T.byte;
export const isFlt = t => t === T.float || t === T.f32;
export const isNum = t => isInt(t) || isFlt(t);
export const isRef = t => ['str', 'arr', 'struct', 'enum', 'fn'].includes(t.k);
export const esz = t => t === T.int || t === T.float ? 8 : t === T.bool || t === T.byte ? 1 : 4;
const tcache = new Map();
const intern = (key, mk) => { let t = tcache.get(key); if (!t) tcache.set(key, t = { key, ...mk() }); return t; };
export const arrT = el => intern(`[${el.key}]`, () => ({ k: 'arr', el }));
const fnT = (ps, r) => intern(`fn(${ps.map(p => p.key)})->${r.key}`, () => ({ k: 'fn', ps, r }));
const varT = n => intern('$' + n, () => ({ k: 'var', name: n }));
export const tname = t => t.k === 'arr' ? `[${tname(t.el)}]` : t.k === 'fn' ? `fn(${t.ps.map(tname).join(', ')})${t.r === T.void ? '' : ' -> ' + tname(t.r)}`
  : t.args?.length ? `${t.def.name}<${t.args.map(tname).join(', ')}>` : t.def ? t.def.name : t.k === 'var' ? t.name : t.k;

// ---- IR kurucuları
export const I = {
  c: (t, v) => ({ k: 'const', t, v }), i: v => ({ k: 'const', t: T.int, v: BigInt(v) }), i32: v => ({ k: 'const', t: T.i32, v }), b: v => ({ k: 'const', t: T.bool, v: v ? 1 : 0 }),
  get: (l, t) => ({ k: 'get', t, l }), set: (l, e) => ({ k: 'set', l, e }), seq: (ss, e, t) => ({ k: 'seq', t: t || (e ? e.t : T.void), ss, e: e || null }),
  ex: e => ({ k: 'expr', e }),
};
const CMP = new Set(['==', '!=', '<', '<=', '>', '>=']);
const I64 = v => BigInt.asIntN(64, v);
export function bin(o, a, b) {
  const t = CMP.has(o) ? T.bool : a.t;
  if (a.k === 'const' && b.k === 'const' && a.t === b.t && a.t !== T.f32 && a.t !== T.byte) {
    let x = a.v, y = b.v, r;
    const big = a.t === T.int;
    switch (o) {
      case '==': r = x === y; break; case '!=': r = x !== y; break; case '<': r = x < y; break; case '<=': r = x <= y; break; case '>': r = x > y; break; case '>=': r = x >= y; break;
      case '+': r = x + y; break; case '-': r = x - y; break; case '*': r = big || a.t === T.float ? x * y : Math.imul(x, y); break;
      case '/': if (a.t === T.float) r = x / y; else if (big && y > 0n) r = x / y; break;
      case '%': if (big && y > 0n) r = x % y; break;
      case '&': r = x & y; break; case '|': r = x | y; break; case '^': r = x ^ y; break;
      case '<<': if (big) r = x << (y & 63n); break; case '>>': if (big) r = x >> (y & 63n); break;
    }
    if (r !== undefined) return typeof r === 'boolean' ? I.b(r) : I.c(a.t, big ? I64(r) : a.t === T.i32 ? r | 0 : r);
  }
  return { k: 'bin', t, o, a, b };
}
export const diverges = s => !s ? false : s.k === 'ret' || s.k === 'brk' || s.k === 'cont' || s.k === 'brv' || s.k === 'trap'
  || (s.k === 'expr' && s.e.t === T.never) || (s.k === 'region' && diverges(s.ss[s.ss.length - 1])) || (s.k === 'while' && s.c.k === 'const' && s.c.v === 1 && !s.hasBrk);

let ids = 1;
export const newId = () => ids++;
export class Fn {
  constructor(name) { this.name = name; this.locals = []; this.np = 0; this.ps = []; this.ret = T.void; this.body = null; this.caps = null; }
  local(t, name) { this.locals.push({ t, name }); return this.locals.length - 1; }
}

export class Checker {
  constructor() {
    this.fns = new Map(); this.types = new Map(); this.vars = new Map(); this.inst = new Map(); this.queue = []; this.globals = new Map(); this.gsize = 0; this.all = [];
    this.pfns = new Map(); this.inPre = false; this.usesPar = false; this.usesRegion = false;
  }
  err(m, n) { throw new SimError(m, n?.line || 0, n?.col || 1); }
  declare(p, user) {
    for (const d of [...p.structs, ...p.enums]) {
      if (this.types.has(d.name) || T[d.name]) this.err(`'${d.name}' tipi zaten tanımlı`, d);
      d.k2 = d.k; this.types.set(d.name, d);
      if (d.k === 'enum') d.vars.forEach((v, i) => { v.tag = i; if (!this.vars.has(v.name)) this.vars.set(v.name, d); else if (user) this.vars.set(v.name, this.vars.get(v.name)?.prelude ? d : null); });
      d.prelude = !user;
    }
    for (const d of p.fns) { if (this.fns.has(d.name) && user && !this.fns.get(d.name).prelude) this.err(`'${d.name}' işlevi iki kez tanımlanmış`, d); d.prelude = !user; this.fns.set(d.name, d); if (!user) this.pfns.set(d.name, d); }
  }
  // ---- tipler
  resolve(ty, tv = {}) {
    if (ty.k === 'a') return arrT(this.resolve(ty.el, tv));
    if (ty.k === 'f') return fnT(ty.ps.map(p => this.resolve(p, tv)), ty.r ? this.resolve(ty.r, tv) : T.void);
    const n = Object.hasOwn(TALIAS, ty.name) && !this.types.get(ty.name) ? TALIAS[ty.name] : ty.name;
    if (Object.hasOwn(tv, n)) return tv[n];
    if (Object.hasOwn(T, n) && n !== 'never') return T[n];
    const d = this.types.get(n); if (!d) this.err(`'${ty.name}' diye bir tip yok`, ty);
    if (ty.args.length !== d.tps.length) this.err(`'${n}' tipi ${d.tps.length} tip parametresi ister`, ty);
    return this.named(d, ty.args.map(a => this.resolve(a, tv)));
  }
  named(d, args) { d.id ||= newId(); return intern(`${d.name}#${d.id}<${args.map(a => a.key)}>`, () => ({ k: d.k2, def: d, args })); }
  tvOf(t) { return Object.fromEntries(t.def.tps.map((n, i) => [n, t.args[i]])); }
  lay(ts, off) { const offs = []; for (const t of ts) { const s = esz(t); off = (off + s - 1) & -s; offs.push(off); off += s; } return { offs, size: (off + 7) & -8 }; }
  fields(t) {
    if (!t.fields) {
      const tv = this.tvOf(t), ts = t.def.fields.map(f => this.resolve(f.ty, tv)), { offs, size } = this.lay(ts, 0);
      t.fields = t.def.fields.map((f, i) => ({ name: f.name, t: ts[i], off: offs[i] })); t.size = size || 8;
    }
    return t.fields;
  }
  variants(t) {
    if (!t.variants) { const tv = this.tvOf(t); t.variants = t.def.vars.map(v => { const ts = v.tys.map(x => this.resolve(x, tv)); return { name: v.name, tag: v.tag, ts, ...this.lay(ts, 4) }; }); }
    return t.variants;
  }
  unify(p, a, b) {
    if (p.k === 'var') { if (a === T.never) return true; if (b[p.name]) return b[p.name] === a; b[p.name] = a; return true; }
    if (p === a || a === T.never) return true;
    if (p.k !== a.k) return false;
    if (p.k === 'arr') return this.unify(p.el, a.el, b);
    if (p.k === 'fn') return p.ps.length === a.ps.length && p.ps.every((x, i) => this.unify(x, a.ps[i], b)) && this.unify(p.r, a.r, b);
    return p.def !== undefined && p.def === a.def && p.args.every((x, i) => this.unify(x, a.args[i], b));
  }
  subst(p, b) {
    switch (p.k) {
      case 'var': return b[p.name] || null;
      case 'arr': { const e = this.subst(p.el, b); return e && arrT(e); }
      case 'fn': { const ps = p.ps.map(x => this.subst(x, b)), r = this.subst(p.r, b); return ps.every(Boolean) && r ? fnT(ps, r) : ps.every(Boolean) ? { k: 'fn', ps, r: null, partial: true } : null; }
      case 'struct': case 'enum': { const as = p.args.map(x => this.subst(x, b)); return as.every(x => x && !x.partial) ? this.named(p.def, as) : null; }
    }
    return p;
  }
  // ---- işlev örnekleri
  sig(d) {
    if (d.sig) return d.sig;
    const tv = Object.fromEntries(d.tps.map(n => [n, varT(n)]));
    let own = null;
    if (d.owner && this.types.has(d.owner)) own = this.types.get(d.owner);
    const ps = d.ps.map(p => {
      if (!p.self) return this.resolve(p.ty, tv);
      if (!own) { if (T[d.owner]) return T[d.owner]; this.err(`'${d.owner}' diye bir tip yok`, d); }
      if (own.tps.length && !d.tps.length) this.err(`'${d.owner}' genel bir tip: '${d.name}<${own.tps}>' yaz`, d);
      return this.named(own, own.tps.map((_, i) => varT(d.tps[i])));
    });
    return d.sig = { ps, ret: d.ret ? this.resolve(d.ret, tv) : d.short ? null : T.void };
  }
  instance(d, b) {
    const s = this.sig(d), key = d.name + (d.syn || '') + '<' + d.tps.map(n => b[n].key) + '>';
    let f = this.inst.get(key); if (f) return f;
    f = new Fn(d.name); f.decl = d; f.tv = Object.fromEntries(d.tps.map(n => [n, b[n]])); this.inst.set(key, f); this.all.push(f);
    f.ps = s.ps.map(p => this.subst(p, b)); f.np = f.ps.length; f.ret = s.ret && this.subst(s.ret, b);
    if (f.ret) this.queue.push(f); else this.body(f);
    return f;
  }
  drain() { while (this.queue.length) this.body(this.queue.shift()); }
  body(f) {
    if (f.body) return; const d = f.decl; f.body = [];
    const cx = { fn: f, scopes: [new Map()], loops: [], rd: 0, tv: f.tv || {}, ret: f.ret };
    d.ps.forEach((p, i) => cx.scopes[0].set(p.name, { l: f.local(f.ps[i], p.name), t: f.ps[i], mut: false, rd: 0 }));
    const old = this.inPre; this.inPre = !!d.prelude; this.finish(cx, d.body, d); this.inPre = old;
  }
  finish(cx, blk, n) {
    const f = cx.fn, want = cx.ret !== T.void, r = this.block(cx, blk, cx.ret || undefined, want);
    if (!f.ret) f.ret = r.t === T.never ? (cx.seenRet || T.void) : r.t;
    f.body = r.ss;
    if (f.ret === T.void) { if (r.e) f.body.push(I.ex(r.e)); }
    else if (r.e) { this.same(r.e, f.ret, n, 'dönüş değeri'); f.body.push({ k: 'ret', e: r.e }); }
    else if (r.t !== T.never) this.err(`'${f.name}' her yolda ${tname(f.ret)} döndürmeli`, n);
  }
  call(name, args, targs) { // hazır kütüphane çağrısı
    const d = this.pfns.get(name), s = this.sig(d), b = targs || {}; s.ps.forEach((p, i) => { if (!this.unify(p, args[i].t, b)) this.err(`iç hata: ${name}`, null); });
    const f = this.instance(d, b); return { k: 'call', t: f.ret, f, args };
  }
  // ---- kapsamlar
  find(cx, name) {
    for (let i = cx.scopes.length - 1; i >= 0; i--) { const v = cx.scopes[i].get(name); if (v) return v; }
    if (cx.parent) {
      const o = this.find(cx.parent, name);
      if (o) {
        if (o.g !== undefined) return o;
        const l = cx.fn.local(o.t, name), v = { l, t: o.t, mut: false, cap: true, outer: o, rd: 0 };
        cx.caps.push({ l, src: o.l, t: o.t }); cx.scopes[0].set(name, v); return v;
      }
      return null;
    }
    return this.globals.get(name) || null;
  }
  same(ir, t, n, what = 'ifade') { if (ir.t !== t && ir.t !== T.never) this.err(`Tip uyuşmazlığı: ${what} ${tname(t)} olmalı, ${tname(ir.t)} bulundu`, n); return ir; }
  is(cx, n, t, what) { return this.same(this.expr(cx, n, t), t, n, what); }
  block(cx, n, exp, want) {
    cx.scopes.push(new Map()); const ss = []; let e = null, t = T.void;
    n.ss.forEach((s, i) => {
      if (want && i === n.ss.length - 1 && s.k === 'Expr') { const r = this.expr(cx, s.e, exp, true); t = r.t; if (r.t === T.void || r.t === T.never) ss.push(I.ex(r)); else e = r; }
      else ss.push(...this.stmt(cx, s));
    });
    cx.scopes.pop();
    if (!e && diverges(ss[ss.length - 1])) t = T.never;
    return I.seq(ss, e, t);
  }
  stmt(cx, n) { const r = this.stmt1(cx, n); for (const s of r) s.ln ||= n.line; return r; }
  stmt1(cx, n) {
    switch (n.k) {
      case 'Let': {
        const t = n.ty && this.resolve(n.ty, cx.tv), e = this.expr(cx, n.e, t); if (t) this.same(e, t, n, `'${n.name}'`);
        if (e.t === T.void || e.t === T.never) this.err(`'${n.name}' için değer yok`, n);
        const ty = t || e.t;
        if (cx.top && this.gnames.has(n.name) && cx.scopes.length === 2) {
          if (this.globals.has(n.name)) this.err(`'${n.name}' zaten tanımlı`, n);
          if (!n.mut && e.k === 'const') { this.globals.set(n.name, { cst: e, t: ty, g: -1, mut: false }); return []; }
          const g = this.gsize; this.gsize += 8; this.globals.set(n.name, { g, t: ty, mut: n.mut, rd: 0 }); return [{ k: 'gset', g, t: ty, e }];
        }
        const l = cx.fn.local(ty, n.name); cx.scopes[cx.scopes.length - 1].set(n.name, { l, t: ty, mut: n.mut, rd: cx.rd });
        return [I.set(l, e)];
      }
      case 'Expr': {
        const e = this.expr(cx, n.e, undefined, false);
        if (e.t.k === 'enum' && e.t.def.name === 'Sonuç' && e.t.def.prelude) this.err("Sonuç değeri yok sayılamaz: 'eşle' ile incele, '?' ile ilet ya da bir değişkene al", n);
        return [I.ex(e)];
      }
      case 'Assign': return this.assign(cx, n);
      case 'While': {
        const id = newId(), c = this.is(cx, n.c, T.bool, 'koşul'), lp = { id, rd: cx.rd }; cx.loops.push(lp);
        const b = this.block(cx, n.body, undefined, false); cx.loops.pop();
        return [{ k: 'while', id, c, body: b.ss, hasBrk: lp.brk, line: n.line }];
      }
      case 'Region': { this.usesRegion = true; cx.rd++; const b = this.block(cx, n.body, undefined, false); cx.rd--; return [{ k: 'region', ss: b.ss, s: [cx.fn.local(T.i32), cx.fn.local(T.i32), cx.fn.local(T.i32)] }]; }
      case 'For': return n.par ? this.par(cx, n) : this.loop(cx, n);
    }
    return this.stmt1(cx, { k: 'Expr', e: n, line: n.line });
  }
  loop(cx, n) {
    const id = newId(), lp = { id, rd: cx.rd }, body = set => {
      cx.loops.push(lp); cx.scopes.push(set); const b = this.block(cx, n.body, undefined, false); cx.scopes.pop(); cx.loops.pop(); return b.ss;
    };
    const bind = (name, t) => ({ l: cx.fn.local(t, name), t, mut: false, rd: cx.rd });
    const base = { k: 'for', id, line: n.line, fast: !!n.fast, strict: !!n.fast && !this.inPre };
    if (n.hi) {
      if (n.names.length > 1) this.err('Sayı aralığında tek değişken olur', n);
      const lo = this.is(cx, n.lo, T.int, 'aralık başı'); let hi = this.is(cx, n.hi, T.int, 'aralık sonu'); if (n.incl) hi = bin('+', hi, I.i(1));
      const v = bind(n.names[0], T.int);
      if (n.step) {
        const st = this.is(cx, n.step, T.int, 'adım'); if (st.k !== 'const' || st.v === 0n) this.err('Adım sıfırdan farklı sabit bir sayı olmalı', n.step);
        if (st.v !== 1n) { // i = lo + j*adım, j = 0..sayı
          const a = cx.fn.local(T.int), j = cx.fn.local(T.int), s = st.v > 0n ? st.v : -st.v, h = cx.fn.local(T.int);
          if (n.incl && st.v < 0n) hi = bin('-', hi, I.i(2));
          const d = st.v > 0n ? bin('-', I.get(h, T.int), I.get(a, T.int)) : bin('-', I.get(a, T.int), I.get(h, T.int));
          const cnt = bin('/', bin('+', d, I.i(s - 1n)), I.i(s));
          return [I.set(a, lo), I.set(h, hi), { ...base, l: j, lo: I.i(0), hi: cnt, body: [I.set(v.l, bin('+', I.get(a, T.int), bin('*', I.get(j, T.int), st))), ...body(new Map([[n.names[0], v]]))] }];
        }
      }
      return [{ ...base, l: v.l, lo, hi, body: body(new Map([[n.names[0], v]])) }];
    }
    const a = this.expr(cx, n.lo), two = n.names.length > 1;
    const al = cx.fn.local(a.t), i = cx.fn.local(T.int, two ? n.names[0] : undefined), ga = I.get(al, a.t), gi = I.get(i, T.int);
    if (a.t.k === 'struct' && a.t.def.name === 'Sözlük') {
      const f = this.fields(a.t), ks = f.find(x => x.name === 'ks'), vs = f.find(x => x.name === 'vs'), kv = bind(n.names[0], a.t.args[0]), sc = new Map([[n.names[0], kv]]), pre = [];
      const at = q => ({ k: 'idx', t: q.t.el, a: { k: 'load', t: q.t, p: ga, off: q.off }, i: gi, line: n.line });
      pre.push(I.set(kv.l, at(ks))); if (two) { const vv = bind(n.names[1], a.t.args[1]); sc.set(n.names[1], vv); pre.push(I.set(vv.l, at(vs))); }
      return [I.set(al, a), { ...base, l: i, lo: I.i(0), hi: { k: 'len', t: T.int, a: { k: 'load', t: ks.t, p: ga, off: ks.off } }, body: [...pre, ...body(sc)] }];
    }
    if (a.t.k !== 'arr' && a.t !== T.str) this.err(`${tname(a.t)} üzerinde dolaşılamaz`, n);
    const el = a.t === T.str ? T.byte : a.t.el, xv = bind(n.names[two ? 1 : 0], el), sc = new Map([[n.names[two ? 1 : 0], xv]]);
    if (two) sc.set(n.names[0], { l: i, t: T.int, mut: false, rd: cx.rd });
    return [I.set(al, a), { ...base, l: i, lo: I.i(0), hi: { k: a.t === T.str ? 'slen' : 'len', t: T.int, a: ga }, body: [I.set(xv.l, { k: a.t === T.str ? 'sidx' : 'idx', t: el, a: ga, i: gi, line: n.line }), ...body(sc)] }];
  }
  par(cx, n) {
    if (!n.hi || n.step || n.names.length > 1) this.err("'paralel her' yalnızca a..b aralığında çalışır", n);
    this.usesPar = true;
    const lo = this.is(cx, n.lo, T.int, 'aralık başı'); let hi = this.is(cx, n.hi, T.int, 'aralık sonu'); if (n.incl) hi = bin('+', hi, I.i(1));
    const f = new Fn('paralel@' + n.line); f.ps = [T.i32, T.int, T.int, T.i32]; f.np = 4; f.ps.forEach(t => f.local(t)); this.all.push(f);
    const c2 = { fn: f, scopes: [new Map()], loops: [], rd: 0, tv: cx.tv, ret: T.void, parent: cx, caps: [], reds: [], isPar: true };
    const i = f.local(T.int, n.names[0]); c2.scopes.push(new Map([[n.names[0], { l: i, t: T.int, mut: false, rd: 0 }]]));
    const id = newId(); c2.loops.push({ id, rd: 0, par: true }); const b = this.block(c2, n.body, undefined, false);
    for (const r of c2.reds) { let g = 0, s = 0; b.ss.forEach(x => walk(x, y => { if (y.k === 'get' && y.l === r.l) g++; if (y.k === 'set' && y.l === r.l) s++; })); if (g > s) this.err(`Paralel döngüde toplanan '${f.locals[r.l].name}' döngü içinde okunamaz`, n); }
    const caps = c2.caps.filter(c => !c2.reds.some(r => r.l === c.l)), lay = this.lay(caps.map(c => c.t), 4), stride = Math.max(64, c2.reds.length * 8);
    f.caps = caps.map((c, k) => ({ ...c, off: lay.offs[k] }));
    const zero = t => I.c(t, t === T.int ? 0n : 0), raw = (p, k) => ({ p, off: k * 8 });
    f.body = [...c2.reds.map(r => I.set(r.l, zero(r.t))), { k: 'for', id, line: n.line, fast: true, l: i, lo: I.get(1, T.int), hi: I.get(2, T.int), body: b.ss },
      ...c2.reds.map((r, k) => ({ k: 'store', ...raw(I.get(3, T.i32), k), t: r.t, e: bin('+', { k: 'load', t: r.t, ...raw(I.get(3, T.i32), k) }, I.get(r.l, r.t)) }))];
    const env = cx.fn.local(T.i32), res = cx.fn.local(T.i32), ge = I.get(env, T.i32), gr = I.get(res, T.i32);
    const out = [I.set(env, this.alloc(lay.size)), ...f.caps.map(c => ({ k: 'store', p: ge, off: c.off, t: c.t, e: I.get(c.src, c.t), init: true })), I.set(res, this.alloc(64 * stride)),
      { k: 'fill', d: gr, v: I.i32(0), n: I.i32(64 * stride) }, I.ex({ k: 'imp', t: T.void, name: 'par', args: [{ k: 'slot', t: T.i32, f }, ge, lo, hi, gr, I.i32(stride)] })];
    c2.reds.forEach((r, k) => {
      const j = cx.fn.local(T.int);
      out.push({ k: 'for', id: newId(), l: j, lo: I.i(0), hi: I.i(64), noopt: true, body: [I.set(r.src, bin('+', I.get(r.src, r.t), { k: 'load', t: r.t, p: bin('+', gr, { k: 'conv', t: T.i32, a: bin('*', I.get(j, T.int), I.i(stride)) }), off: k * 8 }))] });
    });
    return out;
  }
  alloc(size) { return this.call('__alloc', [I.i32(size)]); }
  assign(cx, n) {
    const tg = n.tg, op = (cur, t) => { // cur: () => IR
      if (!n.o) return this.is(cx, n.e, t, 'atanan değer');
      return this.arith(cx, n.o, cur(), this.expr(cx, n.e, n.o === '<<' || n.o === '>>' ? T.int : t), n);
    };
    if (tg.k === 'Id') {
      const v = this.find(cx, tg.name); if (!v) this.err(`'${tg.name}' tanımlı değil`, tg);
      if (v.g !== undefined) { if (!v.mut) this.err(`'${tg.name}' sabit; 'değişken' olarak tanımla`, n); return [{ k: 'gset', esc: isRef(v.t) && cx.rd ? { global: true, name: tg.name } : null, g: v.g, t: v.t, e: this.same(op(() => ({ k: 'gget', t: v.t, g: v.g }), v.t), v.t, n) }]; }
      if (v.cap) {
        if (cx.isPar && n.o === '+' && v.outer.mut && (v.t === T.int || v.t === T.float)) { if (!cx.reds.some(r => r.l === v.l)) cx.reds.push({ l: v.l, t: v.t, src: v.outer.l }); }
        else this.err(cx.isPar ? `Paralel döngüde dıştaki '${tg.name}' yalnızca '+=' ile toplanabilir` : `'${tg.name}' dışarıdan yakalandı; içeride değiştirilemez`, n);
      } else if (!v.mut) this.err(`'${tg.name}' sabit; değiştirmek için 'değişken' ile tanımla`, n);
      const st = I.set(v.l, this.same(op(() => I.get(v.l, v.t), v.t), v.t, n)); if (isRef(v.t) && cx.rd > v.rd) st.esc = { rd: v.rd, name: tg.name }; // kacis.mjs denetler
      return [st];
    }
    const keep = (e, ss) => { if (e.k === 'get' || e.k === 'const' || (e.k === 'bin' && isInt(e.t) && ['+', '-', '*'].includes(e.o) && pureIdx(e))) return () => structuredCloneIR(e); const l = cx.fn.local(e.t); ss.push(I.set(l, e)); return () => I.get(l, e.t); };
    const ss = [], a = this.expr(cx, tg.a);
    if (tg.k === 'Fld') {
      if (a.t.k !== 'struct') this.err(`${tname(a.t)} tipinin değiştirilebilir alanı yok`, tg);
      const f = this.fields(a.t).find(f => f.name === tg.name); if (!f) this.err(`'${a.t.def.name}' yapısında '${tg.name}' alanı yok`, tg);
      const p = n.o ? keep(a, ss) : () => a;
      return [...ss, { k: 'store', p: p(), off: f.off, t: f.t, e: this.same(op(() => ({ k: 'load', t: f.t, p: p(), off: f.off }), f.t), f.t, n) }];
    }
    if (a.t.k === 'struct' && a.t.def.name === 'Sözlük') {
      const [K, V] = a.t.args, A = keep(a, ss), k = keep(this.is(cx, tg.i, K, 'anahtar'), ss);
      return [...ss, I.ex(this.call('Sözlük.koy', [A(), k(), this.same(op(() => this.call('Sözlük.al', [A(), k()]), V), V, n)]))];
    }
    if (a.t.k !== 'arr') this.err(`${tname(a.t)} tipinin elemanı değiştirilemez`, tg);
    const i = this.toInt(this.expr(cx, tg.i, T.int), tg.i), A = n.o ? keep(a, ss) : () => a, J = n.o ? keep(i, ss) : () => i;
    return [...ss, { k: 'idxset', a: A(), i: J(), t: a.t.el, line: n.line, e: this.same(op(() => ({ k: 'idx', t: a.t.el, a: A(), i: J(), line: n.line }), a.t.el), a.t.el, n) }];
  }
  toInt(e, n) { if (e.t === T.i32 || e.t === T.byte) return this.conv(e, T.int); return this.same(e, T.int, n, 'indis'); }
  conv(e, t) {
    if (e.t === t) return e;
    if (e.k === 'const') {
      if (t === T.float) return I.c(t, Number(e.v)); if (t === T.f32) return I.c(t, Math.fround(Number(e.v)));
      if (isInt(e.t) || e.t === T.bool) { const v = BigInt(e.v); return I.c(t, t === T.int ? v : t === T.byte ? Number(v & 255n) : Number(BigInt.asIntN(32, v))); }
    }
    return { k: 'conv', t, a: e };
  }
  lit(n) { return n.k === 'Int' || n.k === 'Flt' || (n.k === 'Un' && n.o === '-' && this.lit(n.a)) || (n.k === 'Bin' && !CMP.has(n.o) && this.lit(n.a) && this.lit(n.b)); }
  arith(cx, o, a, b, n) {
    if (a.t === T.never || b.t === T.never) return I.seq([I.ex(a), I.ex(b)], null, T.never);
    if (o === '+' && a.t === T.str) { if (b.t !== T.str) b = this.toStr(b, n); return this.call('__cat', [a, b]); }
    if (o === '<<' || o === '>>') { if (!isInt(a.t) || !isInt(b.t)) this.err(`'${o}' tam sayı ister`, n); return bin(o, a, this.conv(b, a.t)); }
    if (o === '**') {
      if (isInt(a.t)) { this.same(b, T.int, n, 'üs'); return this.call('__üs', [this.conv(a, T.int), b]); }
      if (isInt(b.t)) b = this.conv(b, T.float); if (b.k === 'const' && b.v === 2) { const l = cx.fn.local(a.t); return I.seq([I.set(l, a)], bin('*', I.get(l, a.t), I.get(l, a.t))); }
      return { k: 'imp', t: T.float, name: 'pow', args: [this.conv(a, T.float), b] };
    }
    if (a.t !== b.t) this.err(`Tipler karışık: ${tname(a.t)} ${o} ${tname(b.t)}. ${isNum(a.t) && isNum(b.t) ? `Çevirmek için ${tname(isFlt(b.t) ? b.t : a.t)}(...) kullan` : ''}`, n);
    if (CMP.has(o)) {
      if (o === '==' || o === '!=') { const e = this.eq(a, b, n); return o === '==' ? e : e.k === 'bin' ? { ...e, o: '!=' } : { k: 'not', t: T.bool, a: e }; }
      if (a.t === T.str) return bin(o, this.call('__scmp', [a, b]), I.i(0));
      if (!isNum(a.t)) this.err(`${tname(a.t)} değerleri '${o}' ile karşılaştırılamaz`, n);
      return bin(o, a, b);
    }
    if (!isNum(a.t) || (isFlt(a.t) && !['+', '-', '*', '/'].includes(o))) this.err(`'${o}' işlemi ${tname(a.t)} için tanımlı değil`, n);
    if (a.t === T.byte) return this.conv(bin(o, this.conv(a, T.i32), this.conv(b, T.i32)), T.byte);
    return bin(o, a, b);
  }
  syn(kind, t, mk) { // yapılar ve seçenekler için otomatik türetilen işlevler
    const key = kind + t.key; let f = this.inst.get(key);
    if (!f) {
      const d = new Parser(lex(mk())).fn(); d.syn = key; d.prelude = true;
      const r = d.ret; d.sig = { ps: d.ps.map(() => varT('S')), ret: this.resolve(r) }; d.tps = ['S'];
      f = this.instance(d, { S: t }); this.inst.set(key, f);
    }
    return f;
  }
  eq(a, b, n) {
    const t = a.t;
    if (t === T.str) return this.call('__seq', [a, b]);
    if (t.k === 'arr') return this.call('__aeq', [a, b]);
    if (t.k === 'struct' || t.k === 'enum') {
      const f = this.syn('eq', t, () => t.k === 'struct' ? `fn eş_(a: int, b: int) -> bool { ${this.fields(t).map(f => `a.${f.name} == b.${f.name}`).join(' && ') || 'true'} }`
        : `fn eş_(a: int, b: int) -> bool { match a { ${this.variants(t).map(v => { const p = c => v.ts.length ? `(${v.ts.map((_, i) => c + i).join(',')})` : ''; return `${v.name}${p('x')} => match b { ${v.name}${p('y')} => ${v.ts.map((_, i) => `x${i} == y${i}`).join(' && ') || 'true'}, _ => false }`; }).join(', ')} } }`);
      return { k: 'call', t: T.bool, f, args: [a, b] };
    }
    if (t === T.void) this.err('Değeri olmayan ifade karşılaştırılamaz', n);
    return bin('==', a, b);
  }
  toStr(e, n) {
    const t = e.t;
    if (t === T.str) return e;
    if (t === T.bool) return { k: 'if', t: T.str, c: e, a: I.seq([], { k: 'str', t: T.str, s: 'doğru' }), b: I.seq([], { k: 'str', t: T.str, s: 'yanlış' }) };
    if (isInt(t)) return this.call('__istr', [this.conv(e, T.int)]);
    if (isFlt(t)) return this.call('__fstr', [this.conv(e, T.float)]);
    if (t.k === 'arr') return this.call('__astr', [e]);
    if (t.k === 'struct' && t.def.name === 'Sözlük') return this.call('__mstr', [e]);
    if (t.k === 'struct') return { k: 'call', t: T.str, args: [e], f: this.syn('str', t, () => `fn yazı_(a: int) -> str { "${t.def.name}(${this.fields(t).map(f => `${f.name}: {__q(a.${f.name})}`).join(', ')})" }`) };
    if (t.k === 'enum') return { k: 'call', t: T.str, args: [e], f: this.syn('str', t, () => `fn yazı_(a: int) -> str { match a { ${this.variants(t).map(v => v.ts.length ? `${v.name}(${v.ts.map((_, i) => 'x' + i).join(',')}) => "${v.name}(${v.ts.map((_, i) => `{__q(x${i})}`).join(', ')})"` : `${v.name} => "${v.name}"`).join(', ')} } }`) };
    this.err(`${tname(t)} metne çevrilemez`, n);
  }
  hash(e, n) {
    const t = e.t;
    if (t === T.str) return this.call('__hs', [e]);
    if (isInt(t) || t === T.bool) return this.call('__hi', [this.conv(e, T.int)]);
    if (isFlt(t)) return this.call('__hi', [{ k: 'reint', t: T.int, a: this.conv(e, T.float) }]);
    if (t.k === 'arr') return this.call('__ha', [e]);
    if (t.k === 'struct') return { k: 'call', t: T.int, args: [e], f: this.syn('hash', t, () => `fn özet_(a: int) -> int { var h = 7; ${this.fields(t).map(f => `h = __hi(h * 31 + özet(a.${f.name}));`).join(' ')} h }`) };
    if (t.k === 'enum') return { k: 'call', t: T.int, args: [e], f: this.syn('hash', t, () => `fn özet_(a: int) -> int { match a { ${this.variants(t).map(v => v.ts.length ? `${v.name}(${v.ts.map((_, i) => 'x' + i).join(',')}) => { var h = ${v.tag + 1}; ${v.ts.map((_, i) => `h = __hi(h * 31 + özet(x${i}));`).join(' ')} h }` : `${v.name} => ${v.tag + 1}`).join(', ')} } }`) };
    this.err(`${tname(t)} anahtar olamaz`, n);
  }
  // ---- ifadeler
  expr(cx, n, exp, want = true) {
    const line = n.line;
    switch (n.k) {
      case 'Int': { const t = exp && isNum(exp) ? exp : T.int; return this.conv(I.c(T.int, I64(n.v)), t); }
      case 'Flt': return I.c(exp === T.f32 ? T.f32 : T.float, exp === T.f32 ? Math.fround(n.v) : n.v);
      case 'Chr': return I.c(exp === T.int ? T.int : T.byte, exp === T.int ? BigInt(n.v) : n.v);
      case 'Bool': return I.b(n.v);
      case 'Str': {
        const ps = n.parts.map(p => typeof p === 'string' ? { k: 'str', t: T.str, s: p } : this.toStr(this.expr(cx, p), p));
        if (ps.length === 1) return ps[0]; if (ps.length === 2) return this.call('__cat', ps);
        return this.call('__katıl', [this.array(cx, T.str, ps)]);
      }
      case 'Id': {
        const v = this.find(cx, n.name);
        if (v) return v.cst || (v.g !== undefined ? { k: 'gget', t: v.t, g: v.g } : I.get(v.l, v.t));
        const d = this.fnNamed(n.name); if (d) return this.fnVal(d, exp, n);
        const en = this.vars.get(n.name); if (en) return this.variant(cx, en, n.name, [], exp, n);
        this.err(`'${n.name}' tanımlı değil`, n);
      }
      case 'Un': {
        if (n.o === '!') { const a = this.is(cx, n.a, T.bool, "'değil' işleneni"); return a.k === 'const' ? I.b(!a.v) : { k: 'not', t: T.bool, a }; }
        const a = this.expr(cx, n.a, exp);
        if (n.o === '~') { if (!isInt(a.t)) this.err("'~' tam sayı ister", n); return bin('^', a, a.t === T.int ? I.i(-1) : I.i32(-1)); }
        if (!isNum(a.t)) this.err("'-' sayı ister", n);
        if (a.k === 'const') return I.c(a.t, a.t === T.int ? I64(-a.v) : a.t === T.i32 ? -a.v | 0 : -a.v);
        return isFlt(a.t) ? { k: 'neg', t: a.t, a } : bin('-', I.c(a.t, a.t === T.int ? 0n : 0), a);
      }
      case 'Bin': {
        if (n.o === '&&' || n.o === '||') return { k: n.o === '&&' ? 'and' : 'or', t: T.bool, a: this.is(cx, n.a, T.bool, 'koşul'), b: this.is(cx, n.b, T.bool, 'koşul') };
        const h = CMP.has(n.o) ? undefined : exp && isNum(exp) ? exp : undefined;
        let a, b;
        if (this.lit(n.a) && !this.lit(n.b) && n.o !== '<<' && n.o !== '>>') { b = this.expr(cx, n.b, h); a = this.expr(cx, n.a, b.t); }
        else if (this.lit(n.a) && this.lit(n.b) && !h) { a = this.expr(cx, n.a); b = this.expr(cx, n.b, a.t); if (isFlt(b.t) && isInt(a.t)) a = this.conv(a, b.t); }
        else { a = this.expr(cx, n.a, n.a.k === 'Chr' ? undefined : h); b = this.expr(cx, n.b, n.o === '<<' || n.o === '>>' ? T.int : n.o === '**' ? (isInt(a.t) ? T.int : T.float) : a.t); }
        return this.arith(cx, n.o, a, b, n);
      }
      case 'Block': return this.block(cx, n, exp, want);
      case 'If': {
        const c = this.is(cx, n.c, T.bool, 'koşul');
        if (!n.b) { const a = this.block(cx, n.a, undefined, false); return { k: 'if', t: T.void, c, a, b: null }; }
        const a = this.block(cx, n.a, exp, want), b = this.block(cx, n.b, exp || (a.t !== T.never && a.t !== T.void ? a.t : undefined), want);
        return this.join(c, a, b, n, want);
      }
      case 'Match': return this.match(cx, n, exp, want);
      case 'Ret': {
        if (cx.isPar) this.err("'paralel her' içinden döndürülemez", n);
        if (!n.e) { if (cx.ret && cx.ret !== T.void) this.err(`${tname(cx.ret)} döndürülmeli`, n); return I.seq([{ k: 'ret', e: null }], null, T.never); }
        const e = this.expr(cx, n.e, cx.ret || undefined); if (!cx.ret) { cx.ret = e.t; cx.seenRet = e.t; }
        this.same(e, cx.ret, n, 'dönüş değeri');
        return I.seq([{ k: 'ret', e, ln: n.line, esc: cx.rd && isRef(e.t) ? { ret: true, rd: 0 } : null }], null, T.never);
      }
      case 'Brk': case 'Cont': {
        const lp = cx.loops[cx.loops.length - 1]; if (!lp) this.err('Döngü dışında kullanılamaz', n);
        if (n.k === 'Brk') { if (lp.par) this.err("'paralel her' içinden çıkılamaz", n); lp.brk = true; }
        return I.seq([{ k: n.k === 'Brk' ? 'brk' : 'cont', id: lp.id }], null, T.never);
      }
      case 'Arr': {
        let el = exp?.k === 'arr' ? exp.el : null; const es = n.els.map(e => { const r = this.expr(cx, e, el || undefined); el ||= r.t; return this.same(r, el, e, 'dizi elemanı'); });
        if (!el) this.err("Boş dizinin tipi belli değil; örnek: sabit a: [int] = []", n);
        return this.array(cx, el, es);
      }
      case 'Fill': {
        const cnt = this.toInt(this.expr(cx, n.n, T.int), n.n), h = exp?.k === 'arr' ? exp.el : undefined;
        const v = this.expr(cx, n.v, h); if (!isRef(v.t) || v.t === T.str) return this.call('__fill', [v, cnt]);
        const a = cx.fn.local(arrT(v.t)), c = cx.fn.local(T.int), i = cx.fn.local(T.int), g = I.get(a, arrT(v.t)); // referans tiplerinde her eleman ayrı üretilir
        return I.seq([I.set(c, cnt), I.set(a, this.call('__raw', [I.get(c, T.int)], { T: v.t })), { k: 'for', id: newId(), l: i, lo: I.i(0), hi: I.get(c, T.int), body: [{ k: 'idxset', a: g, i: I.get(i, T.int), t: v.t, e: v, line }] }], g);
      }
      case 'Idx': {
        const a = this.expr(cx, n.a);
        if (a.t.k === 'struct' && a.t.def.name === 'Sözlük') return this.call('Sözlük.al', [a, this.is(cx, n.i, a.t.args[0], 'anahtar')]);
        if (a.t.k !== 'arr' && a.t !== T.str) this.err(`${tname(a.t)} indislenemez`, n);
        return { k: a.t === T.str ? 'sidx' : 'idx', t: a.t === T.str ? T.byte : a.t.el, a, i: this.toInt(this.expr(cx, n.i, T.int), n.i), line };
      }
      case 'Slice': {
        const a = this.expr(cx, n.a); if (a.t.k !== 'arr' && a.t !== T.str) this.err(`${tname(a.t)} dilimlenemez`, n);
        const l = cx.fn.local(a.t), g = I.get(l, a.t), len = { k: a.t === T.str ? 'slen' : 'len', t: T.int, a: g };
        return I.seq([I.set(l, a)], this.call(a.t === T.str ? '__ssl' : '__asl', [g, n.lo ? this.is(cx, n.lo, T.int, 'dilim başı') : I.i(0), n.hi ? this.is(cx, n.hi, T.int, 'dilim sonu') : len]));
      }
      case 'Fld': {
        if (n.a.k === 'Id' && !this.find(cx, n.a.name)) { const d = this.typeNamed(n.a.name); if (d?.k === 'enum') return this.variant(cx, d, n.name, [], exp, n); }
        const a = this.expr(cx, n.a);
        if (['len', 'boy'].includes(n.name) && (a.t.k === 'arr' || a.t === T.str)) return { k: a.t === T.str ? 'slen' : 'len', t: T.int, a };
        if (a.t.k === 'struct') { const f = this.fields(a.t).find(f => f.name === n.name); if (f) return { k: 'load', t: f.t, p: a, off: f.off }; if (a.t.def.name === 'Sözlük' && ['len', 'boy'].includes(n.name)) return { k: 'len', t: T.int, a: { k: 'load', t: this.fields(a.t)[0].t, p: a, off: 0 } }; }
        this.err(`${tname(a.t)} tipinde '${n.name}' alanı yok`, n);
      }
      case 'Lam': return this.lambda(cx, n, exp);
      case 'Try': {
        const a = this.expr(cx, n.a), l = cx.fn.local(a.t), g = I.get(l, a.t);
        if (a.t.k !== 'enum' || !['Belki', 'Sonuç'].includes(a.t.def.name)) this.err("'?' yalnızca Belki veya Sonuç değerinde kullanılır", n);
        const ok = this.variants(a.t)[0], bad = this.variants(a.t)[1];
        if (!cx.ret || cx.ret.def !== a.t.def) this.err(`'?' için işlev ${a.t.def.name} döndürmeli`, n); if (cx.rd) this.err("'?' bölge içinde kullanılamaz", n);
        const e2 = bad.ts.length ? this.mkVar(cx, cx.ret, 1, [this.same({ k: 'load', t: bad.ts[0], p: g, off: bad.offs[0] }, this.variants(cx.ret)[1].ts[0], n)]) : this.mkVar(cx, cx.ret, 1, []);
        return I.seq([I.set(l, a), I.ex({ k: 'if', t: T.void, c: bin('!=', { k: 'load', t: T.i32, p: g, off: 0 }, I.i32(0)), a: I.seq([{ k: 'ret', e: e2 }], null, T.never), b: null })], { k: 'load', t: ok.ts[0], p: g, off: ok.offs[0] });
      }
      case 'Call': return this.callExpr(cx, n, exp);
    }
    this.err('Burada ifade bekleniyordu', n);
  }
  join(c, a, b, n, want) {
    if (!want) return { k: 'if', t: a.t === T.never && b.t === T.never ? T.never : T.void, c, a: drop(a), b: drop(b) };
    if (a.t === T.never && b.t === T.never) return { k: 'if', t: T.never, c, a, b };
    const t = a.t === T.never ? b.t : a.t; if (b.t !== T.never && b.t !== t) this.err(`Kollar farklı tipte: ${tname(a.t)} ve ${tname(b.t)}`, n);
    return { k: 'if', t, c, a, b };
  }
  array(cx, el, es) {
    const t = arrT(el), l = cx.fn.local(t), g = I.get(l, t), p = { k: 'cast', t: T.i32, a: g }, s = esz(el), N = es.length;
    return I.seq([I.set(l, { k: 'cast', t, a: this.alloc(16 + N * s) }), { k: 'store', p, off: 0, t: T.i32, e: I.i32(N), init: true }, { k: 'store', p, off: 4, t: T.i32, e: I.i32(N), init: true },
      { k: 'store', p, off: 8, t: T.i32, e: bin('+', p, I.i32(16)), init: true }, ...es.map((e, i) => ({ k: 'store', p, off: 16 + i * s, t: el, e, init: true }))], g);
  }
  mkVar(cx, t, tag, args) {
    const v = this.variants(t)[tag]; if (!args.length) return { k: 'unit', t, tag };
    const l = cx.fn.local(t), g = I.get(l, t);
    return I.seq([I.set(l, { k: 'cast', t, a: this.alloc(v.size) }), { k: 'store', p: g, off: 0, t: T.i32, e: I.i32(tag), init: true }, ...args.map((e, i) => ({ k: 'store', p: g, off: v.offs[i], t: v.ts[i], e, init: true }))], g);
  }
  typeNamed(name) { return this.types.get(name) || this.types.get(TALIAS[name]); }
  fnNamed(name) { return (this.inPre && this.pfns.get(name)) || this.fns.get(name) || (Object.hasOwn(FALIAS, name) ? this.fns.get(FALIAS[name]) : undefined); }
  method(tn, name) { return this.fns.get(`${tn}.${name}`) || (Object.hasOwn(MALIAS, name) ? this.fns.get(`${tn}.${MALIAS[name]}`) : undefined); }
  infer(cx, tps, pts, rt, args, exp, n, what) { // bağımsız değişkenlerden tip parametrelerini çıkar
    const b = {}, soft = {}, out = []; if (tps.length && exp && rt) if (!this.unify(rt, exp, soft)) for (const k in soft) delete soft[k];
    const run = lam => args.forEach((a, i) => {
      if (!a.ir && (a.e.k === 'Lam') !== lam) return; if (a.ir && lam) return;
      const hint = this.subst(pts[i], b) || this.subst(pts[i], { ...soft, ...b });
      const ir = a.ir || this.expr(cx, a.e, hint || undefined);
      if (!this.unify(pts[i], ir.t, b)) this.err(`${what}: ${i + 1}. değer ${tname(this.subst(pts[i], b)?.key ? this.subst(pts[i], b) : pts[i])} olmalı, ${tname(ir.t)} verildi`, a.e || n);
      out[i] = ir;
    });
    run(false); run(true);
    for (const p of tps) { b[p] ||= soft[p]; if (!b[p]) this.err(`${what}: '${p}' tipi çıkarılamadı; değişkene tip yaz (örnek: sabit x: Belki<int> = Yok)`, n); }
    return { b, out };
  }
  variant(cx, d, name, args, exp, n) {
    const v = d.vars.find(v => v.name === name); if (!v) this.err(`'${d.name}' içinde '${name}' seçeneği yok`, n);
    if (args.length !== v.tys.length) this.err(`'${name}' ${v.tys.length} değer ister, ${args.length} verildi`, n);
    const tv = Object.fromEntries(d.tps.map(x => [x, varT(x)])), pts = v.tys.map(t => this.resolve(t, tv)), rt = this.named(d, d.tps.map(varT));
    const { b, out } = this.infer(cx, d.tps, pts, rt, args, exp, n, name);
    return this.mkVar(cx, this.named(d, d.tps.map(x => b[x])), v.tag, out);
  }
  fnVal(d, exp, n) {
    const s = this.sig(d), b = {}; if (exp?.k === 'fn') { s.ps.forEach((p, i) => exp.ps[i] && this.unify(p, exp.ps[i], b)); if (exp.r && s.ret) this.unify(s.ret, exp.r, b); }
    if (d.tps.some(p => !b[p])) this.err(`'${d.name}' genel bir işlev; değer olarak kullanmak için |x| ${d.name}(x) yaz`, n);
    const g = this.instance(d, b), key = '&' + d.name + d.tps.map(p => b[p].key); let f = this.inst.get(key);
    if (!f) { f = new Fn(d.name + '&'); f.ps = [T.i32, ...g.ps]; f.np = f.ps.length; f.ps.forEach(t => f.local(t)); f.ret = g.ret; f.caps = []; const c = { k: 'call', t: g.ret, f: g, args: g.ps.map((t, i) => I.get(i + 1, t)) }; f.body = [g.ret === T.void ? I.ex(c) : { k: 'ret', e: c }]; this.inst.set(key, f); this.all.push(f); }
    return { k: 'closure', t: fnT(g.ps, g.ret), f, caps: [] };
  }
  lambda(cx, n, exp) {
    const h = exp?.k === 'fn' ? exp : null; if (h && h.ps.length !== n.ps.length) this.err(`İşlev ${h.ps.length} parametre almalı`, n);
    const f = new Fn('λ@' + n.line), ps = n.ps.map((p, i) => p.ty ? this.resolve(p.ty, cx.tv) : h?.ps[i] || this.err(`'${p.name}' parametresinin tipi belli değil; |${p.name}: int| gibi yaz`, n));
    f.ps = [T.i32, ...ps]; f.np = f.ps.length; f.ps.forEach((t, i) => f.local(t, i ? n.ps[i - 1].name : 'env')); this.all.push(f);
    const c2 = { fn: f, scopes: [new Map(n.ps.map((p, i) => [p.name, { l: i + 1, t: ps[i], mut: false, rd: 0 }]))], loops: [], rd: 0, tv: cx.tv, ret: h?.r || null, parent: cx, caps: [] };
    f.ret = c2.ret; const blk = n.body.k === 'Block' ? n.body : { k: 'Block', line: n.line, ss: [{ k: 'Expr', e: n.body, line: n.line }] };
    if (c2.ret === T.void || c2.ret) this.finish(c2, blk, n);
    else { const r = this.block(c2, blk, undefined, true); f.ret = r.t === T.never ? c2.seenRet || T.void : r.t; if (c2.seenRet && c2.seenRet !== f.ret) this.err(`İşlev farklı tipler döndürüyor: ${tname(c2.seenRet)} ve ${tname(f.ret)}`, n); f.body = r.ss; if (r.e) f.body.push({ k: 'ret', e: r.e }); }
    const lay = this.lay(c2.caps.map(c => c.t), 4); f.caps = c2.caps.map((c, i) => ({ l: c.l, t: c.t, off: lay.offs[i] })); f.envSize = lay.size;
    return { k: 'closure', t: fnT(ps, f.ret), f, caps: c2.caps.map(c => I.get(c.src, c.t)) };
  }
  callFn(cx, d, args, exp, n) {
    const s = this.sig(d); if (args.length !== d.ps.length) this.err(`'${d.name}' ${d.ps.length} değer ister, ${args.length} verildi`, n);
    const { b, out } = this.infer(cx, d.tps, s.ps, s.ret, args, exp, n, `'${d.name}'`), f = this.instance(d, b);
    if (!f.ret) this.err(`'${d.name}' özyinelemeli; dönüş tipini yaz`, n);
    return { k: 'call', t: f.ret, f, args: out, line: n.line };
  }
  callExpr(cx, n, exp) {
    const f = n.f, A = n.args, one = t => { if (A.length !== 1) this.err('Tek değer bekleniyordu', n); return this.expr(cx, A[0].e, t); };
    if (f.k === 'Fld') {
      if (f.a.k === 'Id' && !this.find(cx, f.a.name)) {
        const d = this.typeNamed(f.a.name);
        if (d?.k === 'enum' && d.vars.some(v => v.name === f.name)) return this.variant(cx, d, f.name, A, exp, n);
        if (d) { const m = this.method(d.name, f.name); if (!m) this.err(`'${d.name}.${f.name}' tanımlı değil`, n); return this.callFn(cx, m, A, exp, n); }
      }
      const a = this.expr(cx, f.a), tn = a.t.def?.name || (a.t.k in T ? a.t.k : null);
      if (a.t.k === 'struct') { const fl = this.fields(a.t).find(x => x.name === f.name); if (fl?.t.k === 'fn') return this.icall(cx, { k: 'load', t: fl.t, p: a, off: fl.off }, A, n); }
      const m = tn && this.method(tn, f.name); if (m) return this.callFn(cx, m, [{ ir: a }, ...A], exp, n);
      const g = this.fnNamed(f.name); if (g && !g.prelude) return this.callFn(cx, g, [{ ir: a }, ...A], exp, n);
      const bi = this.builtin(cx, f.name, [{ ir: a }, ...A], exp, n); if (bi) return bi;
      if (g) return this.callFn(cx, g, [{ ir: a }, ...A], exp, n);
      this.err(`${tname(a.t)} tipinde '${f.name}' işlevi yok`, n);
    }
    if (f.k === 'Id' && !this.find(cx, f.name)) {
      const nm = f.name, tn = Object.hasOwn(TALIAS, nm) ? TALIAS[nm] : nm;
      if (['int', 'float', 'i32', 'f32', 'byte'].includes(tn)) { const e = one(T[tn]); if (e.t === T.str) this.err(`Metni sayıya çevirmek için tamOku(...) kullan`, n); if (!isNum(e.t) && e.t !== T.bool) this.err(`${tname(e.t)}, ${tn} yapılamaz`, n); return this.conv(e, T[tn]); }
      if (tn === 'str') return this.toStr(one(), n);
      const g = this.fnNamed(nm); if (g && !(g.prelude && this.builtinNames.has(nm))) return this.callFn(cx, g, A, exp, n);
      const bi = this.builtin(cx, nm, A, exp, n); if (bi) return bi;
      const d = this.typeNamed(nm);
      if (d?.k === 'struct') {
        const tv = Object.fromEntries(d.tps.map(x => [x, varT(x)])), fs = d.fields; if (A.length !== fs.length) this.err(`'${d.name}' ${fs.length} alan ister (${fs.map(x => x.name).join(', ')}), ${A.length} verildi`, n);
        const args = fs.map((x, i) => { if (!A.some(a => a.name)) return A[i]; const a = A.find(a => a.name === x.name); if (!a) this.err(`'${x.name}' alanı eksik`, n); return a; });
        const { b, out } = this.infer(cx, d.tps, fs.map(x => this.resolve(x.ty, tv)), this.named(d, d.tps.map(varT)), args, exp, n, d.name), t = this.named(d, d.tps.map(x => b[x])), fl = this.fields(t), l = cx.fn.local(t), g = I.get(l, t);
        return I.seq([I.set(l, { k: 'cast', t, a: this.alloc(t.size) }), ...fl.map((x, i) => ({ k: 'store', p: g, off: x.off, t: x.t, e: out[i], init: true }))], g);
      }
      const en = this.vars.get(nm); if (en) return this.variant(cx, en, nm, A, exp, n);
      this.err(`'${nm}' diye bir işlev yok`, n);
    }
    return this.icall(cx, this.expr(cx, f), A, n);
  }
  icall(cx, fn, A, n) {
    if (fn.t.k !== 'fn') this.err(`${tname(fn.t)} çağrılamaz`, n); if (A.length !== fn.t.ps.length) this.err(`İşlev ${fn.t.ps.length} değer ister, ${A.length} verildi`, n);
    return { k: 'icall', t: fn.t.r, fn, args: A.map((a, i) => this.is(cx, a.e, fn.t.ps[i], `${i + 1}. değer`)) };
  }
  builtinNames = new Set();
  builtin(cx, name, A, exp, n) {
    const nm = Object.hasOwn(FALIAS, name) ? FALIAS[name] : name, ev = (i, t) => A[i].ir ? A[i].ir : this.expr(cx, A[i].e, t);
    const need = k => { if (A.length !== k) this.err(`'${name}' ${k} değer ister, ${A.length} verildi`, n); };
    const m1 = { 'karekök': 'sqrt', taban: 'floor', tavan: 'ceil', yuvarla: 'nearest' };
    if (Object.hasOwn(m1, nm)) { need(1); let a = ev(0, T.float); if (isInt(a.t)) a = this.conv(a, T.float); if (!isFlt(a.t)) this.err(`'${name}' sayı ister`, n); return { k: 'm1', t: a.t, o: m1[nm], a }; }
    if (['sin', 'cos', 'tan', 'exp', 'log', 'atan', 'asin', 'acos'].includes(nm)) { need(1); return { k: 'imp', t: T.float, name: nm, args: [this.conv(ev(0, T.float), T.float)] }; }
    if (nm === 'atan2' || nm === 'üs') { need(2); return { k: 'imp', t: T.float, name: nm === 'üs' ? 'pow' : nm, args: [this.conv(ev(0, T.float), T.float), this.conv(ev(1, T.float), T.float)] }; }
    switch (nm) {
      case 'yaz': { const ps = []; A.forEach((_, i) => { if (i) ps.push({ k: 'str', t: T.str, s: ' ' }); ps.push(this.toStr(ev(i), n)); }); const s = !ps.length ? { k: 'str', t: T.str, s: '' } : ps.length === 1 ? ps[0] : this.call('__katıl', [this.array(cx, T.str, ps)]); return { k: 'imp', t: T.void, name: 'print', args: [s] }; }
      case 'panik': need(1); return { k: 'trap', t: T.never, e: this.same(ev(0, T.str), T.str, n), line: n.line };
      case '__panik': return { k: 'trap', t: T.never, e: ev(0, T.str), le: ev(1, T.i32) }; // satırı çalışırken belli olan hata
      case 'iddia': { const c = this.same(ev(0), T.bool, n, 'iddia'); return { k: 'if', t: T.void, c: { k: 'not', t: T.bool, a: c }, a: I.seq([I.ex({ k: 'trap', t: T.never, e: A[1] ? this.same(ev(1), T.str, n) : { k: 'str', t: T.str, s: 'İddia tutmadı' }, line: n.line })], null, T.never), b: null }; }
      case 'saat': need(0); return { k: 'imp', t: T.float, name: 'clock', args: [] };
      case 'özet': need(1); return this.hash(ev(0), n);
      case 'mutlak': { need(1); const a = ev(0, exp); if (isFlt(a.t)) return { k: 'm1', t: a.t, o: 'abs', a }; if (!isInt(a.t)) this.err(`'${name}' sayı ister`, n); const l = cx.fn.local(a.t), g = I.get(l, a.t), z = I.c(a.t, a.t === T.int ? 0n : 0); return I.seq([I.set(l, a)], { k: 'sel', t: a.t, c: bin('<', g, z), a: bin('-', z, g), b: g }); }
      case 'enk': case 'enb': {
        if (A.length !== 2) return null; let a, b; if (!A[0].ir && this.lit(A[0].e)) { b = ev(1, exp); a = ev(0, b.t); } else { a = ev(0, exp); b = ev(1, a.t); }
        this.same(b, a.t, n); if (!isNum(a.t)) return null; return { k: 'm2', t: a.t, o: nm === 'enk' ? 'min' : 'max', a, b };
      }
      case '__ld': return { k: 'load', t: T.i32, p: ev(0), off: 0 }; case '__ld64': return { k: 'load', t: T.int, p: ev(0), off: 0 }; case '__ldb': return { k: 'load', t: T.byte, p: ev(0), off: 0 };
      case '__st': return I.seq([{ k: 'store', t: T.i32, p: ev(0), off: 0, e: ev(1, T.i32) }], null); case '__stb': return I.seq([{ k: 'store', t: T.byte, p: ev(0), off: 0, e: ev(1, T.byte) }], null);
      case '__ptr': return { k: 'cast', t: T.i32, a: ev(0) }; case '__as': { const p = ev(0); return { k: 'cast', t: exp, a: p }; }
      case '__copy': return I.seq([{ k: 'copy', d: ev(0), s: ev(1), n: ev(2, T.i32) }], null); case '__mfill': return I.seq([{ k: 'fill', d: ev(0), v: ev(1), n: ev(2) }], null);
      case '__g': return { k: 'wg', t: T.i32, i: Number(ev(0).v) }; case '__sg': return I.seq([{ k: 'wgs', i: Number(ev(0).v), e: ev(1) }], null);
      case '__ult': return { k: 'ult', t: T.bool, a: ev(0), b: ev(1) }; case '__mgrow': return { k: 'grow', t: T.i32, a: ev(0) };
      case '__hset': { const a = ev(0); return I.seq([{ k: 'hset', at: a.t, a, off: Number(ev(1).v), e: ev(2, T.i32) }], null); }
      case '__sput': { const a = ev(0); return I.seq([{ k: 'idxset', a, i: ev(1), t: a.t.el, e: ev(2), nochk: true }], null); }
      case '__sget': { const a = ev(0); return { k: 'idx', a, i: ev(1), t: a.t.el, nochk: true }; }
      case '__esz': return I.i32(esz(ev(0).t.el)); case '__zero': { const t = exp; return I.c(t, t === T.int ? 0n : 0); }
      case '__imp': { const nm2 = A[0].e.parts[0]; return { k: 'imp', t: nm2 === 'f2s' ? T.i32 : nm2 === 'readfile' || nm2 === 'readline' ? T.i32 : T.void, name: nm2, args: A.slice(1).map((_, i) => ev(i + 1)) }; }
      case '__q': { const a = ev(0); return a.t === T.str ? this.call('__tırnak', [a]) : this.toStr(a, n); }
    }
    return null;
  }
  // ---- eşle (kalıp eşleme)
  match(cx, n, exp, want) {
    const s = this.expr(cx, n.e), l = cx.fn.local(s.t), g = I.get(l, s.t), arms = [];
    if (s.t.k === 'enum') this.variants(s.t);
    const seen = new Set(); let total = false;
    for (const a of n.arms) {
      if (total) this.err('Bu kola hiç ulaşılamaz', a);
      const sc = new Map(); cx.scopes.push(sc); let c = null;
      a.pats.forEach((p, i) => { const r = this.pat(cx, p, g, sc, i); c = i ? (c && r ? { k: 'or', t: T.bool, a: c, b: r } : null) : r; if (!a.g && s.t.k === 'enum') { const nm = p.k === 'PV' || p.k === 'PN' ? p.name : null; if (nm && s.t.def.vars.some(v => v.name === nm) && (p.ps || []).every(q => q.k === 'Any' || (q.k === 'PN' && !this.vars.get(q.name)))) seen.add(nm); } if (!a.g && s.t === T.bool && p.k === 'PL') seen.add(p.e.v); });
      const irref = a.pats.some(p => p.k === 'Any' || (p.k === 'PN' && !(s.t.k === 'enum' && s.t.def.vars.some(v => v.name === p.name))));
      if (a.g) { const gd = this.is(cx, a.g, T.bool, 'koşul'); c = c ? { k: 'and', t: T.bool, a: c, b: gd } : gd; } else if (irref) total = true;
      const e = this.block(cx, a.e.k === 'Block' ? a.e : { ss: [{ k: 'Expr', e: a.e, line: a.line }] }, exp, want); cx.scopes.pop();
      if (!exp && want && e.t !== T.never && e.t !== T.void) exp = e.t;
      arms.push({ c, e });
    }
    const full = total || (s.t.k === 'enum' && s.t.def.vars.every(v => seen.has(v.name))) || (s.t === T.bool && seen.size === 2);
    if (!full) this.err(s.t.k === 'enum' ? `Eksik kollar: ${s.t.def.vars.filter(v => !seen.has(v.name)).map(v => v.name).join(', ')} (ya da '_' ekle)` : "Tüm durumlar karşılanmıyor; '_ => ...' ekle", n);
    let r = null;
    for (let i = arms.length - 1; i >= 0; i--) { const { c, e } = arms[i]; r = !r ? (c ? I.seq([I.ex(c), ...e.ss], e.e, e.t) : e) : c ? I.seq([], this.join(c, e, r, n, want)) : e; if (r.e && (r.e.t === T.void || r.e.t === T.never)) r = I.seq([...r.ss, I.ex(r.e)], null, r.e.t); }
    return I.seq([I.set(l, s), ...r.ss], r.e, r.t);
  }
  pat(cx, p, g, sc, alt) { // true/false veren IR; null = her zaman uyar
    const bind = (name, e) => { const v = alt ? sc.get(name) : null; const l = v ? v.l : cx.fn.local(e.t, name); sc.set(name, { l, t: e.t, mut: false, rd: cx.rd }); return I.set(l, e); };
    if (p.k === 'Any') return null;
    if (p.k === 'PN' && !(g.t.k === 'enum' && g.t.def.vars.some(v => v.name === p.name))) return I.seq([bind(p.name, g)], I.b(true));
    if (p.k === 'PN' || p.k === 'PV') {
      if (g.t.k !== 'enum') this.err(`${tname(g.t)} değeri '${p.name}' kalıbına uymaz`, p);
      const v = this.variants(g.t).find(v => v.name === p.name); if (!v) this.err(`'${g.t.def.name}' içinde '${p.name}' yok`, p);
      const ps = p.ps || []; if (ps.length !== v.ts.length) this.err(`'${p.name}' ${v.ts.length} değer taşır`, p);
      let c = bin('==', { k: 'load', t: T.i32, p: g, off: 0 }, I.i32(v.tag));
      ps.forEach((q, i) => { if (q.k === 'Any') return; const l = cx.fn.local(v.ts[i]), x = I.get(l, v.ts[i]), ld = { k: 'load', t: v.ts[i], p: g, off: v.offs[i] }; const r = q.k === 'PN' && !(v.ts[i].k === 'enum' && v.ts[i].def.vars.some(z => z.name === q.name)) ? I.seq([bind(q.name, ld)], I.b(true)) : I.seq([I.set(l, ld)], this.pat(cx, q, x, sc, alt) || I.b(true)); c = { k: 'and', t: T.bool, a: c, b: r }; });
      return c;
    }
    if (p.k === 'PR') { const a = this.is(cx, p.a, g.t), b = this.is(cx, p.b, g.t); return { k: 'and', t: T.bool, a: bin('>=', g, a), b: bin(p.incl ? '<=' : '<', g, b) }; }
    return this.eq(g, this.is(cx, p.e, g.t, 'kalıp'), p);
  }
  // ---- program
  program(p, pre) {
    this.declare(pre, false); this.declare(p, true);
    const names = new Set(), scan = o => { if (Array.isArray(o)) o.forEach(scan); else if (o && typeof o === 'object') { if (o.k === 'Id') names.add(o.name); for (const k in o) if (k !== 'line' && k !== 'col') scan(o[k]); } };
    p.fns.forEach(f => scan(f.body)); this.gnames = names;
    for (const k of ['yaz', 'panik', 'iddia', 'saat', 'özet', 'mutlak', 'enk', 'enb', 'karekök', 'taban', 'tavan', 'yuvarla']) this.builtinNames.add(k);
    const main = new Fn('__ana'); this.all.push(main); main.body = [];
    const cx = { fn: main, scopes: [new Map()], loops: [], rd: 0, tv: {}, ret: T.void, top: true };
    const g0 = this.fns.get('__tohum'); void g0;
    const r = this.block(cx, { ss: p.top }, undefined, false); main.body = r.ss;
    const m = this.fns.get('ana') || this.fns.get('main'); if (m) { if (m.ps.length) this.err("'ana' işlevi değer almaz", m); main.body.push(I.ex({ k: 'call', t: this.instance(m, {}).ret, f: this.instance(m, {}), args: [] })); }
    for (const d of p.fns) if (!d.tps.length) this.instance(d, {});
    this.instance(this.fns.get('__alloc'), {}); this.escFn = this.instance(this.fns.get('__esc'), {}); this.strFn = this.instance(this.fns.get('__metinYer'), {});
    this.drain(); return main;
  }
}
function drop(b) { return b.e ? I.seq([...b.ss, I.ex(b.e)], null, T.void) : b; }
function pureIdx(e) { return e.k === 'get' || e.k === 'const' || (e.k === 'bin' && ['+', '-', '*'].includes(e.o) && pureIdx(e.a) && pureIdx(e.b)); }
function structuredCloneIR(e) { return e.k === 'bin' ? { ...e, a: structuredCloneIR(e.a), b: structuredCloneIR(e.b) } : { ...e }; }
