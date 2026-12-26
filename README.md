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

1. [Son sürümden](../../releases/latest) `simsekkurulum.exe` dosyasını indirip çalıştır. Yönetici izni istemez.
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

Süreler milisaniye, düşük olan iyi. Dört dilde aynı algoritma, aynı girdi.

| Test | Şimşek | C# | JavaScript | Python |
|---|---:|---:|---:|---:|
| Matris çarpımı, 200×200 | **2,7** | 8,1 | 13,9 | 835 |
| Ağaç kurma ve gezme | **6,3** | 43,7 | 15,5 | 327 |
| İç çarpım, 20 milyon | **14,3** | 24,7 | 24,5 | 990 |
| Mandelbrot | 27,6 | 28,2 | **27,0** | 1378 |
| Sıralama, 500 bin sayı | **30,8** | 31,7 | 55,1 | 255 |
| Asal eleği, 5 milyon | 17,4 | **15,7** | 22,2 | 691 |
| N-cisim benzetimi | 18,0 | **15,1** | 20,2 | 1673 |
| Sözlük, 500 bin kayıt | 32,9 | **25,7** | 71,0 | 230 |

Intel i7-10750H, Windows 11, Node 24, .NET Framework 4.8, Python 3.11. Yedi turun medyanı; Python tek tur, içinde üç tekrar. JavaScript sıralama süresine veri üretimi dahil değil. Kaynaklar: [olcum/](olcum)

C ve Rust ile henüz ölçülmedi, bu yüzden "en hızlı dil" iddiası yok.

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

**In English:** Şimşek ("lightning") is an experimental, statically typed language with Turkish keywords (English aliases work too). It compiles to WebAssembly and turns eligible integer loops into matrix powers, so a billion-iteration Fibonacci loop takes about 50 ns. It has no garbage collector; memory is freed per region, with escape analysis instead of lifetime annotations. It has not been benchmarked against C or Rust yet.
