# Şimşek

Türkçe yazılan deneysel programlama dili Şimşek için VS Code desteği. Derleyici eklentinin içinde gelir, ayrıca bir şey kurman gerekmez.

- `.simsek` dosyalarını renklendirir
- Hataları yazarken gösterir
- **F5** ya da sağ üstteki oynat düğmesi kodu çalıştırır
- `işlev`, `eğer`, `her` gibi hazır kalıplar

```
işlev kare(x: int) -> int = x * x

her i içinde 1..=3 {
  yaz(i, "karesi:", kare(i))
}
```

**In English:** syntax highlighting, live error checking and one-key run (F5) for Şimşek, an experimental language with Turkish keywords that compiles to WebAssembly. The compiler is bundled.
