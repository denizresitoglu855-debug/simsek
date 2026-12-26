// Aynı algoritmalar, standart kütüphaneyle: HashMap, sort_unstable, Box.
// rustc -C opt-level=3 -C target-cpu=native -C codegen-units=1 olcum.rs -o olcum_rs.exe
use std::{collections::HashMap, hint::black_box, time::Instant};

fn olc(ad: &str, mut f: impl FnMut() -> f64) {
    let mut s = vec![]; let mut r = 0.0;
    for _ in 0..7 { let t = Instant::now(); r = f(); s.push(t.elapsed().as_secs_f64() * 1000.0); }
    s.sort_by(f64::total_cmp); println!("{ad};{};{r}", s[3]);
}
#[inline(never)] fn fib(n: i64) -> i64 { if n < 2 { n } else { fib(n - 1) + fib(n - 2) } }
#[inline(never)] fn euler(n: i64) -> i64 { let mut t = 0; for i in 0..n { if i % 3 == 0 || i % 5 == 0 { t += i } } t }
#[inline(never)] fn elek(n: usize) -> i64 {
    let mut a = vec![true; n + 1]; let mut say = 0;
    for i in 2..=n { if a[i] { say += 1; let mut j = i * i; while j <= n { a[j] = false; j += i } } }
    say
}
struct Cisim { x: f64, y: f64, z: f64, vx: f64, vy: f64, vz: f64, m: f64 }
#[inline(never)] fn nbody(n: i32) -> f64 {
    let k = 4.0 * std::f64::consts::PI * std::f64::consts::PI; let g = 365.24;
    let y = |x, y, z, vx: f64, vy: f64, vz: f64, m: f64| Cisim { x, y, z, vx: vx * g, vy: vy * g, vz: vz * g, m: m * k };
    let mut c = [
        y(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 1.0),
        y(4.84143144246472090, -1.16032004402742839, -0.103622044471123109, 0.00166007664274403694, 0.00769901118419740425, -0.0000690460016972063023, 0.000954791938424326609),
        y(8.34336671824457987, 4.12479856412430479, -0.403523417114321381, -0.00276742510726411831, 0.00499852801234917238, 0.0000230417297573763929, 0.000285885980666130812),
        y(12.8943695621391310, -15.1111514016986312, -0.223307578892655734, 0.00296460137564761618, 0.00237847173959480950, -0.0000296589568540237556, 0.0000436624404335156298),
        y(15.3796971148509165, -25.9193146099879641, 0.179258772950371181, 0.00268067772490389322, 0.00162824170038242295, -0.0000951592254519715870, 0.0000515138902046611451)];
    let (mut px, mut py, mut pz) = (0.0, 0.0, 0.0);
    for b in &c { px += b.vx * b.m; py += b.vy * b.m; pz += b.vz * b.m }
    c[0].vx = -px / k; c[0].vy = -py / k; c[0].vz = -pz / k;
    for _ in 0..n {
        for i in 0..5 {
            let (sol, sag) = c.split_at_mut(i + 1); let a = &mut sol[i];
            for b in sag {
                let (dx, dy, dz) = (a.x - b.x, a.y - b.y, a.z - b.z); let d2 = dx * dx + dy * dy + dz * dz; let g = 0.01 / (d2 * d2.sqrt());
                a.vx -= dx * b.m * g; a.vy -= dy * b.m * g; a.vz -= dz * b.m * g;
                b.vx += dx * a.m * g; b.vy += dy * a.m * g; b.vz += dz * a.m * g;
            }
        }
        for b in &mut c { b.x += 0.01 * b.vx; b.y += 0.01 * b.vy; b.z += 0.01 * b.vz }
    }
    c[0].x + c[1].y + c[2].z
}
#[inline(never)] fn matris(n: usize) -> f64 {
    let (mut a, mut b, mut c) = (vec![0.0; n * n], vec![0.0; n * n], vec![0.0; n * n]);
    for i in 0..n { for j in 0..n { a[i * n + j] = (i + j) as f64; b[i * n + j] = i as f64 - j as f64 } }
    for i in 0..n { for k in 0..n { let x = a[i * n + k]; for (p, q) in c[i * n..(i + 1) * n].iter_mut().zip(&b[k * n..(k + 1) * n]) { *p += x * q } } }
    c[n + 1] + c[n * n - 1]
}
#[inline(never)] fn mandel(n: i32) -> i64 {
    let mut t = 0;
    for i in 0..n { for j in 0..n {
        let cr = j as f64 * 3.0 / n as f64 - 2.0; let ci = i as f64 * 2.0 / n as f64 - 1.0; let (mut x, mut y, mut k) = (0.0, 0.0, 0);
        while k < 200 && x * x + y * y <= 4.0 { let z = x * x - y * y + cr; y = 2.0 * x * y + ci; x = z; k += 1 }
        t += k;
    } }
    t
}
#[inline(never)] fn sozluk(n: i64) -> i64 { let mut m = HashMap::new(); for i in 0..n { m.insert((i * 7919) % 1000003, i); } (0..n).map(|i| m[&((i * 7919) % 1000003)]).sum() }
#[inline(never)] fn iccarpim(a: &[f64], b: &[f64], r: i32) -> f64 { let mut t = 0.0; for _ in 0..r { for (x, y) in a.iter().zip(b) { t += x * y } } t }
#[inline(never)] fn siralama(n: usize) -> i64 { let mut x = 12345i64; let mut a: Vec<i64> = (0..n).map(|_| { x = (x * 1103515245 + 12345) % 2147483648; x }).collect(); a.sort_unstable(); a[0] + a[n / 2] * 2 + a[n - 1] }
enum Agac { Dal(Box<Agac>, Box<Agac>), Yaprak }
#[inline(never)] fn kur(d: i32) -> Agac { if d == 0 { Agac::Yaprak } else { Agac::Dal(Box::new(kur(d - 1)), Box::new(kur(d - 1))) } }
#[inline(never)] fn say(a: &Agac) -> i64 { match a { Agac::Dal(l, r) => 1 + say(l) + say(r), Agac::Yaprak => 1 } }
#[inline(never)] fn agaclar(d: i32, n: i32) -> i64 { (0..n).map(|_| say(&kur(d))).sum() }

fn main() {
    olc("fib", || fib(black_box(32)) as f64); olc("euler", || euler(black_box(10_000_000)) as f64); olc("elek", || elek(black_box(5_000_000)) as f64);
    olc("nbody", || nbody(black_box(200_000))); olc("matris", || matris(black_box(200))); olc("mandel", || mandel(black_box(400)) as f64); olc("sözlük", || sozluk(black_box(500_000)) as f64);
    let a: Vec<f64> = (0..1_000_000).map(|i| (i % 10) as f64).collect(); let b: Vec<f64> = (0..1_000_000).map(|i| (i % 7) as f64).collect();
    olc("iççarpım", || iccarpim(black_box(&a), black_box(&b), 20)); olc("sıralama", || siralama(black_box(500_000)) as f64); olc("ağaçlar", || agaclar(black_box(16), 10) as f64);
}
