// Aynı algoritmalar. C'de hazır sözlük yok: açık adresli küçük bir tablo elle yazıldı. Sıralama: qsort. Ağaç: malloc/free.
// zig cc -O3 -march=native -fno-sanitize=all olcum.c -o olcum_c.exe
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <windows.h>
#define YENI __attribute__((noinline))
typedef int64_t i64;
static int kars(const void *a, const void *b) { double x = *(double *)a, y = *(double *)b; return (x > y) - (x < y); }
#define OLC(ad, ifade) do { double s[7]; volatile double r = 0; for (int q = 0; q < 7; q++) { LARGE_INTEGER t0, t1, f; QueryPerformanceFrequency(&f); QueryPerformanceCounter(&t0); r = (double)(ifade); QueryPerformanceCounter(&t1); s[q] = (t1.QuadPart - t0.QuadPart) * 1000.0 / f.QuadPart; } \
  qsort(s, 7, sizeof *s, kars); printf("%s;%.17g;%.17g\n", ad, s[3], r); } while (0)

YENI static i64 fib(i64 n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
YENI static i64 euler(i64 n) { i64 t = 0; for (i64 i = 0; i < n; i++) if (i % 3 == 0 || i % 5 == 0) t += i; return t; }
YENI static i64 elek(i64 n) { char *a = malloc(n + 1); memset(a, 1, n + 1); i64 say = 0; for (i64 i = 2; i <= n; i++) if (a[i]) { say++; for (i64 j = i * i; j <= n; j += i) a[j] = 0; } free(a); return say; }
typedef struct { double x, y, z, vx, vy, vz, m; } Cisim;
YENI static double nbody(int n) {
  const double K = 4 * 3.141592653589793 * 3.141592653589793, G = 365.24;
  Cisim c[5] = {{0, 0, 0, 0, 0, 0, K},
    {4.84143144246472090, -1.16032004402742839, -0.103622044471123109, 0.00166007664274403694 * G, 0.00769901118419740425 * G, -0.0000690460016972063023 * G, 0.000954791938424326609 * K},
    {8.34336671824457987, 4.12479856412430479, -0.403523417114321381, -0.00276742510726411831 * G, 0.00499852801234917238 * G, 0.0000230417297573763929 * G, 0.000285885980666130812 * K},
    {12.8943695621391310, -15.1111514016986312, -0.223307578892655734, 0.00296460137564761618 * G, 0.00237847173959480950 * G, -0.0000296589568540237556 * G, 0.0000436624404335156298 * K},
    {15.3796971148509165, -25.9193146099879641, 0.179258772950371181, 0.00268067772490389322 * G, 0.00162824170038242295 * G, -0.0000951592254519715870 * G, 0.0000515138902046611451 * K}};
  double px = 0, py = 0, pz = 0; for (int i = 0; i < 5; i++) { px += c[i].vx * c[i].m; py += c[i].vy * c[i].m; pz += c[i].vz * c[i].m; } c[0].vx = -px / K; c[0].vy = -py / K; c[0].vz = -pz / K;
  for (int s = 0; s < n; s++) {
    for (int i = 0; i < 5; i++) { Cisim *a = &c[i]; for (int j = i + 1; j < 5; j++) { Cisim *b = &c[j]; double dx = a->x - b->x, dy = a->y - b->y, dz = a->z - b->z, d2 = dx * dx + dy * dy + dz * dz, g = 0.01 / (d2 * sqrt(d2)); a->vx -= dx * b->m * g; a->vy -= dy * b->m * g; a->vz -= dz * b->m * g; b->vx += dx * a->m * g; b->vy += dy * a->m * g; b->vz += dz * a->m * g; } }
    for (int i = 0; i < 5; i++) { c[i].x += 0.01 * c[i].vx; c[i].y += 0.01 * c[i].vy; c[i].z += 0.01 * c[i].vz; }
  }
  return c[0].x + c[1].y + c[2].z;
}
YENI static double matris(int n) {
  double *a = calloc(n * n, 8), *b = calloc(n * n, 8), *c = calloc(n * n, 8);
  for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) { a[i * n + j] = i + j; b[i * n + j] = i - j; }
  for (int i = 0; i < n; i++) for (int k = 0; k < n; k++) { double x = a[i * n + k]; for (int j = 0; j < n; j++) c[i * n + j] += x * b[k * n + j]; }
  double r = c[n + 1] + c[n * n - 1]; free(a); free(b); free(c); return r;
}
YENI static i64 mandel(int n) { i64 t = 0; for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) { double cr = j * 3.0 / n - 2, ci = i * 2.0 / n - 1, x = 0, y = 0; int k = 0; while (k < 200 && x * x + y * y <= 4) { double z = x * x - y * y + cr; y = 2 * x * y + ci; x = z; k++; } t += k; } return t; }

typedef struct { i64 *k, *v; char *d; i64 n, kap; } Tablo;
static i64 yer(Tablo *t, i64 k) { i64 h = (i64)((uint64_t)k * 0x9E3779B97F4A7C15ull >> 20) & (t->kap - 1); while (t->d[h] && t->k[h] != k) h = (h + 1) & (t->kap - 1); return h; }
static void kur_t(Tablo *t, i64 kap) { t->kap = kap; t->n = 0; t->k = malloc(kap * 8); t->v = malloc(kap * 8); t->d = calloc(kap, 1); }
static void koy(Tablo *t, i64 k, i64 v) {
  if (t->n * 4 >= t->kap * 3) { Tablo y; kur_t(&y, t->kap * 2); for (i64 i = 0; i < t->kap; i++) if (t->d[i]) { i64 h = yer(&y, t->k[i]); y.k[h] = t->k[i]; y.v[h] = t->v[i]; y.d[h] = 1; y.n++; } free(t->k); free(t->v); free(t->d); *t = y; }
  i64 h = yer(t, k); if (!t->d[h]) { t->d[h] = 1; t->k[h] = k; t->n++; } t->v[h] = v;
}
YENI static i64 sozluk(i64 n) { Tablo m; kur_t(&m, 8); for (i64 i = 0; i < n; i++) koy(&m, (i * 7919) % 1000003, i); i64 t = 0; for (i64 i = 0; i < n; i++) { i64 k = (i * 7919) % 1000003, h = yer(&m, k); if (!m.d[h]) abort(); t += m.v[h]; } free(m.k); free(m.v); free(m.d); return t; }
YENI static double iccarpim(const double *a, const double *b, i64 n, int r) { double t = 0; for (int k = 0; k < r; k++) for (i64 i = 0; i < n; i++) t += a[i] * b[i]; return t; }
static int karsi(const void *a, const void *b) { i64 x = *(i64 *)a, y = *(i64 *)b; return (x > y) - (x < y); }
YENI static i64 siralama(i64 n) { i64 *a = malloc(n * 8), x = 12345; for (i64 i = 0; i < n; i++) { x = (x * 1103515245 + 12345) % 2147483648LL; a[i] = x; } qsort(a, n, 8, karsi); i64 r = a[0] + a[n / 2] * 2 + a[n - 1]; free(a); return r; }
typedef struct Agac { struct Agac *l, *r; } Agac;
YENI static Agac *kur(int d) { Agac *a = malloc(sizeof *a); if (d > 0) { a->l = kur(d - 1); a->r = kur(d - 1); } else a->l = a->r = 0; return a; }
YENI static i64 say(Agac *a) { return a->l ? 1 + say(a->l) + say(a->r) : 1; }
YENI static void sil(Agac *a) { if (a->l) { sil(a->l); sil(a->r); } free(a); }
YENI static i64 agaclar(int d, int n) { i64 t = 0; for (int i = 0; i < n; i++) { Agac *a = kur(d); t += say(a); sil(a); } return t; }
// aynı ağaç, Şimşek'in bölgesi gibi: tek blok bellek, sonunda tek seferde boşalır
static Agac *havuz; static i64 dolu;
YENI static Agac *kur_h(int d) { Agac *a = &havuz[dolu++]; if (d > 0) { a->l = kur_h(d - 1); a->r = kur_h(d - 1); } else a->l = a->r = 0; return a; }
YENI static i64 agaclar_h(int d, int n) { if (!havuz) havuz = malloc(sizeof(Agac) << (d + 1)); i64 t = 0; for (int i = 0; i < n; i++) { dolu = 0; t += say(kur_h(d)); } return t; }

int main(void) {
  volatile int o = 1; // her turda yeniden okunur: derleyici hesabı önceden yapıp zaman ölçümünün dışına taşıyamaz
  OLC("fib", fib(32 * o)); OLC("euler", euler(10000000 * o)); OLC("elek", elek(5000000 * o)); OLC("nbody", nbody(200000 * o)); OLC("matris", matris(200 * o)); OLC("mandel", mandel(400 * o)); OLC("sözlük", sozluk(500000 * o));
  double *a = malloc(8000000), *b = malloc(8000000); for (int i = 0; i < 1000000; i++) { a[i] = i % 10; b[i] = i % 7; }
  OLC("iççarpım", iccarpim(a, b, 1000000 * o, 20)); OLC("sıralama", siralama(500000 * o)); OLC("ağaçlar", agaclar(16 * o, 10)); OLC("ağaçlar_toplu", agaclar_h(16 * o, 10));
}
