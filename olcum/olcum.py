import sys, time, math
sys.stdout.reconfigure(encoding="utf-8")

def olc(ad, tekrar, f):
    s = []
    for _ in range(tekrar):
        t = time.perf_counter(); r = f(); s.append(time.perf_counter() - t)
    s.sort(); print(f"{ad};{s[tekrar // 2] * 1000};{r}", flush=True)

def fib(n): return n if n < 2 else fib(n - 1) + fib(n - 2)

def euler(n):
    t = 0
    for i in range(n):
        if i % 3 == 0 or i % 5 == 0: t += i
    return t

def elek(n):
    a = bytearray(b"\x01") * (n + 1); say = 0
    for i in range(2, n + 1):
        if a[i]:
            say += 1
            for j in range(i * i, n + 1, i): a[j] = 0
    return say

class Cisim:
    __slots__ = ("x", "y", "z", "vx", "vy", "vz", "m")
    def __init__(s, *a): s.x, s.y, s.z, s.vx, s.vy, s.vz, s.m = a

def cisimler():
    K = 4 * math.pi * math.pi; G = 365.24
    c = [Cisim(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, K),
         Cisim(4.84143144246472090, -1.16032004402742839, -0.103622044471123109, 0.00166007664274403694 * G, 0.00769901118419740425 * G, -0.0000690460016972063023 * G, 0.000954791938424326609 * K),
         Cisim(8.34336671824457987, 4.12479856412430479, -0.403523417114321381, -0.00276742510726411831 * G, 0.00499852801234917238 * G, 0.0000230417297573763929 * G, 0.000285885980666130812 * K),
         Cisim(12.8943695621391310, -15.1111514016986312, -0.223307578892655734, 0.00296460137564761618 * G, 0.00237847173959480950 * G, -0.0000296589568540237556 * G, 0.0000436624404335156298 * K),
         Cisim(15.3796971148509165, -25.9193146099879641, 0.179258772950371181, 0.00268067772490389322 * G, 0.00162824170038242295 * G, -0.0000951592254519715870 * G, 0.0000515138902046611451 * K)]
    px = py = pz = 0.0
    for b in c: px += b.vx * b.m; py += b.vy * b.m; pz += b.vz * b.m
    c[0].vx = -px / K; c[0].vy = -py / K; c[0].vz = -pz / K
    return c

def nbody(n):
    c = cisimler(); ps = [(c[i], c[j]) for i in range(5) for j in range(i + 1, 5)]; sq = math.sqrt
    for _ in range(n):
        for a, b in ps:
            dx = a.x - b.x; dy = a.y - b.y; dz = a.z - b.z; d2 = dx * dx + dy * dy + dz * dz; g = 0.01 / (d2 * sq(d2))
            bm = b.m; am = a.m
            a.vx -= dx * bm * g; a.vy -= dy * bm * g; a.vz -= dz * bm * g; b.vx += dx * am * g; b.vy += dy * am * g; b.vz += dz * am * g
        for b in c: b.x += 0.01 * b.vx; b.y += 0.01 * b.vy; b.z += 0.01 * b.vz
    return c[0].x + c[1].y + c[2].z

def matris(n):
    a = [0.0] * (n * n); b = [0.0] * (n * n); c = [0.0] * (n * n)
    for i in range(n):
        for j in range(n): a[i * n + j] = float(i + j); b[i * n + j] = float(i - j)
    for i in range(n):
        for k in range(n):
            x = a[i * n + k]; ii = i * n; kk = k * n
            for j in range(n): c[ii + j] += x * b[kk + j]
    return c[n + 1] + c[n * n - 1]

def mandel(n):
    t = 0
    for i in range(n):
        for j in range(n):
            cr = j * 3.0 / n - 2.0; ci = i * 2.0 / n - 1.0; x = y = 0.0; k = 0
            while k < 200 and x * x + y * y <= 4.0: x, y = x * x - y * y + cr, 2.0 * x * y + ci; k += 1
            t += k
    return t

def sozluk(n):
    m = {}
    for i in range(n): m[(i * 7919) % 1000003] = i
    t = 0
    for i in range(n): t += m[(i * 7919) % 1000003]
    return t

def iccarpim(a, b, r):
    t = 0.0
    for _ in range(r):
        for x, y in zip(a, b): t += x * y
    return t

def siralama(n):
    a = [0] * n; x = 12345
    for i in range(n): x = (x * 1103515245 + 12345) % 2147483648; a[i] = x
    a.sort(); return a[0] + a[n // 2] * 2 + a[n - 1]

def kur(d): return None if d == 0 else (kur(d - 1), kur(d - 1))
def say(a): return 1 if a is None else 1 + say(a[0]) + say(a[1])
def agaclar(d, n): return sum(say(kur(d)) for _ in range(n))

A = [float(i % 10) for i in range(1000000)]; B = [float(i % 7) for i in range(1000000)]
T = {"fib": lambda: fib(32), "euler": lambda: euler(10000000), "elek": lambda: elek(5000000), "nbody": lambda: nbody(200000), "matris": lambda: matris(200), "mandel": lambda: mandel(400),
     "sözlük": lambda: sozluk(500000), "iççarpım": lambda: iccarpim(A, B, 20), "sıralama": lambda: siralama(500000), "ağaçlar": lambda: agaclar(16, 10)}
for ad, f in T.items(): olc(ad, 3, f)
