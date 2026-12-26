using System; using System.Collections.Generic; using System.Diagnostics; using System.Globalization; using System.Text;
sealed class Cisim { public double x, y, z, vx, vy, vz, m; public Cisim(double x, double y, double z, double vx, double vy, double vz, double m) { this.x = x; this.y = y; this.z = z; this.vx = vx; this.vy = vy; this.vz = vz; this.m = m; } }
sealed class Agac { public Agac l, r; }
static class P {
  static void Olc(string ad, int tekrar, Func<double> f) { var s = new double[tekrar]; double r = 0; for (int i = 0; i < tekrar; i++) { var t = Stopwatch.StartNew(); r = f(); s[i] = t.Elapsed.TotalMilliseconds; } Array.Sort(s); Console.WriteLine(ad + ";" + s[tekrar / 2].ToString("R", CultureInfo.InvariantCulture) + ";" + r.ToString("R", CultureInfo.InvariantCulture)); }
  static long Fib(long n) { return n < 2 ? n : Fib(n - 1) + Fib(n - 2); }
  static long Euler(long n) { long t = 0; for (long i = 0; i < n; i++) if (i % 3 == 0 || i % 5 == 0) t += i; return t; }
  static long Elek(int n) { var a = new bool[n + 1]; for (int i = 0; i <= n; i++) a[i] = true; long say = 0; for (int i = 2; i <= n; i++) if (a[i]) { say++; for (long j = (long)i * i; j <= n; j += i) a[j] = false; } return say; }
  static Cisim[] Cisimler() {
    double K = 4 * Math.PI * Math.PI, G = 365.24;
    var c = new[] { new Cisim(0, 0, 0, 0, 0, 0, K),
      new Cisim(4.84143144246472090, -1.16032004402742839, -0.103622044471123109, 0.00166007664274403694 * G, 0.00769901118419740425 * G, -0.0000690460016972063023 * G, 0.000954791938424326609 * K),
      new Cisim(8.34336671824457987, 4.12479856412430479, -0.403523417114321381, -0.00276742510726411831 * G, 0.00499852801234917238 * G, 0.0000230417297573763929 * G, 0.000285885980666130812 * K),
      new Cisim(12.8943695621391310, -15.1111514016986312, -0.223307578892655734, 0.00296460137564761618 * G, 0.00237847173959480950 * G, -0.0000296589568540237556 * G, 0.0000436624404335156298 * K),
      new Cisim(15.3796971148509165, -25.9193146099879641, 0.179258772950371181, 0.00268067772490389322 * G, 0.00162824170038242295 * G, -0.0000951592254519715870 * G, 0.0000515138902046611451 * K) };
    double px = 0, py = 0, pz = 0; foreach (var b in c) { px += b.vx * b.m; py += b.vy * b.m; pz += b.vz * b.m; } c[0].vx = -px / K; c[0].vy = -py / K; c[0].vz = -pz / K; return c;
  }
  static double Nbody(int n) {
    var c = Cisimler();
    for (int s = 0; s < n; s++) {
      for (int i = 0; i < 5; i++) { var a = c[i]; for (int j = i + 1; j < 5; j++) { var b = c[j]; double dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, d2 = dx * dx + dy * dy + dz * dz, g = 0.01 / (d2 * Math.Sqrt(d2)); a.vx -= dx * b.m * g; a.vy -= dy * b.m * g; a.vz -= dz * b.m * g; b.vx += dx * a.m * g; b.vy += dy * a.m * g; b.vz += dz * a.m * g; } }
      foreach (var b in c) { b.x += 0.01 * b.vx; b.y += 0.01 * b.vy; b.z += 0.01 * b.vz; }
    }
    return c[0].x + c[1].y + c[2].z;
  }
  static double Matris(int n) {
    var a = new double[n * n]; var b = new double[n * n]; var c = new double[n * n];
    for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) { a[i * n + j] = i + j; b[i * n + j] = i - j; }
    for (int i = 0; i < n; i++) for (int k = 0; k < n; k++) { double x = a[i * n + k]; for (int j = 0; j < n; j++) c[i * n + j] += x * b[k * n + j]; } return c[n + 1] + c[n * n - 1];
  }
  static long Mandel(int n) { long t = 0; for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) { double cr = j * 3.0 / n - 2, ci = i * 2.0 / n - 1, x = 0, y = 0; int k = 0; while (k < 200 && x * x + y * y <= 4) { double z = x * x - y * y + cr; y = 2 * x * y + ci; x = z; k++; } t += k; } return t; }
  static long Sozluk(long n) { var m = new Dictionary<long, long>(); for (long i = 0; i < n; i++) m[(i * 7919) % 1000003] = i; long t = 0; for (long i = 0; i < n; i++) t += m[(i * 7919) % 1000003]; return t; }
  static double IcCarpim(double[] a, double[] b, int r) { double t = 0; for (int k = 0; k < r; k++) for (int i = 0; i < a.Length; i++) t += a[i] * b[i]; return t; }
  static long Siralama(int n) { var a = new long[n]; long x = 12345; for (int i = 0; i < n; i++) { x = (x * 1103515245 + 12345) % 2147483648; a[i] = x; } Array.Sort(a); return a[0] + a[n / 2] * 2 + a[n - 1]; }
  static Agac Kur(int d) { var a = new Agac(); if (d > 0) { a.l = Kur(d - 1); a.r = Kur(d - 1); } return a; }
  static long Say(Agac a) { return a.l == null ? 1 : 1 + Say(a.l) + Say(a.r); }
  static long Agaclar(int d, int n) { long t = 0; for (int i = 0; i < n; i++) t += Say(Kur(d)); return t; }
  static void Main() {
    Console.OutputEncoding = new UTF8Encoding(false);
    Olc("fib", 7, () => Fib(32)); Olc("euler", 7, () => Euler(10000000)); Olc("elek", 7, () => Elek(5000000)); Olc("nbody", 7, () => Nbody(200000)); Olc("matris", 7, () => Matris(200)); Olc("mandel", 7, () => Mandel(400)); Olc("sözlük", 7, () => Sozluk(500000));
    var a = new double[1000000]; var b = new double[1000000]; for (int i = 0; i < a.Length; i++) { a[i] = i % 10; b[i] = i % 7; } Olc("iççarpım", 7, () => IcCarpim(a, b, 20)); Olc("sıralama", 7, () => Siralama(500000)); Olc("ağaçlar", 7, () => Agaclar(16, 10));
  }
}
