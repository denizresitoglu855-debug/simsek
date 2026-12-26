// Şimşek: sözcük çözümleyici ve ayrıştırıcı
export class SimError extends Error {
  constructor(msg, line, col) { super(msg); this.line = line; this.col = col; }
}

const KW = {
  'işlev': 'fn', fn: 'fn', 'yapı': 'struct', struct: 'struct', 'seçenek': 'enum', enum: 'enum',
  sabit: 'let', let: 'let', 'değişken': 'var', var: 'var', 'eğer': 'if', if: 'if', yoksa: 'else', else: 'else',
  iken: 'while', while: 'while', her: 'for', for: 'for', 'içinde': 'in', in: 'in',
  'döndür': 'return', return: 'return', 'kır': 'break', break: 'break', devam: 'continue', continue: 'continue',
  'eşle': 'match', match: 'match', 'doğru': 'true', true: 'true', 'yanlış': 'false', false: 'false',
};
const WORDOP = { ve: '&&', veya: '||', 'değil': '!' };
// Yalnızca bağlamında anahtar sözcük olanlar (değişken adı olarak da kullanılabilir)
const CTX = { 'bölge': 'region', region: 'region', paralel: 'parallel', parallel: 'parallel', 'hızlı': 'fast', fast: 'fast', 'adım': 'step', step: 'step' };
const OPS = ['<<=', '>>=', '..=', '|>', '=>', '->', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '..',
  '+', '-', '*', '/', '%', '&', '|', '^', '~', '!', '<', '>', '=', '(', ')', '[', ']', '{', '}', ',', ':', ';', '.', '?'];
const ESC = { n: '\n', t: '\t', r: '\r', '0': '\0', '"': '"', "'": "'", '\\': '\\', '{': '{', '}': '}' };
const isId0 = c => /[\p{L}_$]/u.test(c), isId = c => /[\p{L}\p{N}_$]/u.test(c), isD = c => c >= '0' && c <= '9';

export function lex(src, line = 1) {
  const out = [], st = [];
  let i = 0, ls = 0, nl = true;
  const push = (t, v, at) => {
    const top = st[st.length - 1];
    out.push({ t, v, line, col: at - ls + 1, nl: nl && top !== '(' && top !== '[' });
    nl = false;
  };
  while (i < src.length) {
    const c = src[i], at = i;
    if (c === '\n') { nl = true; line++; i++; ls = i; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\uFEFF') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      i += 2;
      while (i < src.length && !(src[i] === '*' && src[i + 1] === '/')) { if (src[i] === '\n') { line++; ls = i + 1; nl = true; } i++; }
      i += 2; continue;
    }
    if (isId0(c)) {
      while (i < src.length && isId(src[i])) i++;
      const w = src.slice(at, i);
      if (Object.hasOwn(WORDOP, w)) push('op', WORDOP[w], at);
      else if (Object.hasOwn(KW, w)) push('kw', KW[w], at);
      else push('id', w, at);
      continue;
    }
    if (isD(c)) {
      if (c === '0' && /[xXbB]/.test(src[i + 1] || '')) {
        i += 2; while (/[0-9a-fA-F_]/.test(src[i] || '')) i++;
        push('int', BigInt(src.slice(at, i).replaceAll('_', '')), at); continue;
      }
      while (isD(src[i]) || src[i] === '_') i++;
      let fl = false;
      if (src[i] === '.' && isD(src[i + 1] || '')) { fl = true; i++; while (isD(src[i]) || src[i] === '_') i++; }
      if (/[eE]/.test(src[i] || '') && /[0-9+-]/.test(src[i + 1] || '')) { fl = true; i += 2; while (isD(src[i])) i++; }
      const s = src.slice(at, i).replaceAll('_', '');
      push(fl ? 'float' : 'int', fl ? Number(s) : BigInt(s), at); continue;
    }
    if (c === "'") {
      let v, k = i + 1;
      if (src[k] === '\\') { v = ESC[src[k + 1]]; k += 2; } else { v = src[k]; k++; }
      if (src[k] !== "'" || v === undefined || v.charCodeAt(0) > 127) throw new SimError("Tek tırnak içinde tek bir ASCII karakter olmalı", line, at - ls + 1);
      i = k + 1; push('chr', v.charCodeAt(0), at); continue;
    }
    if (c === '"') {
      const parts = []; let cur = ''; i++;
      const l0 = line, c0 = at;
      for (;;) {
        if (i >= src.length) throw new SimError('Kapanmamış metin', l0, c0 - ls + 1);
        const d = src[i];
        if (d === '"') { i++; break; }
        if (d === '\\') { const e = ESC[src[i + 1]]; if (e === undefined) throw new SimError('Bilinmeyen kaçış: \\' + src[i + 1], line, i - ls + 1); cur += e; i += 2; continue; }
        if (d === '{') {
          let dep = 1, k = i + 1, q = false;
          for (; k < src.length && dep; k++) {
            if (src[k] === '"') q = !q;
            else if (!q && src[k] === '{') dep++;
            else if (!q && src[k] === '}') dep--;
          }
          if (dep) throw new SimError("Metin içinde kapanmamış '{'", line, i - ls + 1);
          if (cur) parts.push(cur); cur = '';
          parts.push(lex(src.slice(i + 1, k - 1), line));
          i = k; continue;
        }
        if (d === '\n') { line++; ls = i + 1; }
        cur += d; i++;
      }
      if (cur || !parts.length) parts.push(cur);
      push('str', parts, at); continue;
    }
    const op = OPS.find(o => src.startsWith(o, i));
    if (!op) throw new SimError(`Tanınmayan karakter '${c}'`, line, i - ls + 1);
    if (op === ')' || op === ']' || op === '}') st.pop();
    i += op.length; push('op', op, at);
    if (op === '(' || op === '[' || op === '{') st.push(op);
  }
  nl = true; push('eof', null, i);
  return out;
}

const PREC = { '|>': 1, '||': 2, '&&': 3, '==': 4, '!=': 4, '<': 4, '<=': 4, '>': 4, '>=': 4, '|': 5, '^': 6, '&': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10, '**': 12 };
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

export class Parser {
  constructor(toks) { this.k = toks; this.p = 0; }
  get c() { return this.k[this.p]; }
  at(v) { const c = this.c; return (c.t === 'op' || c.t === 'kw') && c.v === v; }
  ctx(w, next) { const c = this.c; if (c.t !== 'id' || CTX[c.v] !== w) return false; const n = this.k[this.p + 1]; return !next || ((n.t === 'op' || n.t === 'kw') && n.v === next); }
  eat(v) { if (this.at(v)) { this.p++; return true; } return false; }
  err(m, t = this.c) { throw new SimError(m, t.line, t.col); }
  need(v) { if (!this.eat(v)) this.err(`'${v}' bekleniyordu, '${this.show()}' geldi`); }
  show(t = this.c) { return t.t === 'eof' ? 'dosya sonu' : t.t === 'str' ? 'metin' : String(t.v); }
  id() { if (this.c.t !== 'id') this.err(`Ad bekleniyordu, '${this.show()}' geldi`); return this.k[this.p++].v; }
  node(k, o) { const c = this.c; return { k, line: c.line, col: c.col, ...o }; }

  program() {
    const o = { fns: [], structs: [], enums: [], top: [], uses: [] };
    while (this.c.t !== 'eof') {
      if (this.eat(';')) continue;
      if (this.c.t === 'id' && ['kullan', 'use'].includes(this.c.v) && this.k[this.p + 1].t === 'str') { this.p++; const c = this.k[this.p++]; o.uses.push({ path: c.v[0], line: c.line, col: c.col }); }
      else if (this.at('fn') && this.k[this.p + 1].t === 'id') o.fns.push(this.fn());
      else if (this.at('struct')) o.structs.push(this.struct());
      else if (this.at('enum')) o.enums.push(this.enum());
      else o.top.push(this.stmt());
    }
    return o;
  }
  tps() { const r = []; if (this.eat('<')) { do r.push(this.id()); while (this.eat(',')); this.need('>'); } return r; }
  fn() {
    const n = this.node('fn'); this.need('fn');
    n.name = this.id();
    if (this.eat('.')) { n.owner = n.name; n.name += '.' + this.id(); }
    n.tps = this.tps(); n.ps = []; this.need('(');
    while (!this.eat(')')) {
      const p = { name: this.id(), line: this.c.line };
      if (this.eat(':')) p.ty = this.type(); else if (n.owner && !n.ps.length) p.self = true; else this.err(`'${p.name}' parametresinin tipi eksik`);
      n.ps.push(p); if (!this.at(')')) this.need(',');
    }
    if (this.eat('->')) n.ret = this.type();
    if (this.eat('=')) { const e = this.expr(); n.body = { ss: [{ k: 'Expr', e, line: e.line }] }; n.short = true; }
    else n.body = this.block();
    return n;
  }
  struct() {
    const n = this.node('struct'); this.need('struct'); n.name = this.id(); n.tps = this.tps(); n.fields = []; this.need('{');
    while (!this.eat('}')) { const name = this.id(); this.need(':'); n.fields.push({ name, ty: this.type() }); this.eat(',') || this.eat(';'); }
    return n;
  }
  enum() {
    const n = this.node('enum'); this.need('enum'); n.name = this.id(); n.tps = this.tps(); n.vars = []; this.need('{');
    while (!this.eat('}')) {
      const v = { name: this.id(), tys: [] };
      if (this.eat('(')) while (!this.eat(')')) { v.tys.push(this.type()); if (!this.at(')')) this.need(','); }
      n.vars.push(v); this.eat(',') || this.eat(';');
    }
    return n;
  }
  type() {
    const n = this.node('n');
    if (this.eat('[')) { n.k = 'a'; n.el = this.type(); this.need(']'); return n; }
    if (this.eat('fn')) {
      n.k = 'f'; n.ps = []; this.need('(');
      while (!this.eat(')')) { n.ps.push(this.type()); if (!this.at(')')) this.need(','); }
      if (this.eat('->')) n.r = this.type();
      return n;
    }
    n.name = this.id(); n.args = [];
    if (this.eat('<')) {
      do n.args.push(this.type()); while (this.eat(','));
      if (this.at('>>')) this.k[this.p] = { ...this.c, v: '>' }; else this.need('>');
    }
    return n;
  }
  block() {
    const n = this.node('Block', { ss: [] }); this.need('{');
    while (!this.eat('}')) { if (this.eat(';')) continue; if (this.c.t === 'eof') this.err("Blok kapanmadı: '}' eksik", n); n.ss.push(this.stmt()); }
    return n;
  }
  stmt() {
    const n = this.node('Let');
    if (this.at('let') || this.at('var')) {
      n.mut = this.at('var'); this.p++; n.name = this.id();
      if (this.eat(':')) n.ty = this.type();
      this.need('='); n.e = this.expr(); return n;
    }
    if (this.eat('while')) { n.k = 'While'; n.c = this.expr(); n.body = this.block(); return n; }
    if (this.ctx('region', '{')) { this.p++; n.k = 'Region'; n.body = this.block(); return n; }
    if (this.ctx('parallel', 'for')) { this.p++; const f = this.stmt(); f.par = true; return f; }
    if (this.ctx('fast', 'for')) { this.p++; const f = this.stmt(); if (f.par) this.err("'hızlı' ve 'paralel' birlikte yazılmaz", f); f.fast = true; return f; }
    if (this.eat('for')) {
      n.k = 'For'; n.names = [this.id()]; if (this.eat(',')) n.names.push(this.id());
      this.need('in'); n.lo = this.expr();
      if (this.at('..') || this.at('..=')) { n.incl = this.c.v === '..='; this.p++; n.hi = this.expr(); if (this.ctx('step')) { this.p++; n.step = this.expr(); } }
      n.body = this.block(); return n;
    }
    const e = this.expr();
    if (this.c.t === 'op' && ASSIGN.has(this.c.v) && !this.c.nl) {
      const o = this.c.v; this.p++;
      if (!['Id', 'Idx', 'Fld'].includes(e.k)) this.err('Buraya atama yapılamaz', e);
      return { ...n, k: 'Assign', o: o.slice(0, -1), tg: e, e: this.expr() };
    }
    return { ...n, k: 'Expr', e };
  }
  expr(min = 0) {
    let a = this.unary();
    for (;;) {
      const c = this.c, p = c.t === 'op' ? PREC[c.v] : undefined;
      if (p === undefined || p < min || (c.nl && !['|>', '&&', '||'].includes(c.v))) return a;
      this.p++;
      const b = this.expr(c.v === '**' ? p : p + 1), pos = { line: c.line, col: c.col };
      if (c.v === '|>') a = b.k === 'Call' ? { ...b, args: [{ e: a }, ...b.args] } : { k: 'Call', f: b, args: [{ e: a }], ...pos };
      else a = { k: 'Bin', o: c.v, a, b, ...pos };
    }
  }
  unary() {
    const n = this.node('Un');
    for (const o of ['-', '!', '~']) if (this.eat(o)) { n.o = o; n.a = this.expr(11); return n; }
    return this.postfix(this.primary());
  }
  postfix(a) {
    for (;;) {
      const n = this.node('');
      if (this.at('(') && !this.c.nl) { this.p++; a = { ...n, k: 'Call', f: a, args: this.args() }; }
      else if (this.at('[') && !this.c.nl) {
        this.p++;
        let lo = this.at('..') ? null : this.expr();
        if (this.eat('..')) { const hi = this.at(']') ? null : this.expr(); this.need(']'); a = { ...n, k: 'Slice', a, lo, hi }; }
        else { this.need(']'); a = { ...n, k: 'Idx', a, i: lo }; }
      }
      else if (this.at('.')) { this.p++; a = { ...n, k: 'Fld', a, name: this.id() }; }
      else if (this.at('?') && !this.c.nl) { this.p++; a = { ...n, k: 'Try', a }; }
      else return a;
    }
  }
  args() {
    const r = [];
    while (!this.eat(')')) {
      const nx = this.k[this.p + 1];
      if (this.c.t === 'id' && nx.t === 'op' && nx.v === ':') { const name = this.id(); this.p++; r.push({ name, e: this.expr() }); }
      else r.push({ e: this.expr() });
      if (!this.at(')')) this.need(',');
    }
    return r;
  }
  primary() {
    const n = this.node(''), c = this.c;
    switch (c.t) {
      case 'int': this.p++; return { ...n, k: 'Int', v: c.v };
      case 'float': this.p++; return { ...n, k: 'Flt', v: c.v };
      case 'chr': this.p++; return { ...n, k: 'Chr', v: c.v };
      case 'str': this.p++; return {
        ...n, k: 'Str', parts: c.v.map(p => {
          if (typeof p === 'string') return p;
          const q = new Parser(p), e = q.expr(); if (q.c.t !== 'eof') q.err('Metin içindeki ifade tek bir ifade olmalı'); return e;
        })
      };
      case 'id': this.p++; return { ...n, k: 'Id', name: c.v };
    }
    if (this.eat('true')) return { ...n, k: 'Bool', v: true };
    if (this.eat('false')) return { ...n, k: 'Bool', v: false };
    if (this.eat('(')) { const e = this.expr(); this.need(')'); return e; }
    if (this.eat('[')) {
      if (this.eat(']')) return { ...n, k: 'Arr', els: [] };
      const e = this.expr();
      if (this.eat(';')) { const m = this.expr(); this.need(']'); return { ...n, k: 'Fill', v: e, n: m }; }
      const els = [e]; while (this.eat(',')) { if (this.at(']')) break; els.push(this.expr()); }
      this.need(']'); return { ...n, k: 'Arr', els };
    }
    if (this.at('{')) return this.block();
    if (this.at('|') || this.at('||')) {
      const ps = [];
      if (!this.eat('||')) { this.p++; while (!this.eat('|')) { const p = { name: this.id() }; if (this.eat(':')) p.ty = this.type(); ps.push(p); if (!this.at('|')) this.need(','); } }
      const e = this.expr(); return { ...n, k: 'Lam', ps, body: e };
    }
    if (this.eat('if')) {
      const cnd = this.expr(), a = this.block(); let b = null;
      if (this.eat('else')) b = this.at('if') ? { ...this.node('Block'), ss: [{ k: 'Expr', line: this.c.line, e: this.primary() }] } : this.block();
      return { ...n, k: 'If', c: cnd, a, b };
    }
    if (this.eat('match')) {
      const e = this.expr(), arms = []; this.need('{');
      while (!this.eat('}')) {
        const pats = [this.pat()]; while (this.eat('|')) pats.push(this.pat());
        const g = this.eat('if') ? this.expr() : null;
        this.need('=>'); const st = this.stmt();
        arms.push({ pats, g, line: st.line, e: st.k === 'Expr' ? st.e : { k: 'Block', line: st.line, ss: [st] } }); this.eat(',') || this.eat(';');
      }
      return { ...n, k: 'Match', e, arms };
    }
    if (this.eat('return')) return { ...n, k: 'Ret', e: this.c.nl || this.at('}') || this.at(',') || this.at(';') ? null : this.expr() };
    if (this.eat('break')) return { ...n, k: 'Brk' };
    if (this.eat('continue')) return { ...n, k: 'Cont' };
    this.err(`Beklenmeyen '${this.show()}'`);
  }
  pat() {
    const n = this.node('P');
    if (this.c.t === 'id') {
      let name = this.id(); if (this.eat('.')) name = this.id();
      if (name === '_') return { ...n, k: 'Any' };
      if (this.eat('(')) { const ps = []; while (!this.eat(')')) { ps.push(this.pat()); if (!this.at(')')) this.need(','); } return { ...n, k: 'PV', name, ps }; }
      return { ...n, k: 'PN', name };
    }
    const lit = () => { const neg = this.eat('-'), e = this.primary(); if (!['Int', 'Flt', 'Str', 'Bool', 'Chr'].includes(e.k)) this.err('Kalıpta sabit bir değer olmalı', e); return neg ? { k: 'Un', o: '-', a: e, line: e.line } : e; };
    const a = lit();
    if (this.at('..') || this.at('..=')) { const incl = this.c.v === '..='; this.p++; return { ...n, k: 'PR', a, b: lit(), incl }; }
    return { ...n, k: 'PL', e: a };
  }
}
export const parse = (src, line) => new Parser(lex(src, line)).program();
