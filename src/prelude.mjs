// Şimşek hazır kütüphanesi. Dilin kendisiyle yazıldı.
export const PRELUDE = String.raw`
seçenek Belki<T> { Var(T), Yok }
seçenek Sonuç<T, H> { Tamam(T), Hata(H) }

// ---- bellek
işlev __alloc(n: i32) -> i32 {
  sabit p = __g(0)
  sabit e = p + ((n + 7) & -8)
  eğer __ult(__g(1), e) || __ult(e, p) { döndür __yeni(n) }
  __sg(0, e)
  p
}
işlev __yeni(n: i32) -> i32 {
  eğer n < 0 { panik("Bellek yetersiz: istenen parça 2 GB'tan büyük") }
  sabit son = __g(1)
  değişken sayfa: i32 = (n >> 16) + 2
  eğer sayfa < 256 { sayfa = 256 }
  değişken eski = __mgrow(sayfa)
  eğer eski < 0 { sayfa = (n >> 16) + 2; eski = __mgrow(sayfa) }
  eğer eski < 0 { panik("Bellek yetersiz (4 GB sınırı)") }
  değişken p = __g(0)
  eğer (eski << 16) != son { p = eski << 16; __sg(5, p) }
  __sg(1, (eski << 16) + (sayfa << 16))
  __sg(0, p + ((n + 7) & -8))
  p
}
işlev __esc(t: i32, v: i32, satır: i32) {
  değişken k: i32 = 0
  iken k < __g(3) {
    sabit b = __ld(__g(4) + k * 4)
    eğer __ult(t, b) && !__ult(v, b) { __panik("Bölge içinde oluşturulan bir değer bölge dışındaki bir yapıya yazılamaz", satır) }
    k += 1
  }
}
işlev __metinYer(n: i32) -> i32 { sabit p = __alloc(n + 4); __st(p, n); p }

// ---- metin
işlev __cat(a: str, b: str) -> str {
  sabit x = i32(a.boy); sabit y = i32(b.boy)
  eğer x == 0 { döndür b }
  eğer y == 0 { döndür a }
  sabit p = __metinYer(x + y)
  __copy(p + 4, __ptr(a) + 4, x); __copy(p + 4 + x, __ptr(b) + 4, y)
  __as(p)
}
işlev __katıl(a: [str]) -> str { birleştir(a, "") }
işlev birleştir(a: [str], ara: str) -> str {
  eğer a.boy == 0 { döndür "" }
  değişken n = ara.boy * (a.boy - 1)
  her s içinde a { n += s.boy }
  sabit p = __metinYer(i32(n))
  değişken k = p + 4
  her i, s içinde a {
    eğer i > 0 && ara.boy > 0 { __copy(k, __ptr(ara) + 4, i32(ara.boy)); k += i32(ara.boy) }
    __copy(k, __ptr(s) + 4, i32(s.boy)); k += i32(s.boy)
  }
  __as(p)
}
işlev __seq(a: str, b: str) -> bool {
  eğer __ptr(a) == __ptr(b) { döndür doğru }
  sabit n = a.boy
  eğer n != b.boy { döndür yanlış }
  sabit p = __ptr(a) + 4; sabit q = __ptr(b) + 4
  değişken i = 0
  iken i + 8 <= n { eğer __ld64(p + i32(i)) != __ld64(q + i32(i)) { döndür yanlış }; i += 8 }
  iken i < n { eğer __ldb(p + i32(i)) != __ldb(q + i32(i)) { döndür yanlış }; i += 1 }
  doğru
}
işlev __scmp(a: str, b: str) -> int {
  sabit n = enk(a.boy, b.boy)
  her i içinde 0..n { sabit d = int(a[i]) - int(b[i]); eğer d != 0 { döndür d } }
  a.boy - b.boy
}
işlev __istr(v: int) -> str {
  eğer v == 0 { döndür "0" }
  değişken n: i32 = 0
  değişken u = v
  iken u != 0 { u = u / 10; n += 1 }
  sabit eksi: i32 = eğer v < 0 { 1 } yoksa { 0 }
  sabit p = __metinYer(n + eksi)
  eğer v < 0 { __stb(p + 4, '-') }
  değişken k = p + 3 + n + eksi
  u = v
  iken u != 0 { sabit r = u % 10; __stb(k, byte(48 + eğer r < 0 { -r } yoksa { r })); u = u / 10; k = k - 1 }
  __as(p)
}
işlev __fstr(v: float) -> str { sabit p = __metinYer(40); sabit n = __imp("f2s", v, p + 4); __st(p, n); __as(p) }
işlev __tırnak(s: str) -> str = "\"" + s + "\""
işlev __ssl(s: str, a: int, b: int) -> str {
  eğer a < 0 || b > s.boy || a > b { panik("Metin dilimi sınır dışında") }
  sabit n = i32(b - a); sabit p = __metinYer(n); __copy(p + 4, __ptr(s) + 4 + i32(a), n); __as(p)
}
işlev karakter(b: int) -> str { sabit p = __metinYer(1); __stb(p + 4, byte(b)); __as(p) }
işlev metinBul(s: str, x: str, baş: int) -> int {
  her i içinde baş..s.boy - x.boy + 1 {
    değişken j = 0
    iken j < x.boy && s[i + j] == x[j] { j += 1 }
    eğer j == x.boy { döndür i }
  }
  -1
}
işlev böl(s: str, ara: str) -> [str] {
  sabit r: [str] = []
  eğer ara.boy == 0 { her c içinde s { r.ekle(karakter(int(c))) }; döndür r }
  değişken k = 0
  iken doğru {
    sabit i = metinBul(s, ara, k)
    eğer i < 0 { kır }
    r.ekle(__ssl(s, k, i)); k = i + ara.boy
  }
  r.ekle(__ssl(s, k, s.boy))
  r
}
işlev __boşluk(c: byte) -> bool = c == ' ' || c == '\n' || c == '\t' || c == '\r'
işlev kırp(s: str) -> str {
  değişken a = 0; değişken b = s.boy
  iken a < b && __boşluk(s[a]) { a += 1 }
  iken b > a && __boşluk(s[b - 1]) { b = b - 1 }
  __ssl(s, a, b)
}
işlev değiştir(s: str, eski: str, yeni: str) -> str = birleştir(böl(s, eski), yeni)
işlev başlar(s: str, x: str) -> bool = x.boy <= s.boy && __ssl(s, 0, x.boy) == x
işlev içindeVar(s: str, x: str) -> bool = metinBul(s, x, 0) >= 0
işlev tekrar(s: str, n: int) -> str = birleştir([s; n], "")
işlev solDoldur(s: str, n: int) -> str = eğer s.boy >= n { s } yoksa { tekrar(" ", n - s.boy) + s }
işlev __harf(s: str, a: int, b: int, d: int) -> str {
  sabit p = __metinYer(i32(s.boy))
  her i, c içinde s { sabit k = int(c); __stb(p + 4 + i32(i), byte(eğer k >= a && k <= b { k + d } yoksa { k })) }
  __as(p)
}
işlev büyükHarf(s: str) -> str = __harf(s, 97, 122, -32)
işlev küçükHarf(s: str) -> str = __harf(s, 65, 90, 32)
işlev tamOku(s: str) -> Belki<int> {
  değişken i = 0; değişken r = 0
  sabit eksi = s.boy > 0 && s[0] == '-'
  eğer eksi { i = 1 }
  eğer i >= s.boy { döndür Yok }
  iken i < s.boy { sabit d = int(s[i]) - 48; eğer d < 0 || d > 9 { döndür Yok }; r = r * 10 + d; i += 1 }
  Var(eğer eksi { -r } yoksa { r })
}
işlev dosyaOku(yol: str) -> str = __as(__imp("readfile", yol))
işlev dosyaYaz(yol: str, s: str) { __imp("writefile", yol, s) }
işlev satırOku() -> str = __as(__imp("readline"))

// ---- dizi
işlev __raw<T>(n: int) -> [T] {
  eğer n < 0 || n > 268435440 { panik("Geçersiz dizi boyu: {n}") }
  sabit h = __alloc(16)
  sabit a: [T] = __as(h)
  sabit k = i32(n)
  sabit d = __alloc(k * __esz(a))
  __st(h, k); __st(h + 4, k); __st(h + 8, d)
  a
}
işlev __fill<T>(v: T, n: int) -> [T] {
  sabit a: [T] = __raw(n)
  her i içinde 0..n { a[i] = v }
  a
}
işlev ekle<T>(a: [T], x: T) {
  sabit n = a.boy
  eğer n == int(__ld(__ptr(a) + 4)) { __büyüt(a, n) }
  __hset(a, 0, i32(n + 1))
  __sput(a, n, x)
}
işlev __büyüt<T>(a: [T], n: int) {
  sabit k = eğer n < 4 { 8 } yoksa { n * 2 }
  eğer k > 268435440 { panik("Dizi çok büyüdü") }
  sabit d = __alloc(i32(k) * __esz(a))
  __copy(d, __ld(__ptr(a) + 8), i32(n) * __esz(a))
  __hset(a, 8, d)
  __st(__ptr(a) + 4, i32(k))
}
işlev çıkar<T>(a: [T]) -> T {
  sabit n = a.boy
  eğer n == 0 { panik("Boş diziden eleman çıkarılamaz") }
  sabit x = __sget(a, n - 1)
  __hset(a, 0, i32(n - 1))
  x
}
işlev temizle<T>(a: [T]) { __hset(a, 0, 0) }
işlev __asl<T>(a: [T], b: int, s: int) -> [T] {
  eğer b < 0 || s > a.boy || b > s { panik("Dizi dilimi sınır dışında") }
  sabit r: [T] = __raw(s - b)
  __copy(__ld(__ptr(r) + 8), __ld(__ptr(a) + 8) + i32(b) * __esz(a), i32(s - b) * __esz(a))
  r
}
işlev kopya<T>(a: [T]) -> [T] = __asl(a, 0, a.boy)
işlev __aeq<T>(a: [T], b: [T]) -> bool {
  eğer a.boy != b.boy { döndür yanlış }
  her i içinde 0..a.boy { eğer a[i] != b[i] { döndür yanlış } }
  doğru
}
işlev __ha<T>(a: [T]) -> int { değişken h = 17; her x içinde a { h = __hi(h * 31 + özet(x)) }; h }
işlev __astr<T>(a: [T]) -> str {
  sabit p: [str] = []
  her x içinde a { p.ekle(__q(x)) }
  "[" + birleştir(p, ", ") + "]"
}
işlev eşlem<T, U>(a: [T], f: fn(T) -> U) -> [U] {
  sabit n = a.boy
  sabit r: [U] = __raw(n)
  her i içinde 0..n { r[i] = f(a[i]) }
  r
}
işlev süz<T>(a: [T], f: fn(T) -> bool) -> [T] { sabit r: [T] = []; her x içinde a { eğer f(x) { r.ekle(x) } }; r }
işlev katla<T, U>(a: [T], ilk: U, f: fn(U, T) -> U) -> U { değişken r = ilk; her x içinde a { r = f(r, x) }; r }
işlev herBiri<T>(a: [T], f: fn(T)) { her x içinde a { f(x) } }
işlev herhangi<T>(a: [T], f: fn(T) -> bool) -> bool { her x içinde a { eğer f(x) { döndür doğru } }; yanlış }
işlev hepsi<T>(a: [T], f: fn(T) -> bool) -> bool { her x içinde a { eğer !f(x) { döndür yanlış } }; doğru }
işlev bul<T>(a: [T], f: fn(T) -> bool) -> Belki<T> { her x içinde a { eğer f(x) { döndür Var(x) } }; Yok }
işlev yeri<T>(a: [T], x: T) -> int { her i, y içinde a { eğer x == y { döndür i } }; -1 }
işlev içerir<T>(a: [T], x: T) -> bool = yeri(a, x) >= 0
işlev topla<T>(a: [T]) -> T { değişken r: T = __zero(); hızlı her x içinde a { r += x }; r }
işlev enBüyük<T>(a: [T]) -> T { değişken r = a[0]; her x içinde a { eğer x > r { r = x } }; r }
işlev enKüçük<T>(a: [T]) -> T { değişken r = a[0]; her x içinde a { eğer x < r { r = x } }; r }
işlev aralık(a: int, b: int) -> [int] { sabit r: [int] = __raw(enb(b - a, 0)); her i içinde 0..r.boy { r[i] = a + i }; r }
işlev ters<T>(a: [T]) -> [T] { sabit n = a.boy; sabit r: [T] = __raw(n); her i içinde 0..n { r[i] = a[n - 1 - i] }; r }
// Kararlı birleştirmeli sıralama: küçük parçalarda araya ekleme
işlev sıralaGöre<T>(a: [T], önce: fn(T, T) -> bool) {
  sabit n = a.boy
  değişken s = 0
  iken s < n {
    sabit son = enk(s + 16, n)
    değişken i = s + 1
    iken i < son {
      sabit x = a[i]
      değişken j = i - 1
      iken j >= s && önce(x, a[j]) { a[j + 1] = a[j]; j = j - 1 }
      a[j + 1] = x
      i += 1
    }
    s += 16
  }
  eğer n <= 16 { döndür }
  değişken x = a
  değişken y: [T] = __raw(n)
  değişken w = 16
  iken w < n {
    değişken b = 0
    iken b < n {
      sabit orta = enk(b + w, n)
      sabit son = enk(b + 2 * w, n)
      değişken i = b; değişken j = orta; değişken k = b
      iken i < orta && j < son {
        sabit p = x[i]; sabit q = x[j]
        sabit s = önce(q, p)
        sabit d = int(s)
        y[k] = eğer s { q } yoksa { p }
        j += d; i += 1 - d; k += 1
      }
      iken i < orta { y[k] = x[i]; i += 1; k += 1 }
      iken j < son { y[k] = x[j]; j += 1; k += 1 }
      b += 2 * w
    }
    sabit t = x; x = y; y = t
    w = w * 2
  }
  eğer __ptr(x) != __ptr(a) { __copy(__ld(__ptr(a) + 8), __ld(__ptr(x) + 8), i32(n) * __esz(a)) }
}
işlev sırala<T>(a: [T]) { sıralaGöre(a, |x, y| x < y) }

// ---- sözlük: ekleme sırasını koruyan açık adresli karma tablo
işlev __hi(x: int) -> int { sabit h = x * -7046029254386353131; h ^ ((h >> 32) & 4294967295) }
işlev __hs(s: str) -> int {
  sabit n = s.boy; sabit p = __ptr(s) + 4
  değişken h = n * -7046029254386353131; değişken i = 0
  iken i + 8 <= n { h = (h ^ __ld64(p + i32(i))) * -4417276706812531889; h = h ^ (h >> 31); i += 8 }
  iken i < n { h = (h ^ int(__ldb(p + i32(i)))) * 1099511628211; i += 1 }
  __hi(h)
}
işlev __sıra<K, V>(m: Sözlük<K, V>, k: K) -> int { // elemanın sırası, yoksa -1
  sabit tb = m.tb; sabit ks = m.ks; sabit maske = tb.boy - 1
  değişken i = özet(k) & maske
  iken doğru {
    sabit e = int(__sget(tb, i)) - 1
    eğer e < 0 { döndür -1 }
    eğer __sget(ks, e) == k { döndür e }
    i = (i + 1) & maske
  }
  0
}
yapı Sözlük<K, V> { ks: [K], vs: [V], tb: [i32] }
işlev Sözlük.yeni<K, V>() -> Sözlük<K, V> = Sözlük([], [], [0; 8])
işlev __yer<K, V>(m: Sözlük<K, V>, k: K) -> int { // bulunduğu yuva, yoksa ilk boş yuvanın ~'si
  sabit tb = m.tb; sabit ks = m.ks; sabit maske = tb.boy - 1
  değişken i = özet(k) & maske
  iken doğru {
    sabit e = int(__sget(tb, i))
    eğer e == 0 { döndür ~i }
    eğer __sget(ks, e - 1) == k { döndür i }
    i = (i + 1) & maske
  }
  0
}
işlev Sözlük.koy<K, V>(m: Sözlük<K, V>, k: K, v: V) {
  sabit y = __yer(m, k)
  eğer y >= 0 { sabit vs = m.vs; vs[int(m.tb[y]) - 1] = v; döndür }
  m.ks.ekle(k); m.vs.ekle(v)
  sabit n = m.ks.boy
  m.tb[~y] = i32(n)
  eğer n * 4 >= m.tb.boy * 3 { __yenile(m) }
}
işlev __yenile<K, V>(m: Sözlük<K, V>) {
  sabit b = m.tb.boy * eğer m.tb.boy < 262144 { 4 } yoksa { 2 }; sabit maske = b - 1; sabit t: [i32] = [0; b]
  her j, k içinde m.ks { değişken i = özet(k) & maske; iken __sget(t, i) != 0 { i = (i + 1) & maske }; __sput(t, i, i32(j + 1)) }
  m.tb = t
}
işlev Sözlük.al<K, V>(m: Sözlük<K, V>, k: K) -> V { sabit y = __sıra(m, k); eğer y < 0 { __yokAnahtar(k) }; __sget(m.vs, y) }
işlev __yokAnahtar<K>(k: K) { panik("Sözlükte anahtar yok: {k}") }
işlev Sözlük.alVeya<K, V>(m: Sözlük<K, V>, k: K, d: V) -> V { sabit y = __sıra(m, k); eğer y < 0 { d } yoksa { __sget(m.vs, y) } }
işlev Sözlük.bul<K, V>(m: Sözlük<K, V>, k: K) -> Belki<V> { sabit y = __sıra(m, k); eğer y < 0 { Yok } yoksa { Var(__sget(m.vs, y)) } }
işlev Sözlük.var_mı<K, V>(m: Sözlük<K, V>, k: K) -> bool = __sıra(m, k) >= 0
işlev Sözlük.sil<K, V>(m: Sözlük<K, V>, k: K) -> bool { // son elemanı boşalan yere taşır
  sabit y = __yer(m, k); eğer y < 0 { döndür yanlış }
  sabit i = int(m.tb[y]) - 1
  sabit maske = m.tb.boy - 1; sabit t = m.tb
  değişken b = y; değişken j = (y + 1) & maske // geriye kaydırarak sil
  iken t[j] != 0 {
    sabit ev = özet(m.ks[int(t[j]) - 1]) & maske
    eğer ((j - ev) & maske) >= ((j - b) & maske) { t[b] = t[j]; b = j }
    j = (j + 1) & maske
  }
  t[b] = 0
  sabit son = m.ks.boy - 1
  eğer i != son { sabit z = __yer(m, m.ks[son]); t[z] = i32(i + 1); m.ks[i] = m.ks[son]; m.vs[i] = m.vs[son] }
  m.ks.çıkar(); m.vs.çıkar()
  doğru
}
işlev __mstr<K, V>(m: Sözlük<K, V>) -> str { sabit p: [str] = []; her k, v içinde m { p.ekle("{__q(k)}: {__q(v)}") }; "\{" + birleştir(p, ", ") + "\}" }

// ---- matematik
işlev __üs(a: int, b: int) -> int {
  eğer b < 0 { panik("Tam sayı üssü negatif olamaz") }
  değişken r = 1; değişken x = a; değişken n = b
  iken n > 0 { eğer n & 1 == 1 { r = r * x }; x = x * x; n = n >> 1 }
  r
}
işlev obeb(a: int, b: int) -> int { değişken x = mutlak(a); değişken y = mutlak(b); iken y != 0 { sabit t = x % y; x = y; y = t }; x }
yapı Rastgele { s: int }
işlev Rastgele.sonraki(ben) -> int { değişken x = ben.s; x = x ^ (x << 13); x = x ^ ((x >> 7) & 144115188075855871); x = x ^ (x << 17); ben.s = x; x }
işlev Rastgele.aralık(ben, a: int, b: int) -> int = a + (ben.sonraki() & 9223372036854775807) % (b - a)
işlev Rastgele.kesir(ben) -> float = float((ben.sonraki() >> 11) & 9007199254740991) / 9007199254740992.0
`;
