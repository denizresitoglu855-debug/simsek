// Şimşek: bölge kaçış analizi. Ömür yazdırmadan, her değerin hangi bölgeden geldiğini izler.
// Fikir ChatGPT'nin (Jetpost notu): gizli köken etiketi + her işlev için kaçış özeti.
//
// Soyut değer V = { k, u, f }
//   k: değerin gelebileceği BİLİNEN bölge derinlikleri (bit kümesi; bit 0 = bölge dışı)
//   u: yapı veya dizi içinden okunduğu için kesin bilinmeyen kısmın üst sınırı (-1 = yok)
//   f: değer bilinen bir kapanışsa { fn, caps }
// null = işaretçi olmayan değer.
// Değişmez: bir nesnenin içindeki başvurular nesnenin kendisinden daha derin bir bölgede olamaz.
import { SimError } from './parser.mjs';
import { T, isRef } from './checker.mjs';
import { KIDS, walk } from './opt.mjs';

const top = v => Math.max(v.k ? 31 - Math.clz32(v.k) : -1, v.u);
const at = d => ({ k: 1 << d, u: -1, f: null });
const some = d => ({ k: 0, u: d, f: null });
const eqV = (a, b) => a === b || (!!a && !!b && a.k === b.k && a.u === b.u && eqF(a.f, b.f));
const eqF = (a, b) => a === b || (!!a && !!b && a.fn === b.fn && a.caps.every((c, i) => eqV(c, b.caps[i])));
const join = (a, b) => {
  if (!a || a === b) return b; if (!b) return a;
  const f = a.f && b.f && a.f.fn === b.f.fn ? { fn: a.f.fn, caps: a.f.caps.map((c, i) => join(c, b.f.caps[i])) } : null;
  return { k: a.k | b.k, u: Math.max(a.u, b.u), f };
};
const ptr = t => t === T.i32 || isRef(t);
const trim = (v, n) => !v || !v.f ? v : n ? { ...v, f: { fn: v.f.fn, caps: v.f.caps.map(c => trim(c, n - 1)) } } : { ...v, f: null };
const MAXD = 4, MAXF = 20000;
const down = (v, s) => !v ? v : { k: v.k & ((2 << s) - 1) ? (v.k >>> s) | 1 : v.k >>> s, u: v.u < 0 ? -1 : Math.max(0, v.u - s), f: v.f && { fn: v.f.fn, caps: v.f.caps.map(c => down(c, s)) } };
const up = (v, s) => !v ? v : { k: (v.k & ~1) << s, u: Math.max(v.u < 0 ? -1 : v.u + s, v.k & 1 ? s : -1), f: v.f && { fn: v.f.fn, caps: v.f.caps.map(c => up(c, s)) } };

export class Escape {
  constructor(ck) { this.ck = ck; this.alloc = ck.inst.get('__alloc<>'); this.memo = new Map(); this.ids = new Map(); this.seen = new Set(); this.notes = []; this.n = 0; this.gaveUp = false; }
  id(f) { let i = this.ids.get(f); if (i === undefined) this.ids.set(f, i = this.ids.size); return i; }
  key(v) { return !v ? '-' : `${v.k}.${v.u}${v.f ? `<${this.id(v.f.fn)}:${v.f.caps.map(c => this.key(c))}>` : ''}`; }

  run(main) {
    this.frame(main, 0, [], []);
    // hiç çağrılmayan ya da kime gittiği bilinmeyen işlevler tek başına incelenir
    for (const f of this.ck.all) if (!this.seen.has(f) && f.body) this.frame(f, 0, f.ps.map(t => ptr(t) ? at(0) : null), (f.caps || []).map(c => ptr(c.t) ? at(0) : null));
    if (this.gaveUp) for (const f of this.ck.all) for (const s of f.body || []) walk(s, n => { if (n.esc) throw new SimError('Bölge çözümlemesi bu program için çok büyüdü; bölge içinden dıştaki değişkene metin, dizi veya yapı atama', n.ln); });
    return this.notes;
  }
  // f'yi D derinliğinde, verilen değerlerle incele -> { ret, out: dışarı taşan ihlaller }
  frame(f, D, args, caps) {
    if (D > MAXD) {
      const s = D - MAXD, r = this.frame(f, MAXD, args.map(a => down(a, s)), caps.map(c => down(c, s)));
      return { ret: up(r.ret, s), out: r.out.map(b => ({ ...b, t: b.t ? b.t + s : 0 })) };
    }
    this.seen.add(f); const key = `${this.id(f)}@${D}(${args.map(a => this.key(a))})[${caps.map(c => this.key(c))}]`;
    const old = this.memo.get(key); if (old) return old;
    const wide = { ret: ptr(f.ret) ? some(D) : null, out: [] };
    if (++this.n > MAXF) { this.gaveUp = true; return wide; }
    this.memo.set(key, wide); // özyineleme en geniş varsayımla başlar
    const fr = { f, D, d: D, env: [], accs: [], ret: null, bad: new Map(), line: 0 };
    args.forEach((a, i) => { fr.env[i] = a; }); (f.caps || []).forEach((c, i) => { fr.env[c.l] = caps[i]; });
    this.ss(fr, f.body);
    const res = { ret: ptr(f.ret) ? fr.ret || some(D) : null, out: [] };
    for (const b of fr.bad.values()) {
      if (D > b.t) { res.out.push(b); continue; } // bölgeyi açan üstteki işlevlerden biri
      if (b.sure) throw new SimError(b.msg(b.name), b.line);
      this.notes.push({ line: b.line, msg: 'yazılan değerin kökeni kesin değil; bölge denetimi çalışırken yapılacak' });
    }
    this.memo.set(key, res); return res;
  }
  set(fr, l, v) { fr.env[l] = v; for (const a of fr.accs) a[l] = join(a[l], v); }
  // t hedefine v yazılıyor: kesin mi, belki mi, güvenli mi?
  write(fr, n, t, v, msg) {
    if (!t || !v) { fr.bad.delete(n); return; }
    const hi = top(t), lo = t.u >= 0 ? 0 : 31 - Math.clz32(t.k & -t.k), known = v.k ? 31 - Math.clz32(v.k) : -1;
    if (known > hi) fr.bad.set(n, { sure: true, t: hi, line: fr.line, msg });
    else if (top(v) > lo) fr.bad.set(n, { sure: false, t: lo, line: fr.line, msg }); else fr.bad.delete(n);
  }
  // değişkene atama ve döndürme: çalışma anı denetimi yok, bu yüzden kuşku da hatadır
  keep(fr, n, v) {
    const e = n.esc, lim = e.global ? 0 : fr.D + e.rd, msg = () => e.ret ? 'Bölge içinden, orada üretilen bir değer döndürülemez (bölge bitince silinir)' : `Bölge içindeki bir değer dıştaki '${e.name}' değişkenine kaçamaz`;
    if (v && top(v) <= lim) { fr.bad.delete(n); return; }
    if (!e.global || fr.D === 0) throw new SimError(msg(), fr.line); // hemen dur: sonrası bozuk durumla incelenirdi
    fr.bad.set(n, { sure: true, t: 0, line: fr.line, msg });
  }
  ss(fr, l) { for (const s of l) { if (s.ln) fr.line = s.ln; this.s(fr, s); } }
  loop(fr, body) { // döngü: durum değişmeyene dek yinele; 'kır' ve 'devam' için her ara durum birikir
    const acc = fr.env.slice(); fr.accs.push(acc);
    for (let i = 0; i < 64; i++) {
      const head = acc.slice(); fr.env = acc.slice(); body();
      let same = head.length === acc.length; for (let j = 0; same && j < acc.length; j++) same = eqV(head[j], acc[j]);
      if (same) break;
    }
    fr.accs.pop(); fr.env = acc;
  }
  branch(fr, a, b, na, nb) { // na, nb: o kol hiç geri dönmüyor (döndür, kır, panik)
    const e0 = fr.env.slice(), x = a(), e1 = fr.env; fr.env = e0; const y = b ? b() : null, e2 = fr.env;
    if (na) return y; if (nb) { fr.env = e1; return x; }
    for (let i = 0; i < Math.max(e1.length, e2.length); i++) e2[i] = join(e1[i], e2[i]);
    return join(x, y);
  }
  s(fr, s) {
    switch (s.k) {
      case 'set': { const v = this.e(fr, s.e); if (s.esc) this.keep(fr, s, v); this.set(fr, s.l, ptr(fr.f.locals[s.l].t) ? v : null); return; }
      case 'gset': { const v = this.e(fr, s.e); if (!isRef(s.t)) return; if (s.esc) this.keep(fr, s, v); else this.write(fr, s, at(0), v, () => 'Bölge içindeki bir değer dıştaki bir değişkene kaçamaz'); return; }
      case 'store': { const p = this.e(fr, s.p), v = this.e(fr, s.e); if (isRef(s.t) && !s.init) this.write(fr, s, p, v, STORE); return; }
      case 'idxset': { const a = this.e(fr, s.a); this.e(fr, s.i); const v = this.e(fr, s.e); if (isRef(s.t)) this.write(fr, s, a, v, STORE); return; }
      case 'hset': { const a = this.e(fr, s.a), v = this.e(fr, s.e); if (s.off === 8) this.write(fr, s, a, v, GROW); return; }
      case 'ret': { const v = s.e ? this.e(fr, s.e) : null; if (s.esc) this.keep(fr, s, v); fr.ret = join(fr.ret, v); return; }
      case 'while': this.loop(fr, () => { this.e(fr, s.c); this.ss(fr, s.body); }); return;
      case 'for': this.e(fr, s.lo); this.e(fr, s.hi); this.loop(fr, () => this.ss(fr, s.body)); return;
      case 'region': fr.d++; this.ss(fr, s.ss); fr.d--; return;
    }
    this.kids(fr, s);
  }
  kids(fr, n) { for (const c of KIDS[n.k] || []) if (c[0] === '*') { for (const x of n[c.slice(1)]) this.e(fr, x); } else if (n[c]) this.e(fr, n[c]); }
  e(fr, n) {
    switch (n.k) {
      case 'const': return null;
      case 'str': case 'unit': case 'gget': return ptr(n.t) ? at(0) : null;
      case 'get': return fr.env[n.l] || null;
      case 'cast': return this.e(fr, n.a);
      case 'load': { const p = this.e(fr, n.p); return ptr(n.t) ? some(p ? top(p) : fr.d) : null; }
      case 'idx': { const a = this.e(fr, n.a); this.e(fr, n.i); return ptr(n.t) ? some(a ? top(a) : fr.d) : null; }
      case 'bin': { const a = this.e(fr, n.a), b = this.e(fr, n.b); return n.t === T.i32 ? join(a, b) : null; }
      case 'and': case 'or': this.e(fr, n.a); this.branch(fr, () => this.e(fr, n.b), null); return null;
      case 'sel': { const a = this.e(fr, n.a), b = this.e(fr, n.b); this.e(fr, n.c); return ptr(n.t) ? join(a, b) : null; }
      case 'seq': this.ss(fr, n.ss); return n.e ? this.e(fr, n.e) : null;
      case 'if': { this.e(fr, n.c); const v = this.branch(fr, () => this.e(fr, n.a), n.b && (() => this.e(fr, n.b)), n.a.t === T.never, n.b?.t === T.never); return ptr(n.t) ? v : null; }
      case 'closure': { const caps = n.caps.map(c => this.e(fr, c)); return { ...(caps.length ? at(fr.d) : at(0)), f: { fn: n.f, caps: caps.map(c => trim(c, 2)) } }; }
      case 'slot': this.call(fr, n, n.f, n.f.ps.map(() => null), n.f.caps.map(c => fr.env[c.src] || null)); return null;
      case 'call': {
        const a = n.args.map(x => this.e(fr, x)); if (n.line) fr.line = n.line;
        return n.f === this.alloc ? at(fr.d) : this.call(fr, n, n.f, a, []);
      }
      case 'icall': {
        const f = this.e(fr, n.fn)?.f, a = n.args.map(x => this.e(fr, x));
        return f ? this.call(fr, n, f.fn, [null, ...a], f.caps) : ptr(n.t) ? some(fr.d) : null;
      }
      case 'imp': n.args.forEach(a => this.e(fr, a)); return ptr(n.t) ? at(fr.d) : null;
    }
    this.kids(fr, n); return ptr(n.t) ? some(fr.d) : null;
  }
  call(fr, n, f, args, caps) {
    const r = this.frame(f, fr.d, args.map((a, i) => ptr(f.ps[i]) ? a : null), caps), b = r.out.find(x => x.sure) || r.out[0];
    if (b) fr.bad.set(n, { ...b, line: fr.line, name: f.decl && !f.decl.syn && !f.name.startsWith('__') ? f.name : b.name }); else fr.bad.delete(n);
    return r.ret;
  }
}
const STORE = f => f ? `'${f}' çağrısı, bölgede oluşturulan bir değeri dıştaki bir yapıya yazıyor; o değer bölge bitince silinir` : 'Bölge içinde oluşturulan bir değer bölge dışındaki bir yapıya yazılamaz';
const GROW = f => `'${f || 'ekle'}' bölge dışındaki diziyi bölge içinde büyütebilir; yeni yer bölgeyle birlikte silinir. Diziye baştan yer aç ([0; n]) ya da eklemeyi bölgeden sonra yap`;
