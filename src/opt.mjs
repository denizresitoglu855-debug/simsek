// Şimşek: optimize edici. Satır içi açma, özyineleme -> döngü, matematik motoru, dizi başlığı taşıma
import { T, I, bin, isRef, newId } from './checker.mjs';

// Her düğüm türünün çocukları ('*' liste demek)
const K = {
  bin: ['a', 'b'], and: ['a', 'b'], or: ['a', 'b'], not: ['a'], neg: ['a'], conv: ['a'], cast: ['a'], reint: ['a'], m1: ['a'], m2: ['a', 'b'], sel: ['a', 'b', 'c'], len: ['a'], slen: ['a'],
  call: ['*args'], imp: ['*args'], icall: ['fn', '*args'], if: ['c', 'a', 'b'], seq: ['*ss', 'e'], load: ['p'], idx: ['a', 'i'], sidx: ['a', 'i'], closure: ['*caps'], ult: ['a', 'b'], grow: ['a'],
  set: ['e'], gset: ['e'], store: ['p', 'e'], idxset: ['a', 'i', 'e'], expr: ['e'], while: ['c', '*body'], for: ['lo', 'hi', '*body'], ret: ['e'], region: ['*ss'], hset: ['a', 'e'], wgs: ['e'],
  copy: ['d', 's', 'n'], fill: ['d', 'v', 'n'], trap: ['e', 'le'], inl: ['*ss'], brv: ['e'],
};
export { K as KIDS };
export function walk(n, f) {
  if (!n) return; if (f(n) === false) return;
  for (const c of K[n.k] || []) if (c[0] === '*') for (const x of n[c.slice(1)]) walk(x, f); else walk(n[c], f);
}
function mapKids(n, f) {
  for (const c of K[n.k] || []) if (c[0] === '*') { const k = c.slice(1); n[k] = n[k].map(f); } else if (n[c]) n[c] = f(n[c]);
  return n;
}
const rewrite = (n, f) => f(mapKids(n, x => rewrite(x, f)));
export function clone(n) {
  if (!n) return n; const o = { ...n };
  for (const c of K[n.k] || []) if (c[0] === '*') { const k = c.slice(1); o[k] = n[k].map(clone); } else o[c] = clone(n[c]);
  return o;
}
const size = ss => { let s = 0; ss.forEach(x => walk(x, () => { s++; })); return s; };
const walkAll = (ss, f) => ss.forEach(x => walk(x, f));
const count = (ss, p) => { let c = 0; walkAll(ss, x => { if (p(x)) c++; }); return c; };

export class Optimizer {
  constructor(opt) { this.o = { math: true, inline: true, bounds: true, simd: true, ...opt }; this.report = []; this.done = new Map(); }
  note(line, kind, msg) { if (line && !this.report.some(r => r.line === line && r.kind === kind)) this.report.push({ line, kind, msg }); }

  run(roots) {
    const reach = new Set(), go = f => { if (reach.has(f)) return; reach.add(f); walkAll(f.body, n => { if (n.f && (n.k === 'call' || n.k === 'closure' || n.k === 'slot')) go(n.f); }); };
    roots.forEach(go); for (const f of reach) f.body = f.body.map(clone);
    for (const f of reach) if (this.o.math) this.unrecurse(f);
    if (this.o.inline) for (const f of reach) this.inline(f);
    const live = new Set(), go2 = f => { if (live.has(f)) return; live.add(f); walkAll(f.body, n => { if (n.f && (n.k === 'call' || n.k === 'closure' || n.k === 'slot')) go2(n.f); }); };
    roots.forEach(go2); this.live = live; this.effects(live);
    for (const f of live) {
      const user = !f.decl?.prelude;
      f.body = this.loops(f, f.body, user);
      if (this.o.bounds) this.hoist(f, f.body, new Set());
    }
    return live;
  }

  // ---- 1) f(n) = ... f(n-1) ... f(n-2) ... özyinelemesini döngüye çevir
  unrecurse(f) {
    if (f.caps || f.np !== 1 || f.ps[0] !== T.int || f.ret !== T.int || f.decl?.prelude) return;
    const self = n => count([n], x => x.k === 'call' && x.f === f), isN = e => e.k === 'get' && e.l === 0;
    if (count(f.body, x => x.k === 'call' && x.f === f) === 0 || count(f.body, x => x.k === 'set' || x.k === 'for' || x.k === 'while')) return;
    const guards = []; let e = null;
    const go = ss => { // koruma koşullarını topla
      for (const s0 of ss) {
        let s = s0; if (e) return false;
        if (s.k === 'expr') s = s.e; if (s.k === 'seq') { if (!go(s.e ? [...s.ss, { k: 'ret', e: s.e }] : s.ss)) return false; continue; }
        if (s.k === 'if' && s.t === T.void || s.k === 'if' && s.t === T.never) {
          if (self(s.a) === 0 && !self(s.c) && this.ends(s.a)) { guards.push(s.c); if (s.b && !go([s.b])) return false; continue; }
          return false;
        }
        if (s.k === 'ret') { let v = s.e; while (v?.k === 'if' && !self(v.a) && !self(v.c)) { guards.push(v.c); v = v.b; while (v.k === 'seq' && !v.ss.length && v.e) v = v.e; } if (v?.k === 'seq') { if (!go(v.e ? [...v.ss, { k: 'ret', e: v.e }] : v.ss)) return false; continue; } e = v; continue; }
        return false;
      }
      return true;
    };
    if (!go(f.body) || !e || !guards.length) return;
    let T0 = null; const cs = [];
    for (const g of guards) { let ok = true; walk(g, x => { if (x.k === 'bin') { if (isN(x.a) && x.b.k === 'const' && ['<', '<=', '=='].includes(x.o)) { cs.push(x.b.v); return false; } ok = false; } else if (x.k !== 'or') ok = false; }); if (!ok) return; }
    T0 = cs.reduce((a, b) => a > b ? a : b) + 1n; if (T0 < -1000n || T0 > 1000n) return;
    let D = 0, ok = true;
    walk(e, x => {
      if (x.k === 'call' && x.f === f) { const a = x.args[0]; if (a.k === 'bin' && a.o === '-' && isN(a.a) && a.b.k === 'const' && a.b.v >= 1n && a.b.v <= 8n) { D = Math.max(D, Number(a.b.v)); return false; } ok = false; return false; }
      if (x.k === 'const' || isN(x) || x.k === 'if' || (x.k === 'seq' && !x.ss.length) || x.k === 'and' || x.k === 'or' || x.k === 'not') return;
      if (x.k === 'bin') { if ((x.o === '/' || x.o === '%') && !(x.b.k === 'const' && x.b.v > 0n)) ok = false; return; }
      ok = false; return false;
    });
    if (!ok || !D) return;
    const n = I.get(0, T.int), m = f.local(T.int), t = f.local(T.int), v = Array.from({ length: D }, () => f.local(T.int));
    const step = rewrite(clone(e), x => x.k === 'call' && x.f === f ? I.get(v[Number(x.args[0].b?.v ?? 0n) - 1], T.int) : x.k === 'get' && x.l === 0 ? I.get(m, T.int) : x);
    const line = f.decl.line, call = k => ({ k: 'call', t: T.int, f, args: [I.i(T0 - BigInt(k))] });
    f.body = [I.ex({ k: 'if', t: T.void, c: bin('<', n, I.i(T0 + 4n)), a: I.seq(f.body, null, T.never), b: null }),
      ...v.map((l, i) => I.set(l, call(i + 1))),
      { k: 'for', id: newId(), line, l: m, lo: I.i(T0), hi: bin('+', n, I.i(1)), body: [I.set(t, step), ...v.slice(1).map((_, i) => I.set(v[D - 1 - i], I.get(v[D - 2 - i], T.int))), I.set(v[0], I.get(t, T.int))] },
      { k: 'ret', e: I.get(v[0], T.int) }];
    this.note(line, 'özyineleme', `'${f.name}' özyinelemesi döngüye çevrildi: dallanan çağrı ağacı yerine tek geçiş`);
  }
  ends(s) { if (!s) return false; if (s.k === 'ret') return true; if (s.k === 'seq') return s.t === T.never || (s.ss.length > 0 && this.ends(s.ss[s.ss.length - 1])); if (s.k === 'expr') return this.ends(s.e); return s.t === T.never; }

  // ---- 2) satır içi açma; işlev parametresi alan çağrılar (eşlem, süz, sırala...) kapanışsız hale gelir
  inline(f) {
    if (this.done.has(f)) return; this.done.set(f, 'busy');
    f.body = f.body.map(s => rewrite(s, n => {
      if (n.f && (n.k === 'closure' || n.k === 'slot')) { this.inline(n.f); return n; }
      if (n.k !== 'call') return n;
      this.inline(n.f); const g = n.f; if (this.done.get(g) !== 'ok') return n;
      const lam = n.args.some(a => a.k === 'closure'), sz = g.size ??= size(g.body);
      if (sz > (lam ? 700 : 60) || (f.grow || 0) > 20000 || g.noinline) return n;
      f.grow = (f.grow || 0) + sz; return this.expand(f, g, n.args, null);
    }));
    this.done.set(f, 'ok'); f.size = size(f.body);
    if (count(f.body, n => n.k === 'call' && n.f === f)) this.done.set(f, 'rec');
  }
  expand(f, g, args, caps) {
    const pre = [], map = new Map(), asg = new Set(), fnp = new Map();
    walkAll(g.body, x => { if (x.k === 'set' || x.k === 'for') asg.add(x.l); if (x.k === 'region') x.s.forEach(l => asg.add(l)); });
    const plain = args.every(a => !a || a.k === 'closure' || count([a], x => x.k === 'set') === 0);
    args.forEach((a, i) => {
      if (!a) return;
      if (!asg.has(i) && plain && (a.k === 'const' || a.k === 'get')) { map.set(i, a); return; }
      if (a.k === 'closure' && !asg.has(i) && this.done.get(a.f) === 'ok') {
        let only = true; const calls = new Set(); walkAll(g.body, x => { if (x.k === 'icall' && x.fn.k === 'get' && x.fn.l === i) calls.add(x.fn); });
        walkAll(g.body, x => { if (x.k === 'get' && x.l === i && !calls.has(x)) only = false; });
        if (only) { const cs = a.caps.map((c, k) => { const l = f.local(a.f.caps[k].t); pre.push(I.set(l, c)); return I.get(l, a.f.caps[k].t); }); fnp.set(i, { f: a.f, cs }); return; }
      }
      const l = f.local(g.locals[i].t, g.locals[i].name); pre.push(I.set(l, a)); map.set(i, I.get(l, g.locals[i].t));
    });
    if (caps) g.caps.forEach((c, k) => map.set(c.l, caps[k]));
    const loc = l => { let m = map.get(l); if (!m) { m = I.get(f.local(g.locals[l].t, g.locals[l].name), g.locals[l].t); map.set(l, m); } return m; };
    const idm = new Map(), nid = i => { if (!idm.has(i)) idm.set(i, newId()); return idm.get(i); };
    const rets = count(g.body, x => x.k === 'ret'), last = g.body[g.body.length - 1], tail = rets === 1 && last?.k === 'ret', id = newId();
    const inLoop = tail && false; void inLoop;
    const fix = n => {
      if (n.k === 'icall' && n.fn.k === 'get' && fnp.has(n.fn.l)) { const c = fnp.get(n.fn.l); return this.expand(f, c.f, [null, ...n.args.map(fix)], c.cs); }
      if (n.k === 'get') return { ...loc(n.l), t: n.t };
      mapKids(n, fix);
      switch (n.k) {
        case 'set': n.l = loc(n.l).l; break;
        case 'for': n.l = loc(n.l).l; n.id = nid(n.id); break;
        case 'while': case 'inl': n.id = nid(n.id); break;
        case 'brk': case 'cont': case 'brv': n.id = nid(n.id); break;
        case 'region': n.s = n.s.map(l => loc(l).l); break;
        case 'ret': return { k: 'brv', id, e: n.e };
      }
      return n;
    };
    const body = g.body.map(s => fix(clone(s)));
    if (rets === 0) return I.seq([...pre, ...body], null, g.ret === T.void ? T.void : T.never);
    if (tail) { const r = body.pop(); return r.e ? I.seq([...pre, ...body], r.e) : I.seq([...pre, ...body], null, T.void); }
    return I.seq(pre, { k: 'inl', t: g.ret, id, ss: body }, g.ret);
  }

  // ---- 3) döngüler
  loops(f, ss, user) {
    const fixK = x => { for (const c of K[x.k] || []) { const k = c.slice(1); if (c === '*body' || c === '*ss') x[k] = go(x[k]); else if (c[0] === '*') x[k].forEach(y => y && fixK(y)); else if (x[c]) fixK(x[c]); } };
    const go = list => list.flatMap(s => {
      fixK(s);
      if (s.k === 'expr' && s.e.k === 'seq' && !s.e.e) return s.e.ss;
      if (s.k === 'expr' && s.e.k === 'seq' && s.e.e?.t === T.void) return [...s.e.ss, I.ex(s.e.e)];
      if (s.k === 'while') { const r = this.toFor(f, s); if (r) { this.solve(f, r[0], user); return r; } }
      if (s.k === 'for' && !s.noopt) this.solve(f, s, user);
      return [s];
    });
    return go(ss);
  }
  toFor(f, w) { // iken i < n { ...; i += 1 }  ->  her
    const c = w.c, last = w.body[w.body.length - 1];
    if (c.k !== 'bin' || (c.o !== '<' && !(c.o === '<=' && c.b.k === 'const')) || c.a.k !== 'get' || c.a.t !== T.int || w.hasBrk) return null;
    const i = c.a.l; let hi = c.b;
    if (!(last?.k === 'set' && last.l === i && last.e.k === 'bin' && last.e.o === '+' && last.e.a.k === 'get' && last.e.a.l === i && last.e.b.k === 'const' && last.e.b.v === 1n)) return null;
    const body = w.body.slice(0, -1), own = new Set(); walkAll(body, x => { if (x.id && ['while', 'for', 'inl'].includes(x.k)) own.add(x.id); });
    if (count(body, x => (x.k === 'set' && (x.l === i || (hi.k === 'get' && x.l === hi.l))) || ((x.k === 'brk' || x.k === 'cont' || x.k === 'brv') && !own.has(x.id)))) return null;
    if (hi.k !== 'const' && hi.k !== 'get') return null; if (hi.k === 'get' && hi.l === i) return null;
    if (c.o === '<=') hi = bin('+', hi, I.i(1));
    const l = f.local(T.int), nb = body.map(s => rewrite(s, x => x.k === 'get' && x.l === i ? I.get(l, T.int) : x));
    return [{ k: 'for', id: w.id, line: w.line, l, lo: I.get(i, T.int), hi, body: nb }, I.set(i, { k: 'm2', t: T.int, o: 'max', a: I.get(i, T.int), b: clone(hi) })];
  }

  // ---- Matematik motoru: gövdesi Z/2^64 üzerinde polinom güncelleme olan döngüyü matris kuvvetine çevir.
  // Durum = kullanılan tek terimliler (Carleman doğrusallaştırması). i % c ve i / c, c'lerin EKOK'u L ile
  // i = L*q + r açılımıyla çözülür. Tüm hesap halkada kesin olduğu için sonuç, döngünün kendisiyle birebir aynıdır.
  solve(f, n, user) {
    if (!this.o.math) return;
    let L = 1n, bad = false; n.why = null; const own = new Set();
    walkAll(n.body, x => {
      if (x.k === 'for' && x.l !== undefined) own.add(x.l);
      if (x.k === 'bin' && (x.o === '%' || x.o === '/')) { if (x.b.k !== 'const' || x.b.t !== T.int || x.b.v < 1n || x.b.v > 128n) bad = true; else { let a = L, b = x.b.v; while (b) [a, b] = [b, a % b]; L = L / a * x.b.v; if (L > 256n) bad = true; } }
      if (['store', 'idxset', 'hset', 'call', 'icall', 'imp', 'gset', 'gget', 'load', 'idx', 'sidx', 'ret', 'brv', 'brk', 'cont', 'while', 'trap', 'region', 'wgs', 'copy', 'fill', 'inl', 'len', 'closure'].includes(x.k)) bad = true;
    });
    if (bad) { n.why = 'gövdesi yalnızca tam sayı toplama, çıkarma, çarpma ve sabite göre bölme/kalan içermiyor'; return; }
    const M = 1n << 64n, md = v => ((v % M) + M) % M, Q = -1; // Q: blok sayacı değişkeni
    const P = { c: v => new Map(md(v) ? [['', md(v)]] : []), v: l => new Map([[String(l), 1n]]) };
    const add = (a, b, s = 1n) => { const r = new Map(a); for (const [k, v] of b) { const x = md((r.get(k) || 0n) + v * s); x ? r.set(k, x) : r.delete(k); } return r; };
    const mulK = (a, b) => (a && b ? a.split(',').concat(b.split(',')) : (a || b).split(',')).filter(Boolean).map(Number).sort((x, y) => x - y).join(',');
    const mul = (a, b) => { const r = new Map(); if (a.size * b.size > 400) throw 0; for (const [k, v] of a) for (const [j, w] of b) { const m = mulK(k, j), x = md((r.get(m) || 0n) + v * w); x ? r.set(m, x) : r.delete(m); } return r; };
    const cst = p => p.size === 0 ? 0n : p.size === 1 && p.has('') ? BigInt.asIntN(64, p.get('')) : null;
    let steps = 0;
    const iter = (env, r) => { // gövdenin bir adımını simgesel yürüt
      const ev = e => {
        if (++steps > 60000) throw 0;
        switch (e.k) {
          case 'const': if (e.t !== T.int && e.t !== T.bool) throw 0; return P.c(BigInt(e.v));
          case 'get': if (e.t !== T.int) throw 0; if (e.l === n.l) return add(new Map([[String(Q), L]]), P.c(r)); return env.get(e.l) || P.v(e.l);
          case 'seq': e.ss.forEach(st); return e.e ? ev(e.e) : P.c(0n);
          case 'if': return ev(cond(e.c) ? e.a : e.b || I.seq([], null));
          case 'sel': return cond(e.c) ? ev(e.a) : ev(e.b);
          case 'bin': {
            const a = ev(e.a), b = ev(e.b);
            if (e.t === T.bool) { const x = cst(a), y = cst(b); if (x === null || y === null) throw 0; return P.c({ '==': x === y, '!=': x !== y, '<': x < y, '<=': x <= y, '>': x > y, '>=': x >= y }[e.o] ? 1n : 0n); }
            if (e.t !== T.int) throw 0;
            if (e.o === '+') return add(a, b); if (e.o === '-') return add(a, b, -1n); if (e.o === '*') return mul(a, b);
            if (e.o === '<<') { const s = cst(b); if (s === null || s < 0n || s > 63n) throw 0; return mul(a, P.c(1n << s)); }
            if (e.o === '/' || e.o === '%') {
              const c = cst(b), x = cst(a); if (x !== null) return P.c(e.o === '/' ? x / c : x % c);
              const k0 = BigInt.asIntN(64, a.get('') || 0n); // yalnızca i + sabit
              if (a.get(String(Q)) !== L || a.size > 2 || (a.size === 2 && !a.has('')) || k0 < -L || k0 > 1n << 32n) throw 0;
              const m = ((k0 % c) + c) % c; return e.o === '%' ? P.c(m) : add(new Map([[String(Q), L / c]]), P.c((k0 - m) / c));
            }
          }
        }
        throw 0;
      };
      const cond = c => { if (c.k === 'and') return cond(c.a) && cond(c.b); if (c.k === 'or') return cond(c.a) || cond(c.b); if (c.k === 'not') return !cond(c.a); const v = cst(ev(c)); if (v === null) throw 0; return v !== 0n; };
      const st = s => {
        if (s.k === 'set') { if (f.locals[s.l].t !== T.int) throw 0; env.set(s.l, ev(s.e)); }
        else if (s.k === 'expr') ev(s.e);
        else if (s.k === 'for') { const a = cst(ev(s.lo)), b = cst(ev(s.hi)); if (a === null || b === null || b - a > 64n) throw 0; for (let x = a; x < b; x++) { env.set(s.l, P.c(x)); s.body.forEach(st); } }
        else throw 0;
      };
      n.body.forEach(st);
    };
    try {
      const env = new Map(); for (let r = 0n; r < L; r++) iter(env, r);
      const inside = new Map(); walkAll(n.body, x => { if (x.k === 'get' || x.k === 'set' || x.k === 'for') inside.set(x.l, (inside.get(x.l) || 0) + 1); });
      const total = new Map(); walkAll(f.body, x => { if (x.k === 'get' || x.k === 'set' || x.k === 'for') total.set(x.l, (total.get(x.l) || 0) + 1); });
      const outs = [...env.keys()].filter(l => !own.has(l) && !(total.has(l) && total.get(l) === inside.get(l))); if (!outs.length) return;
      const img = l => l === Q ? add(P.v(Q), P.c(1n)) : env.get(l) || P.v(l);
      const mons = outs.map(String), rows = [];
      for (let i = 0; i < mons.length; i++) {
        if (mons.length > 12) { n.why = 'durum uzayı kapanmıyor (terim sayısı 12\'yi aştı)'; return; } const fs = mons[i].split(',').filter(Boolean).map(Number); if (fs.length > 7) { n.why = 'güncelleme doğrusal bir uzayda kapanmıyor (x = x*x gibi derecesi her turda büyüyen terim var)'; return; }
        const p = fs.reduce((a, l) => mul(a, img(l)), P.c(1n)); rows.push(p); for (const k of p.keys()) if (!mons.includes(k)) mons.push(k);
      }
      const N = mons.length; if (N > 12) { n.why = 'durum uzayı kapanmıyor'; return; }
      n.jump = { L, outs, mons: mons.map(m => m.split(',').filter(Boolean).map(Number)), mat: rows.map(p => mons.map(m => p.get(m) || 0n)), Q };
      if (user || n.line) this.note(n.line, 'matematik', `döngü ${N}×${N} matris kuvvetine çevrildi: O(n) yerine O(log n)`);
    } catch (e) { if (e !== 0) throw e; n.why = 'gövdede çözülemeyen bir koşul veya işlem var'; }
  }

  // ---- 4) etki çözümlemesi: hangi işlev hangi tipte diziyi büyütebilir / referans yazabilir
  effects(fs) {
    const one = body => { const r = { res: new Set(), st: new Set(), gs: new Set(), calls: [], all: false }; walkAll(body, x => { if (x.k === 'hset') r.res.add(x.at.key); if (x.k === 'gset') r.gs.add(x.g); if ((x.k === 'store' || x.k === 'idxset' || x.k === 'gset') && isRef(x.t) && !x.init) r.st.add(x.t.key); if (x.k === 'call') r.calls.push(x.f); if (x.k === 'icall') r.all = true; if (x.k === 'imp' && x.name === 'par') r.all = true; }); return r; };
    this.fx = new Map(); for (const f of fs) this.fx.set(f, one(f.body));
    for (let ch = true; ch;) { ch = false; for (const e of this.fx.values()) for (const g of e.calls) { const h = this.fx.get(g); if (!h) continue; if (h.all && !e.all) { e.all = true; ch = true; } for (const k of ['res', 'st', 'gs']) for (const v of h[k]) if (!e[k].has(v)) { e[k].add(v); ch = true; } } }
    this.oneFx = body => { const e = one(body); for (const g of e.calls) { const h = this.fx.get(g); if (!h) { e.all = true; continue; } e.all ||= h.all; h.res.forEach(v => e.res.add(v)); h.st.forEach(v => e.st.add(v)); h.gs.forEach(v => e.gs.add(v)); } return e; };
  }
  // ---- 5) dizi başlığını (adres, boy) döngü dışına al
  hoist(f, ss) {
    const visit = s => walk(s, n => {
      if ((n.k !== 'for' && n.k !== 'while') || n.hoisted) return; n.hoisted = true;
      const all = n.k === 'while' ? [n.c, ...n.body] : n.body, fx = this.oneFx(all), asg = new Set(n.k === 'for' ? [n.l] : []);
      walkAll(all, x => { if (x.k === 'set' || x.k === 'for') asg.add(x.l); });
      n.asg = asg; n.pre = []; if (fx.all) return;
      const inv = e => {
        switch (e.k) {
          case 'const': return true; case 'get': return !asg.has(e.l); case 'gget': return !fx.st.has(e.t.key) && !fx.gs.has(e.g);
          case 'load': return isRef(e.t) && e.off < 1000 && !fx.st.has(e.t.key) && inv(e.p) && e.p.k !== 'cast';
          case 'idx': return isRef(e.t) && !e.nochk && !fx.st.has(e.t.key) && !fx.res.has(e.a.t.key) && inv(e.a) && inv(e.i);
          case 'bin': return e.t === T.int && ['+', '-', '*'].includes(e.o) && inv(e.a) && inv(e.b);
        }
        return false;
      };
      const seen = new Map();
      walkAll(all, x => {
        if (!((x.k === 'idx' || x.k === 'idxset') && !x.nochk || x.k === 'len') || x.d !== undefined || fx.res.has(x.a.t.key) || !inv(x.a)) return;
        const key = ser(x.a); let h = seen.get(key);
        if (!h) { h = { d: f.local(T.i32), n: f.local(T.int), base: clone(x.a) }; seen.set(key, h); n.pre.push(h); }
        x.d = h.d; x.n = h.n;
      });
    });
    ss.forEach(visit);
  }
}
export const ser = e => e.k === 'const' ? 'c' + e.v : e.k === 'get' ? 'l' + e.l : e.k === 'gget' ? 'g' + e.g : e.k === 'load' ? `L${e.off}(${ser(e.p)})` : e.k === 'idx' ? `[${ser(e.a)},${ser(e.i)}]` : e.k === 'bin' ? `(${ser(e.a)}${e.o}${ser(e.b)})` : '?' + Math.random();
export { walkAll, count, size };
