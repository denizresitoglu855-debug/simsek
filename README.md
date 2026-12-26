# simsek - döngüyü dönmeden bitiren dil

Şimşek, Türkçe yazılan deneysel bir programlama dilidir. Kod WebAssembly'ye derlenir. Derleyici, uygun tam sayı döngülerini tek tek döndürmek yerine matris kuvvetine çevirip hesaplar.

```
işlev topla(a: int, b: int) -> int {
  a + b
}

sabit ad = "dünya"
yaz("Merhaba {ad}!", "2 + 3 =", topla(2, 3))

// Bir milyar turluk döngü: dönmeden biter
değişken toplam = 0
hızlı her i içinde 0..1_000_000_000 {
  toplam += i
}
yaz(toplam)
```

```
Merhaba dünya! 2 + 3 = 5
499999999500000000
```

## Kurulum (Windows)

1. [Son sürümden](https://github.com/denizresitoglu855-debug/simsek/releases/latest) `simsekkurulum.exe` dosyasını indirip çalıştır. Yönetici izni istemez.
2. Sonu `.simsek` olan bir dosya aç. VS Code'da **F5** kodu çalıştırır, hatalar yazarken görünür.
3. Terminalde: `simsek dosya.simsek`

VS Code dışında çalıştırmak için [Node.js](https://nodejs.org) gerekir. Kurulum dosyası imzalı olmadığı için Windows uyarı gösterebilir; istersen aşağıdaki gibi kaynaktan üretebilirsin. Kaldırmak için: Ayarlar > Uygulamalar > Şimşek.

Kurmadan, her sistemde: `node simsek.mjs dosya.simsek` (Node 24 ile denendi).

## Neler var

- **Matematik motoru:** Fibonacci, toplamlar, kuvvet toplamları ve benzeri döngüler O(n) yerine O(log n) sürede biter. Sonuç, taşma dahil, döngüyü döndürmekle aynıdır.
- **`hızlı` sözü:** döngü hızlandırılamıyorsa derleyici nedenini söyleyip durur, sessizce yavaşlamaz.
- **Bellek:** çöp toplayıcı yok. `bölge { }` bitince belleği tek seferde boşaltır, dışarı kaçan değeri derleyici işlev çağrılarının içinde de izler.
- **Güvenlik:** statik tipler, her zaman denetlenen dizi sınırları, eksik `eşle` kolu ve yok sayılan `Sonuç` için derleme hatası.
- **Diğer:** genel tipler, kapanışlar, sözlük, SIMD, `paralel her`, `kullan "dosya.simsek"`. Anahtar sözcüklerin İngilizceleri de geçerli (`fn`, `if`, `for`).

Örnekler: [ornekler/](ornekler)

## Hız

Süreler milisaniye, düşük olan iyi. Aynı algoritma, aynı girdi.

| Test | Şimşek | C | Rust | C# | JavaScript |
|---|---:|---:|---:|---:|---:|
| Matris çarpımı, 200×200 | 3,0 | **1,3** | **1,3** | 9,4 | 16,3 |
| Ağaç kurma ve gezme ¹ | **6,9** | 91,7 | 101,8 | 49,1 | 18,8 |
| İç çarpım, 20 milyon | **20,6** | 28,1 | 28,9 | 28,5 | 29,4 |
| Mandelbrot | 28,2 | **22,2** | 27,0 | 30,0 | 28,0 |
| Sıralama, 500 bin sayı | 34,4 | 63,5 | **9,4** | 33,0 | 57,5 |
| Asal eleği, 5 milyon | 18,6 | **15,7** | 16,8 | 17,9 | 26,1 |
| N-cisim benzetimi | 18,6 | **9,5** | 13,9 | 16,2 | 21,3 |
| Sözlük, 500 bin kayıt | 41,4 | 31,8 | 63,9 | **31,0** | 96,3 |

Genel hesapta C ve Rust çoğunlukla daha hızlı. Şimşek JavaScript'i geçiyor ya da yakalıyor.

¹ Şimşek ağacı `bölge` ile toplu boşaltıyor; C `malloc/free`, Rust `Box` kullanıyor. C'de de toplu bellek kullanılınca süre 5,4 ms, yani C yine önde.

**Matematik motoru ayrı bir konu:** Şimşek bazı tam sayı döngülerini hiç döndürmez. 10 milyon turluk 3 ve 5'in katları toplamı 0,0003 ms; Rust 3,4, C 24,1 ms. Özyinelemeli fib(32) 0,0013 ms; Rust 5,2, C 6,7 ms. Motor kapalıyken Şimşek 12,7 ve 12,0 ms.

Intel i7-10750H, Windows 11. C: clang (Zig 0.17.1), `-O3 -march=native`. Rust 1.101, `opt-level=3`, `target-cpu=native`. .NET Framework 4.8, Node 24. Her program testi yedi kez ölçüp medyanı alır, programlar beş kez çalıştırılıp yeniden medyan alındı. İç çarpımda Şimşek toplama sırasını değiştirip SIMD kullanıyor; C aynı izinle (`-ffast-math`) 20,5 ms. Sıralama C'de `qsort`, Rust'ta `sort_unstable`. Sözlük Rust'ta standart `HashMap`, C'de elle yazılmış tablo. Kaynaklar: [olcum/](olcum)

## Henüz yok

- Ad alanları ve paket yöneticisi
- Tek başına çalışan `.exe` çıktısı
- Bölge dışında bellek boşaltma: `bölge` kullanmayan uzun programların belleği büyür
- Hata ayıklayıcı, ağ ve arayüz kütüphaneleri
- macOS ve Linux için kurulum

## Geliştirme

```powershell
node test/test.mjs 60        # testler
.\test\hepsi.ps1 60          # altı parça aynı anda
.\kurulum\hazirla.ps1        # kurulum dosyasını üret (Windows)
```

Derleyici saf JavaScript'tir ve bağımlılığı yoktur. Kaynak sırası: `parser` → `checker` → `kacis` → `opt` → `codegen`.

## Nasıl ortaya çıktı

Dil, bir insanın yönlendirdiği ChatGPT, Grok ve Claude'un tartışmasından doğdu. ChatGPT matematik motorunun sınırlarını ve bölge kaçış analizini, Grok modül sistemini önerdi. Derleyiciyi Claude yazdı. Testlerin bir bölümü bu tartışmada önerilen örneklerdir.

---

**In English:** Şimşek ("lightning") is an experimental, statically typed language with Turkish keywords (English aliases work too). It compiles to WebAssembly and turns eligible integer loops into matrix powers, so a billion-iteration Fibonacci loop takes about 50 ns. It has no garbage collector; memory is freed per region, with escape analysis instead of lifetime annotations. In general-purpose benchmarks C and Rust are mostly faster; see the table above.
