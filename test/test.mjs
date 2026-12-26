// Şimşek testleri: birim testleri + rastgele programlarla karşılaştırmalı sınama
import { runSync, compile, SimError } from '../src/index.mjs';
// Kullanim: node test/test.mjs [sinama sayisi] [parca no]. Birim testleri yalnizca 0. parcada calisir.
const N = Number(process.argv[2] || 200), SH = Number(process.argv[3] || 0);
let ok = 0, bad = 0;
const run = (src, opt) => { const o = []; try { const r = runSync(src, opt, { print: s => o.push(s) }); return { out: o.join('\n'), report: r.report }; } catch (e) { if (e instanceof SimError) return { out: o.join('\n'), err: e.message, line: e.line }; throw Object.assign(e, { src }); } };
const MODES = [{}, { math: false }, { simd: false }, { bounds: false, simd: false }, { inline: false }, { math: false, simd: false, bounds: false, inline: false }];
const fail = (name, m, src) => { bad++; if (bad < 4) console.log(`✗ ${name}\n${m}\n--- kaynak\n${src}\n`); };
const cut = s => { const l = String(s).split('\n'); return l.length > 14 ? l.slice(0, 14).join('\n') + '\n...' : s; };
let unit = true;
const eq = (name, src, want) => { if (unit && SH) return; for (const o of MODES) { let r; try { r = run(src, o); } catch (e) { return fail(name, `mod ${JSON.stringify(o)}: ${e.message}`, src); } if (r.err || r.out !== want) return fail(name, `mod ${JSON.stringify(o)}\nbeklenen: ${cut(want)}\nbulunan:  ${cut(r.out)} ${r.err ? '[' + r.err + ']' : ''}`, src); } ok++; };
const er = (name, src, re, line) => { if (unit && SH) return; for (const o of MODES) { let r; try { r = run(src, o); } catch (e) { return fail(name, `mod ${JSON.stringify(o)}: ${e.stack}`, src); } if (!r.err || !re.test(r.err) || (line && r.line !== line)) return fail(name, `mod ${JSON.stringify(o)} hata bekleniyordu ${re} satır ${line}, bulunan: ${r.err} satır ${r.line} | ${r.out}`, src); } ok++; };

// ---- dil özellikleri
eq('tamsayı', 'yaz(7/2, -7/2, 7%3, -7%3, 2**62, 9223372036854775807 + 1)', '3 -3 1 -1 4611686018427387904 -9223372036854775808');
eq('float', 'sabit x: float = 3\nyaz(x / 2, 0.1 + 0.2, float(7) * 1.5, int(2.9), 1.0 / 3)', '1.5 0.30000000000000004 10.5 2 0.3333333333333333');
eq('kısa devre', 'işlev f(x: int) -> bool { yaz("f", x); x > 0 }\nyaz(f(0) && f(1), f(1) || f(2))', 'f 0\nf 1\nyanlış doğru');
eq('eğer ifadesi', 'sabit x = 5\nsabit y = eğer x > 3 { "büyük" } yoksa eğer x > 1 { "orta" } yoksa { "küçük" }\nyaz(y)', 'büyük');
eq('kır devam', 'değişken t = 0\nher i içinde 0..100 { eğer i % 2 == 0 { devam }; eğer i > 10 { kır }; t += i }\nyaz(t)', '25');
eq('iken', 'değişken i = 0\ndeğişken t = 0\niken i <= 10 { t += i * i; i += 1 }\nyaz(i, t)', '11 385');
eq('iç içe enum', `seçenek İfade { Sayı(int), Topla(İfade, İfade), Çarp(İfade, İfade), Eksi(İfade) }
işlev değer(e: İfade) -> int = eşle e { Sayı(n) => n, Topla(a, b) => değer(a) + değer(b), Çarp(Sayı(0), _) | Çarp(_, Sayı(0)) => 0, Çarp(a, b) => değer(a) * değer(b), Eksi(a) => -değer(a) }
sabit e = Topla(Sayı(2), Çarp(Sayı(3), Eksi(Sayı(4))))
yaz(değer(e), e, e == Topla(Sayı(2), Çarp(Sayı(3), Eksi(Sayı(4)))), değer(Çarp(Sayı(0), Sayı(5))))`.replace('işlev değer(e: İfade) -> int =', 'işlev değer(e: İfade) -> int ='), '-10 Topla(Sayı(2), Çarp(Sayı(3), Eksi(Sayı(4)))) doğru 0');
eq('koruma', 'işlev f(n: int) -> str = eşle n { x eğer x < 0 => "eksi {x}", 0 => "sıfır", 1 | 2 => "az", 3..10 => "orta", _ => "çok" }\nyaz(f(-5), f(0), f(2), f(9), f(10))', 'eksi -5 sıfır az orta çok');
eq('generic yığın', `yapı Yığın<T> { d: [T] }
işlev Yığın.koy<T>(ben, x: T) { ben.d.ekle(x) }
işlev Yığın.al<T>(ben) -> Belki<T> { eğer ben.d.boy == 0 { döndür Yok }; Var(ben.d.çıkar()) }
sabit y: Yığın<str> = Yığın([])
y.koy("a"); y.koy("b")
yaz(y.al(), y.al(), y.al())`, 'Var("b") Var("a") Yok');
eq('closure', 'işlev ekleyici(n: int) -> fn(int) -> int { |x: int| x + n }\nsabit f = ekleyici(10)\nsabit g = ekleyici(20)\nyaz(f(1), g(1), [f, g].eşlem(|h| h(5)))', '11 21 [15, 25]');
eq('İngilizce', 'struct P { x: int }\nfn dbl(p: P) -> int { return p.x * 2 }\nlet a = [P(1), P(2)]\nfor p in a { print(dbl(p)) }\nprint(a.map(|p| p.x).sum(), max(3, 4), sqrt(16.0))', '2\n4\n3 4 4.0');
eq('sözlük', `sabit m: Sözlük<int, int> = Sözlük.yeni()
her i içinde 0..1000 { m[i * 7] = i }
her i içinde 0..1000 { eğer i % 3 != 0 { m.sil(i * 7) } }
değişken t = 0
her k, v içinde m { t += v; iddia(k == v * 7) }
yaz(m.boy, t, m.bul(21), m.bul(7), m.var_mı(42))`, '334 166833 Var(3) Yok doğru');
eq('yapı anahtar', 'yapı K { a: int, b: str }\nsabit m: Sözlük<K, float> = Sözlük.yeni()\nm[K(1, "x")] = 1.5\nm[K(1, "x")] += 1.0\nyaz(m[K(1, "x")], m.boy, m)', '2.5 1 {K(a: 1, b: "x"): 2.5}');
eq('metin', 'sabit s = "  Merhaba Dünya  "\nyaz(s.kırp(), s.kırp().boy, "a,b,,c".böl(","), "aXbX".değiştir("X", "--"), "abc"[1..3], "abc".büyükHarf(), "x".tekrar(3), "7".solDoldur(3))', 'Merhaba Dünya 14 ["a", "b", "", "c"] a--b-- bc ABC xxx   7');
eq('2b dizi', 'sabit m = [[0; 3]; 2]\nm[0][1] = 5\nm[1][2] += 7\nyaz(m, m[0].boy)', '[[0, 5, 0], [0, 0, 7]] 3');
eq('i32 byte f32', 'sabit a: [i32] = [1, 2, 3]\na[0] = i32(2147483647)\na[0] += 1\nsabit b: [byte] = [250; 3]\nb[1] += 10\nsabit f: [f32] = [0.1, 0.2]\nyaz(a, b, f.topla())', '[-2147483648, 2, 3] [250, 4, 250] 0.30000001192092896');
eq('global', 'değişken say = 0\nsabit LİMİT = 5\nişlev art() { say += LİMİT }\nart(); art()\nyaz(say)', '10');
eq('? işleci', 'işlev iki(s: str) -> Belki<int> { sabit x = tamOku(s)?; Var(x * 2) }\nyaz(iki("21"), iki("x"))', 'Var(42) Yok');
eq('boru', 'işlev kare(x: int) -> int = x * x\nyaz(5 |> kare |> |x: int| x + 1)', '26');
eq('adım', 'sabit r: [int] = []\nher i içinde 0..=10 adım 5 { r.ekle(i) }\nher i içinde 5..=1 adım -2 { r.ekle(i) }\nyaz(r)', '[0, 5, 10, 5, 3, 1]');
eq('sıralama', `yapı K { ad: str, yaş: int }
sabit a = [K("c", 30), K("a", 25), K("b", 30), K("d", 20)]
a.sıralaGöre(|x, y| x.yaş < y.yaş)
yaz(a.eşlem(|k| k.ad).birleştir(""))
sabit r = Rastgele(12345)
sabit b = aralık(0, 5000).eşlem(|_i| r.aralık(0, 1000))
sabit t0 = b.topla(); b.sırala()
değişken iyi = b.topla() == t0
her i içinde 1..b.boy { eğer b[i - 1] > b[i] { iyi = yanlış } }
yaz(iyi)`, 'dacb\ndoğru');
eq('bölge', `değişken t = 0
sabit dış: [int] = [0; 10]
her i içinde 0..20000 { bölge { sabit g = [i; 1000]; t += g[999]; dış[i % 10] = g[5]; eğer i % 7 == 0 { devam } } }
yaz(t, dış[3])`, '199990000 19993');
eq('fact', 'işlev f(n: int) -> int { eğer n <= 1 { 1 } yoksa { n * f(n - 1) } }\nyaz(f(5), f(20), f(25))', `120 2432902008176640000 ${BigInt.asIntN(64, Array.from({ length: 25 }, (_, i) => BigInt(i + 1)).reduce((a, b) => a * b))}`);
eq('tribonacci', 'işlev t(n: int) -> int { eğer n == 0 { döndür 0 }; eğer n <= 2 { döndür 1 }; döndür t(n-1) + t(n-2) + t(n-3) }\nyaz(t(3), t(10), t(25))', '2 149 1389537');
eq('paralel sıralı', 'değişken t = 0\nsabit a = [0; 1000]\nparalel her i içinde 0..1000 { a[i] = i * i; t += i }\nyaz(t, a[999])', '499500 998001');
eq('gölge', 'sabit x = 1\n{ sabit x = 2; yaz(x) }\nyaz(x)', '2\n1');
eq('derin kapanış', 'sabit k = 3\nsabit a = [1,2,3].eşlem(|x| [10,20].eşlem(|y| x * y + k))\nyaz(a)', '[[13, 23], [23, 43], [33, 63]]');
// ---- Jetpost konuşmasından gelen testler (ChatGPT ve Claude)
eq('GPT A: x = x*x', 'değişken x = 2\nher i içinde 0..3 { x = x * x }\nyaz(x)', '256');
eq('GPT B: taşma', 'sabit x = 9223372036854775807\ndeğişken y = x\ny += 1\nyaz(x + 1, y)', '-9223372036854775808 -9223372036854775808');
er('GPT C: bölge dışına kaçış', 'değişken kayıt = ""\nbölge { sabit değer = "mer" + "haba"; kayıt = değer }\nyaz(kayıt)', /kaçamaz/, 2);
eq('Claude: atama sırası', 'değişken a = 0\ndeğişken b = 1\nher _i içinde 0..10 { a = b; b = a + b }\nyaz(b)\na = 0; b = 1\nher _i içinde 0..1000 { a = b; b = a + b }\nyaz(b)', '1024\n0');
eq('Claude A: taşan kare toplamı', 'değişken s = 0\ndeğişken i = 0\niken i < 5000000 { s += i * i; i += 1 }\nyaz(s)', '4773166019248396768');
eq('Claude B: x = x*x', 'değişken x = 3\nher _i içinde 0..10 { x = x * x }\nyaz(x)', '-7087363323575676927');
er('Claude C: kapanışla kaçış', 'işlev f() -> fn() -> int { bölge { sabit a = [1, 2, 3]; döndür || a[0] } }\nyaz(f()())', /Bölge içinden/, 1);
er('Claude C2: kapanışla kaçış', 'değişken g = || 0\nbölge { sabit a = [1, 2, 3]; g = || a[0] }', /kaçamaz/, 2);
er('Sonuç yok sayılamaz', 'işlev f() -> Sonuç<int, str> { Hata("x") }\nf()', /yok sayılamaz/, 2);
{ const strict = (src, re) => { const r = run(src, {}); if (re ? re.test(r.err || '') && r.line : !r.err) ok++; else fail('hızlı sözü', `${r.err} satır ${r.line}`, src); };
  if (!SH) { strict('değişken x = 3\nhızlı her _i içinde 0..10 { x = x * x }\nyaz(x)', /sözü tutulamadı: güncelleme/); strict('değişken x = 3\nhızlı her i içinde 0..10 { x = x * 5 + i }\nyaz(x)'); strict('sabit a = [1.5; 100]\ndeğişken t = 0.0\nhızlı her x içinde a { t += x * x }\nyaz(t)'); strict('sabit a = [1.5; 100]\ndeğişken t = 0.0\nhızlı her x içinde a { eğer x > 1.0 { t += x } }\nyaz(t)', /SIMD için uygun değil/); } }
eq('Claude: negatif tur', 'işlev f(n: int) -> int { değişken s = 0; değişken i = 0; her _i içinde 0..n { s += i; i += 1 }; s }\nyaz(f(-5), f(0), f(1), f(1000))', '0 0 0 499500');
eq('Claude: Collatz', 'değişken x = 27\nher _i içinde 0..111 { eğer x % 2 == 0 { x = x / 2 } yoksa { x = 3 * x + 1 } }\nyaz(x)', '1');
if (!SH) { const r = run('değişken x = 1\nhızlı her _i içinde 0..1000000000000000000 { x = x * 6364136223846793005 + 1 }\nyaz(x)', {}); if (r.out === '3033462838394617857') ok++; else fail('Claude: LCG 10^18', r.out + r.err, ''); }
// ---- bölge kaçış analizi (ChatGPT'nin önerisi: köken etiketi + işlev özeti)
{ const Y = 'yapı Kutu { ad: str, d: [int] }\nişlev koy(k: Kutu, s: str) { k.ad = s }\nişlev dolaylı(k: Kutu, s: str) { koy(k, s + "!") }\nişlev kimlik<T>(x: T) -> T = x\nsabit k = Kutu("a", [1])\n';
  er('GPT: dolaylı bölge kaçışı', 'yapı Box { item: [int] }\nişlev store(dst: Box, src: [int]) { dst.item = src }\nişlev make() -> Box {\n  sabit box = Box([])\n  bölge {\n    sabit value = [1, 2, 3]\n    store(box, value)\n  }\n  box\n}\nyaz(make())', /'store' çağrısı/, 7);
  er('kaçış: iki kat işlev', Y + 'bölge {\n dolaylı(k, "x") }', /'dolaylı' çağrısı/, 7); er('kaçış: alan', Y + 'bölge {\n k.ad = "x" + k.ad }', /yazılamaz/, 7); er('kaçış: kimlik', Y + 'bölge {\n k.ad = kimlik("i" + "ç") }', /yazılamaz/, 7);
  er('kaçış: iç içe', Y + 'bölge { sabit s = "b" + "c"\n bölge {\n k.ad = s } }', /yazılamaz/, 8); er('kaçış: genel', 'değişken g = "a"\nişlev yazg(s: str) { g = s }\nbölge {\n yazg("x" + g) }', /kaçamaz/, 4);
  er('kaçış: sözlük', 'sabit m: Sözlük<str, int> = Sözlük.yeni()\nbölge {\n m["a"] = 1 }', /büyütebilir/, 3); er('kaçış: kapanış içi', 'sabit a: [str] = ["x"]\nbölge {\n [1, 2].herBiri(|i| { a[0] = "n{i}" }) }', /'herBiri' çağrısı/, 3);
  er('kaçış: paralel', 'sabit a: [str] = ["x"; 10]\nbölge {\n paralel her i içinde 0..10 { a[i] = "n{i}" } }', /yazılamaz/, 3); er('kaçış: kaptan okunan', 'değişken en = ""\nbölge { sabit a = ["x" + "y"]\n en = a[0] }', /kaçamaz/, 3);
  er('kaçış: alandan okunan', Y + 'değişken en = ""\nbölge { sabit b = Kutu("x" + "y", [])\n en = b.ad }', /kaçamaz/, 8);
  er('kaçış: çalışırken', Y + 'bölge { sabit a = ["i" + "ç"]\n k.ad = a[0] }', /yazılamaz/, 7); er('kaçış: dönüş', 'işlev f(a: str) -> str {\n bölge {\n döndür a + "!" }\n}\nyaz(f("x"))', /Bölge içinden/, 3);
  eq('bölge: dıştan dışa', Y + 'sabit m = Kutu("m", [7])\nbölge { koy(k, m.ad); k.d = m.d }\nyaz(k)', 'Kutu(ad: "m", d: [7])'); eq('bölge: içte serbest', Y + 'bölge { sabit b = Kutu("a", [1]); koy(b, "b" + "c"); dolaylı(b, "z"); b.d.ekle(5); yaz(b) }', 'Kutu(ad: "z!", d: [1, 5])');
  eq('bölge: dış değeri seç', 'sabit a = ["elma", "armut", "kiraz"]\ndeğişken en = ""\nbölge { her s içinde a { eğer s.boy > en.boy { en = s } } }\nyaz(en)', 'armut'); eq('bölge: dış değer döndür', 'işlev f(a: [str]) -> str { bölge { sabit t = a.eşlem(|s| s.boy); her i, n içinde t { eğer n > 3 { döndür a[i] } } }; "yok" }\nyaz(f(["ab", "abcd"]))', 'abcd');
  eq('bölge: içinden döndür', 'işlev f() -> int { bölge { sabit t = [4, 5]; döndür t[1] } }\nyaz(f())', '5'); eq('bölge: özyineleme', Y + 'işlev r(k: Kutu, n: int) { eğer n == 0 { döndür }; bölge { sabit y = Kutu("n{n}", [n]); r(y, n - 1); eğer y.d[0] != n { panik("bozuldu") } } }\nr(k, 50)\nyaz("tamam")', 'tamam');
  eq('bölge: kopyadan dışa', Y + 'sabit d = ["dış"]\nbölge { sabit a = d.kopya()\n k.ad = a[0] }\nyaz(k.ad)', 'dış'); }
// ---- hatalar
er('sınır', 'sabit a = [1,2,3]\nsabit i = a.boy\nyaz(a[i])', /İndis sınır dışında: 3 \(boy 3\)/, 3);
er('sınır döngü', 'sabit a = [0; 10]\nher i içinde 0..11 {\n  a[i] = i\n}', /İndis sınır dışında: 10 \(boy 10\)/, 3);
er('sınır eksi', 'sabit a = [0; 100]\ndeğişken t = 0\nher i içinde 0..100 {\n t += a[i - 1]\n}\nyaz(t)', /İndis sınır dışında: -1/, 4);
er('dış sınır', 'sabit m = [[1.0; 4]; 4]\ndeğişken t = 0.0\nher i içinde 0..5 { her j içinde 0..4 { t += m[i][j] } }\nyaz(t)', /İndis sınır dışında/);
er('sıfıra bölme', 'sabit a = [0]\nyaz(5 / a[0])', /Sıfıra bölme/);
er('tip', 'sabit x = 1 + "a"', /Tipler karışık: int \+ str/, 1); er('tip2', 'sabit x = 1.5\nyaz(x + [1][0])', /float\(\.\.\.\)/, 2);
er('sabit', 'sabit x = 1\nx = 2', /'x' sabit/, 2); er('eksik kol', 'seçenek R { A, B, C }\nsabit r = R.A\neşle r { A => yaz(1), B => yaz(2) }', /Eksik kollar: C/, 3);
er('bölge kaçış', 'değişken a = [1]\nbölge { a = [2] }', /kaçamaz/, 2); er('bölge kaçış 2', 'yapı D { s: [int] }\nsabit d = D([1])\nişlev f(d: D) { d.s = [1,2,3] }\nbölge { f(d) }', /'f' çağrısı, bölgede oluşturulan/, 4);
er('bölge büyüme', 'sabit a: [int] = []\nbölge { her i içinde 0..100 { a.ekle(i) } }', /'ekle' bölge dışındaki diziyi/, 2); er('tanımsız', 'yaz(yokki)', /'yokki' tanımlı değil/, 1); er('dönüş', 'işlev f(x: int) -> int { eğer x > 0 { döndür 1 } }', /her yolda/);
er('sonsuz özyineleme', 'işlev f(x: int) -> int { döndür f(x + 1) + 1 }\nyaz(f(0))', /Yığın taştı/); er('anahtar yok', 'sabit m: Sözlük<str,int> = Sözlük.yeni()\nyaz(m["a"])', /Sözlükte anahtar yok: a/);

// ---- rastgele sınama
unit = false;
let seed = 20261226 + SH * 7919; const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return Math.floor(seed / 4294967296 * n); }, pick = a => a[rnd(a.length)];
const w = v => BigInt.asIntN(64, v);
// (a) matematik motoru: rastgele tamsayı döngüleri, BigInt yorumlayıcı ile karşılaştır
let jumps = 0;
for (let t = 0; t < N; t++) {
  const vars = ['a', 'b', 'c'].slice(0, 1 + rnd(3)), mods = [2, 3, 4, 5, 6, 7, 8];
  const E = d => d <= 0 || rnd(3) === 0 ? pick([() => ({ s: String(rnd(20) - 6 < 0 ? `(${rnd(20) - 26})` : rnd(20)), k: 0 }), () => { const v = pick([...vars, 'i']); return { s: v }; }])() : pick([() => ({ s: `(${E(d - 1).s} ${pick(['+', '-', '+', '*'])} ${E(d - 1).s})` }), () => ({ s: `(i ${pick(['%', '/'])} ${pick(mods)})` }), () => ({ s: `((i + ${rnd(9)}) ${pick(['%', '/'])} ${pick(mods)})` }), () => ({ s: `((i - ${rnd(5)}) % ${pick(mods)})` })])();
  const lin = () => pick([() => `${pick(vars)} + ${E(1).s}`, () => `${pick(vars)} * ${rnd(9) + 1} + ${E(2).s}`, () => E(2).s])();
  const S = d => { const v = pick(vars); return d > 0 && rnd(3) === 0 ? `eğer i % ${pick(mods)} ${pick(['==', '!=', '<'])} ${rnd(4)} { ${S(d - 1)} }${rnd(2) ? ` yoksa { ${S(d - 1)} }` : ''}` : rnd(3) ? `${v} += ${E(2).s}` : `${v} = ${lin()}`; };
  const body = Array.from({ length: 1 + rnd(3) }, () => S(2)), lo = rnd(5) === 0 ? -rnd(40) : rnd(30), hi = lo + rnd(4000), init = vars.map(() => rnd(100) - 50);
  const wh = rnd(4) === 0, ds = vars.map((v, i) => `değişken ${v} = ${init[i]}`).join('\n');
  const src = wh ? `${ds}\ndeğişken i = ${lo}\nsabit son = ${hi}\niken i < son { ${body.join('; ')}; i += 1 }\nyaz(${vars.join(', ')}, i)` : `${ds}\nher i içinde ${lo}..${hi} { ${body.join('; ')} }\nyaz(${vars.join(', ')})`;
  // bağımsız referans: aynı gövde JavaScript BigInt ile
  const js = body.join('; ').replace(/eğer (.*?) \{/g, 'if ($1) {').replaceAll('yoksa', 'else').replace(/([abc]) \+= ([^;{}]+?)(?=$|;| \})/g, '$1 = W($1 + ($2))').replace(/([abc]) = (?!W\()([^;{}]+?)(?=$|;| \})/g, '$1 = W($2)').replace(/\b(\d+)\b/g, '$1n');
  const ref = new Function('W', `let ${vars.map((v, i) => `${v} = ${init[i]}n`).join(', ')}; let i; for (i = ${lo}n; i < ${hi}n; i++) { ${js} } return [${vars.join(',')}${wh ? `, ${Math.max(lo, hi)}n` : ''}].map(W).join(' ');`)(w);
  const r = run(src, {}); if (r.report?.some(x => x.kind === 'matematik')) jumps++; eq(`matematik #${t}`, src, ref);
}
console.log(`matematik motoru ${N} rastgele döngünün ${jumps} tanesini O(log n) yaptı`);
// (b) SIMD + sınır sürümleme: rastgele dizi döngüleri; JS ile karşılaştır
let simd = 0;
for (let t = 0; t < N; t++) {
  const fl = rnd(2), ty = fl ? 'float' : 'int', n = rnd(70), nm = ['p', 'q', 'r'], off = () => rnd(3) ? 0 : rnd(4), ix = () => { const o = off(); return o ? `i + ${o}` : 'i'; };
  const E = d => d <= 0 || rnd(3) === 0 ? pick([() => `${pick(nm)}[${ix()}]`, () => fl ? `#${rnd(9)}.5` : `#${rnd(9)}`, () => 'k'])() : `(${E(d - 1)} ${pick(['+', '-', '*'])} ${E(d - 1)})`;
  const st = () => rnd(3) ? `${pick(nm)}[${ix()}] = ${E(2)}` : fl ? `${pick(nm)}[i] = ${E(1)} * #0.5` : `t += ${E(2)}`, body = Array.from({ length: 1 + rnd(2) }, st), hi = Math.max(0, n - rnd(4)), z = fl ? '0.0' : '0', same = rnd(5) === 0;
  const src = `sabit p: [${ty}] = [${z}; ${n}]\nsabit q0: [${ty}] = [${z}; ${n}]\nsabit r: [${ty}] = [${z}; ${n}]\nsabit q = ${same ? 'p' : 'q0'}\nher i içinde 0..${n} { p[i] = ${ty}(i * 3 % 7); q[i] = ${ty}(i * 5 % 11); r[i] = ${ty}(i) }\nsabit k: ${ty} = 3\ndeğişken t: ${ty} = 0\nher i içinde 0..${hi} { ${body.join('; ').replaceAll('#', '')} }\nyaz(t); her i içinde 0..${n} { yaz(p[i], q[i], r[i]) }`;
  const W = fl ? x => x : w, L = x => fl ? Number(x) : BigInt(x), out = []; let err = null;
  { const p = Array.from({ length: n }, (_, i) => L(i * 3 % 7)), q = same ? p : [], r = Array.from({ length: n }, (_, i) => L(i)); for (let i = 0; i < n; i++) { if (same) p[i] = L(i * 5 % 11); else q[i] = L(i * 5 % 11); }
    const A = { p, q, r }, js = body.map(s => { let u = s.replace(/([pqr])\[([^\]]+)\]/g, 'G("$1",$2)'); u = /^t/.test(u) ? u.replace(/^t \+= (.*)$/, 't = W(t + ($1))') : u.replace(/^G\("(.)",([^)]*)\) = (.*)$/, 'S("$1",$2,W($3))'); return u.replace(/#([\d.]+)/g, fl ? '$1' : '$1n'); }).join(';');
    const chk = (a, i) => { if (i < 0 || i >= n) throw new RangeError(i); };
    try { const t0 = new Function('G', 'S', 'W', 'hi', 'k', 'z', `let t = z; for (let i = 0; i < hi; i++) { ${js} } return t;`)((a, i) => { chk(a, i); return A[a][i]; }, (a, i, v) => { chk(a, i); A[a][i] = v; }, W, hi, L(3), L(0)); const f = v => fl ? Number.isInteger(v) && Math.abs(v) < 1e21 ? v.toFixed(1) : String(v).replace('Infinity', 'sonsuz').replace('NaN', 'sayıdeğil') : String(v); out.push(f(t0)); for (let i = 0; i < n; i++) out.push(`${f(p[i])} ${f(q[i])} ${f(r[i])}`); } catch (e) { if (!(e instanceof RangeError)) throw e; err = e; } }
  if (run(src, {}).report?.some(x => x.kind === 'simd' && x.line === 8)) simd++;
  if (err) er(`dizi #${t}`, src, /İndis sınır dışında/); else eq(`dizi #${t}`, src, out.join('\n'));
}
console.log(`${N} rastgele dizi döngüsünün ${simd} tanesi SIMD ile işlendi`);
// (c) bölgeler: rastgele programlar. Doğru cevap, aynı programın bölgeleri silinmiş hâlinden gelir.
// Kabul edilen program ya aynı çıktıyı verir ya da çalışma anı bölge denetimine takılır; başka her sonuç hatadır.
const say = { kabul: 0, derleme: 0, calisma: 0 };
for (let t = 0; t < N * 4; t++) {
  const düz = t % 3 === 0; let ad = 0, derin = 0, rd = 0;
  const HEAD = `yapı Kutu { ad: str, d: [int] }
yapı Raf { k: Kutu, ic: [str] }
işlev koy(k: Kutu, s: str) { k.ad = s }
işlev koyD(k: Kutu, d: [int]) { k.d = d }
işlev tak(r: Raf, k: Kutu) { r.k = k }
işlev yeniK(s: str) -> Kutu = Kutu(s, [3, 4])
işlev kimlik<T>(x: T) -> T = x
işlev ünlem(s: str) -> str = s + "!"
işlev seç(a: [str], n: int) -> str { bölge { sabit t = a.eşlem(|s| s + "?"); eğer t[0].boy > n { döndür a[0] } }; a[a.boy - 1] }
işlev çöp() { bölge { sabit a = [7777777777777; 400]; sabit b = ["çöp{a[3]}"; 9]; eğer b[2].boy < 3 { yaz("?") } } }
`;
  let taze = true; // yanlışsa ifade yeni değer üretmez, yalnızca var olanları okur
  const X = (sc, ty) => { // ty türünde rastgele ifade
    if (!taze) { const g = (t, f) => sc.filter(v => v.ty === t).map(v => () => f(v.n)), b = [...g(ty, n => n), ...g(ty, n => `kimlik(${n})`)]; if (ty === 'S') b.push(...g('K', n => n + '.ad'), ...g('A', n => n + '[0]'), ...g('A', n => `seç(${n}, 3)`), ...g('R', n => n + '.ic[1]')); if (ty === 'I') b.push(...g('K', n => n + '.d')); if (ty === 'A') b.push(...g('R', n => n + '.ic')); if (ty === 'K') b.push(...g('R', n => n + '.k')); return pick(b)(); }
    const vs = sc.filter(v => v.ty === ty).map(v => v.n), al = [], S = () => X(sc, 'S'); derin++;
    if (vs.length) for (let i = 0; i < 3; i++) al.push(() => pick(vs)); if (derin > 3 && vs.length) { derin--; return pick(vs); }
    const kv = sc.filter(v => v.ty === 'K').map(v => v.n), rv = sc.filter(v => v.ty === 'R').map(v => v.n);
    if (ty === 'S') { al.push(() => `"s${rnd(90)}"`, () => `${S()} + "x"`, () => `kimlik(${S()})`, () => `ünlem(${S()})`, () => `seç(${X(sc, 'A')}, ${rnd(5)})`, () => `${X(sc, 'A')}[0]`); if (kv.length) al.push(() => `${pick(kv)}.ad`, () => `${pick(kv)}.ad`); }
    if (ty === 'I') { al.push(() => `[${rnd(90)}, ${rnd(90)}]`); if (kv.length) al.push(() => `${pick(kv)}.d`, () => `${pick(kv)}.d.kopya()`); }
    if (ty === 'A') { al.push(() => `[${S()}, ${S()}]`); if (vs.length) al.push(() => `${pick(vs)}.kopya()`); if (rv.length) al.push(() => `${pick(rv)}.ic`); }
    if (ty === 'K') { al.push(() => `Kutu(${S()}, ${X(sc, 'I')})`, () => `yeniK(${S()})`); if (rv.length) al.push(() => `${pick(rv)}.k`); }
    if (ty === 'R') al.push(() => `Raf(${X(sc, 'K')}, ${X(sc, 'A')})`);
    const r = pick(al)(); derin--; return r;
  };
  const blok = (sc, n, d) => { const s2 = [...sc], o = []; for (let i = 0; i < n; i++) o.push(cümle(s2, d)); return o.join('\n'); };
  // Çoğu yazma ya aynı bölgedeki bir hedefe gider ya da dıştaki hedefe var olan bir değeri koyar; böylece program ilk satırda reddedilmez
  const cümle = (sc, d) => { const yakın = sc.filter(v => v.rd === rd), dışa = rnd(8); taze = true; const s = cümle1(dışa > 3 && rd ? { al: yakın, sc } : dışa ? { al: sc, sc, eski: rd > 0 } : { al: sc, sc }, sc, d); taze = true; return s; };
  const cümle1 = (h, sc, d) => {
    const seç1 = ty => { const l = h.al.filter(v => v.ty === ty); taze = !h.eski; return l.length ? pick(l).n : (taze = false, pick(sc.filter(v => v.ty === ty)).n); }, V = seç1, al = [
      () => { const ty = pick(['S', 'S', 'I', 'A', 'K', 'K', 'R']), n = 'v' + ad++, e = X(sc, ty), mut = rnd(2); sc.push({ n, ty, mut, rd }); return `${mut ? 'değişken' : 'sabit'} ${n} = ${e}`; },
      () => { const m = h.al.filter(v => v.mut); if (!m.length) return 'çöp()'; taze = !h.eski; const v = pick(m); return `${v.n} = ${X(sc, v.ty)}`; },
      () => `${V('K')}.ad = ${X(sc, 'S')}`, () => `${V('K')}.d = ${X(sc, 'I')}`, () => `${V('R')}.k = ${X(sc, 'K')}`, () => `${V('A')}[${rnd(2)}] = ${X(sc, 'S')}`,
      () => `koy(${V('K')}, ${X(sc, 'S')})`, () => `koyD(${V('K')}, ${X(sc, 'I')})`, () => `tak(${V('R')}, ${X(sc, 'K')})`, () => `yaz(${pick(sc).n})`, () => `${V('I')}[0] = ${rnd(99)}`,
      ...(d < 3 ? [0, 1, 2].map(() => () => { rd++; const b = blok(sc, 2 + rnd(5), d + 1); rd--; return `bölge {\n${b}\n}\nçöp()`; }) : []),
      ...(rd && !rnd(3) ? [() => { const n = 'v' + ad++, q = rnd(90); return pick([`sabit ${n} = Kutu(s0 + "${q}", [1])\ns0 = ${n}.ad`, `sabit ${n} = Kutu(s0, [${q}, 2])\ni0 = ${n}.d`, `sabit ${n} = [s0 + "${q}"]\ns0 = ${n}[0]`, `sabit ${n} = Raf(Kutu(s0, [${q}, 2]), a0)\nk0 = ${n}.k`]); }] : []),
      ...(d < 3 && !düz ? [() => `eğer ${V('S')}.boy > ${rnd(5)} {\n${blok(sc, 1 + rnd(2), d + 1)}\n}${rnd(2) ? ` yoksa {\n${blok(sc, 1 + rnd(2), d + 1)}\n}` : ''}`, () => `her _q${ad++} içinde 0..3 {\n${blok(sc, 1 + rnd(3), d + 1)}\n}`, () => `${V('I')}.ekle(${rnd(9)})`, () => `${V('A')}.ekle(${X(sc, 'S')})`] : []),
    ]; return pick(al)();
  };
  const ilk = [['s0', 'S', 1, '"ilk"'], ['i0', 'I', 1, '[1, 2]'], ['a0', 'A', 1, '["p", "q" + s0]'], ['k0', 'K', 1, 'Kutu("k" + s0, [5, 6])'], ['r0', 'R', 1, 'Raf(Kutu("r", [8, 9]), ["t", "u"])']], sc0 = ilk.map(([n, ty, mut]) => ({ n, ty, mut, rd: 0 }));
  const src = `${HEAD}işlev dene() {\n${ilk.map(v => `değişken ${v[0]} = ${v[3]}`).join('\n')}\n${blok(sc0, 3 + rnd(6), 0)}\nçöp()\nyaz(s0, i0, a0, k0, r0)\n}\ndene()`;
  const ref = run(src.replaceAll('bölge {', '{'), {}), KAÇ = /yazılamaz|yapıya yazıyor|kaçamaz|döndürülemez|büyütebilir/; if (ref.err) { fail(`bölge #${t}`, 'bölgesiz hâli hata verdi: ' + ref.err, src); continue; }
  const r0 = run(src, {}); let iyi = true;
  for (const o of t % 4 ? [{}] : MODES) { const r = run(src, o); if (r.err !== r0.err || r.out !== r0.out || (r.err ? !KAÇ.test(r.err) || !ref.out.startsWith(r.out) || !r.line : r.out !== ref.out)) { iyi = false; fail(`bölge #${t}`, `mod ${JSON.stringify(o)}\nbeklenen: ${cut(ref.out)}\nbulunan: ${cut(r.out)} [${r.err} satır ${r.line}]`, src); break; } }
  if (!iyi) continue; const statik = r0.err && !r0.report && (() => { try { compile(src); return false; } catch { return true; } })();
  if (statik && düz && /yazılamaz|yapıya yazıyor/.test(r0.err)) { let r; try { r = run(src, { kacis: false }); } catch (e) { r = { err: e.message }; } if (!r.err) { fail(`bölge #${t}`, 'yanlış alarm: denetimsiz hâli sorunsuz çalıştı; ' + r0.err + ' satır ' + r0.line, src); continue; } }
  say[!r0.err ? 'kabul' : statik ? 'derleme' : 'calisma']++; ok++;
}
console.log(`${N * 4} rastgele bölge programı: ${say.kabul} doğru çalıştı, ${say.derleme} derlemede, ${say.calisma} çalışırken durduruldu`);
console.log(`${ok} test geçti, ${bad} test kaldı (her test ${MODES.length} optimizasyon ayarıyla)`); process.exit(bad ? 1 : 0);
