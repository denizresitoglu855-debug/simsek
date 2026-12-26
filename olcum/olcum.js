'use strict';
function olc(ad, tekrar, f) { const s = []; let r = 0; for (let i = 0; i < tekrar; i++) { const t = performance.now(); r = f(); s.push(performance.now() - t); } s.sort((a, b) => a - b); console.log(`${ad};${s[tekrar >> 1]};${r}`); }
function fib(n) { return n < 2 ? n : fib(n - 1) + fib(n - 2); }
function euler(n) { let t = 0; for (let i = 0; i < n; i++) if (i % 3 === 0 || i % 5 === 0) t += i; return t; }
function elek(n) { const a = new Uint8Array(n + 1).fill(1); let say = 0; for (let i = 2; i <= n; i++) if (a[i]) { say++; for (let j = i * i; j <= n; j += i) a[j] = 0; } return say; }
class Cisim { constructor(x, y, z, vx, vy, vz, m) { this.x = x; this.y = y; this.z = z; this.vx = vx; this.vy = vy; this.vz = vz; this.m = m; } }
function cisimler() {
  const K = 4 * Math.PI * Math.PI, G = 365.24;
  const c = [new Cisim(0, 0, 0, 0, 0, 0, K),
    new Cisim(4.84143144246472090, -1.16032004402742839, -0.103622044471123109, 0.00166007664274403694 * G, 0.00769901118419740425 * G, -0.0000690460016972063023 * G, 0.000954791938424326609 * K),
    new Cisim(8.34336671824457987, 4.12479856412430479, -0.403523417114321381, -0.00276742510726411831 * G, 0.00499852801234917238 * G, 0.0000230417297573763929 * G, 0.000285885980666130812 * K),
    new Cisim(12.8943695621391310, -15.1111514016986312, -0.223307578892655734, 0.00296460137564761618 * G, 0.00237847173959480950 * G, -0.0000296589568540237556 * G, 0.0000436624404335156298 * K),
    new Cisim(15.3796971148509165, -25.9193146099879641, 0.179258772950371181, 0.00268067772490389322 * G, 0.00162824170038242295 * G, -0.0000951592254519715870 * G, 0.0000515138902046611451 * K)];
  let px = 0, py = 0, pz = 0; for (const b of c) { px += b.vx * b.m; py += b.vy * b.m; pz += b.vz * b.m; } c[0].vx = -px / K; c[0].vy = -py / K; c[0].vz = -pz / K; return c;
}
function nbody(n) {
  const c = cisimler();
  for (let s = 0; s < n; s++) {
    for (let i = 0; i < 5; i++) { const a = c[i]; for (let j = i + 1; j < 5; j++) { const b = c[j], dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, d2 = dx * dx + dy * dy + dz * dz, g = 0.01 / (d2 * Math.sqrt(d2)); a.vx -= dx * b.m * g; a.vy -= dy * b.m * g; a.vz -= dz * b.m * g; b.vx += dx * a.m * g; b.vy += dy * a.m * g; b.vz += dz * a.m * g; } }
    for (let i = 0; i < 5; i++) { const b = c[i]; b.x += 0.01 * b.vx; b.y += 0.01 * b.vy; b.z += 0.01 * b.vz; }
  }
  return c[0].x + c[1].y + c[2].z;
}
function matris(n) {
  const a = new Float64Array(n * n), b = new Float64Array(n * n), c = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { a[i * n + j] = i + j; b[i * n + j] = i - j; }
  for (let i = 0; i < n; i++) for (let k = 0; k < n; k++) { const x = a[i * n + k]; for (let j = 0; j < n; j++) c[i * n + j] += x * b[k * n + j]; } return c[n + 1] + c[n * n - 1];
}
function mandel(n) { let t = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const cr = j * 3 / n - 2, ci = i * 2 / n - 1; let x = 0, y = 0, k = 0; while (k < 200 && x * x + y * y <= 4) { const z = x * x - y * y + cr; y = 2 * x * y + ci; x = z; k++; } t += k; } return t; }
function sozluk(n) { const m = new Map(); for (let i = 0; i < n; i++) m.set((i * 7919) % 1000003, i); let t = 0; for (let i = 0; i < n; i++) t += m.get((i * 7919) % 1000003); return t; }
function iccarpim(a, b, r) { let t = 0; for (let k = 0; k < r; k++) for (let i = 0; i < a.length; i++) t += a[i] * b[i]; return t; }
function siralama(n) { const a = new Float64Array(n); let x = 12345n; for (let i = 0; i < n; i++) { x = (x * 1103515245n + 12345n) % 2147483648n; a[i] = Number(x); } const t = performance.now(); a.sort(); siralama.ms = performance.now() - t; return a[0] + a[n >> 1] * 2 + a[n - 1]; }
function kur(d) { return d === 0 ? { l: null, r: null } : { l: kur(d - 1), r: kur(d - 1) }; } function say(a) { return a.l === null ? 1 : 1 + say(a.l) + say(a.r); }
function agaclar(d, n) { let t = 0; for (let i = 0; i < n; i++) t += say(kur(d)); return t; }
olc('fib', 7, () => fib(32)); olc('euler', 7, () => euler(10000000)); olc('elek', 7, () => elek(5000000)); olc('nbody', 7, () => nbody(200000)); olc('matris', 7, () => matris(200)); olc('mandel', 7, () => mandel(400)); olc('sözlük', 7, () => sozluk(500000));
const A = new Float64Array(1000000), B = new Float64Array(1000000); for (let i = 0; i < A.length; i++) { A[i] = i % 10; B[i] = i % 7; } olc('iççarpım', 7, () => iccarpim(A, B, 20));
{ const s = []; let r; for (let i = 0; i < 7; i++) { r = siralama(500000); s.push(siralama.ms); } s.sort((a, b) => a - b); console.log(`sıralama;${s[3]};${r}`); } // BigInt üretimi süreye katılmadı
olc('ağaçlar', 7, () => agaclar(16, 10));
