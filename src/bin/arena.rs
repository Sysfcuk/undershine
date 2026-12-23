//! Measures the AI: each skill against the next one down, on several boards, both colours.
//!   cargo run --release --bin arena -- [games per pairing] [a b]
//! ORBIT=1 plays on turning, falling rings instead.
use std::time::Instant;
use undershine::{ai, Orbit, Pos, COORDS, EVERY, N, QUIET_LIMIT, RING};

fn start() -> (u64, u64) {
    let at = |q: i8, r: i8| 1u64 << COORDS.iter().position(|&c| c == (q, r)).unwrap();
    (at(4, 0) | at(-4, 4) | at(0, -4), at(-4, 0) | at(4, -4) | at(0, 4))
}
/// +1 if `a` (moving first) wins, -1 if it loses.
pub fn game(mut board: u64, orbit: Orbit, skill: [f32; 2], seed: u64, slow: &mut f64) -> i32 {
    let (a, b) = start();
    let mut p = Pos { me: a & board, foe: b & board };
    let (mut ply, mut quiet) = (0usize, 0);
    // four random moves first: two careful players would otherwise repeat one game over and over
    let turn = |p: &mut Pos, board: &mut u64, clock: u32| if !orbit.still() && clock % EVERY == 0 { let gone = orbit.fallen(clock / EVERY); *board = orbit.turned(*board) & !gone; *p = Pos { me: orbit.turned(p.me) & !gone, foe: orbit.turned(p.foe) & !gone }; };
    for k in 0..4 { let m = ai::choose(p, board, 0.0, (seed / 6) * 131 + k).unwrap(); p = p.play(m); turn(&mut p, &mut board, k as u32 + 1); }
    loop {
        let e = board & !(p.me | p.foe);
        let who = if ply % 2 == 0 { 1 } else { -1 };
        let d = p.me.count_ones() as i32 - p.foe.count_ones() as i32;
        if p.me == 0 || p.stuck(board) { return who * (d - e.count_ones() as i32).signum(); }
        if e == 0 || quiet >= QUIET_LIMIT { return who * d.signum(); }
        let t = Instant::now();
        let m = ai::choose_orbit(p, board, skill[ply % 2], seed * 997 + ply as u64, orbit, ply as u32 + 4).unwrap();
        *slow = slow.max(t.elapsed().as_secs_f64() * 1e3);
        let n = p.play(m);
        quiet = if (n.me | n.foe).count_ones() == (p.me | p.foe).count_ones() { quiet + 1 } else { 0 };
        p = n; ply += 1;
        if board & !(p.me | p.foe) != 0 { turn(&mut p, &mut board, ply as u32 + 4); }
    }
}
fn main() {
    let args: Vec<f32> = std::env::args().skip(1).map(|a| a.parse().unwrap()).collect();
    let games = args.first().copied().unwrap_or(40.0) as u64;
    let ladder = [0., 10., 20., 30., 40., 50., 60., 70., 80., 90., 100.];
    let pairs: Vec<(f32, f32)> = if args.len() >= 3 { vec![(args[1], args[2])] } else { ladder.windows(2).map(|w| (w[1], w[0])).collect() };
    let holes = |hs: &[(i8, i8)]| hs.iter().fold((1u64 << N) - 1, |b, h| b & !(1 << COORDS.iter().position(|c| c == h).unwrap()));
    let ringed = std::env::var("ORBIT").is_ok();
    let orbits = if ringed { let s = |falls| Orbit { spin: [0, 1, 1, 1, 1], falls }; [s([0; 5]), s([0, 4, 10, 0, 0]), Orbit { spin: [0, 1, -1, 1, -1], falls: [0; 5] }] } else { [Orbit::default(); 3] };
    let boards = if ringed { [holes(&[]) & !RING[0]; 3] } else { [holes(&[]), holes(&[(0, 0), (2, -1), (-2, 1)]), holes(&[(2, 0), (-2, 0), (0, 2), (0, -2)])] };
    let cores = std::thread::available_parallelism().map_or(4, |c| c.get().saturating_sub(2).max(1)) as u64;
    for (hi, lo) in pairs {
        let total: Vec<(f32, f64)> = std::thread::scope(|sc| {
            let hands: Vec<_> = (0..cores).map(|c| sc.spawn(move || {
                let (mut pts, mut slow) = (0.0, 0.0f64);
                for g in (c..games).step_by(cores as usize) {
                    let (b, o) = (boards[g as usize % 3], orbits[g as usize % 3]);
                    let r = if g / 3 % 2 == 0 { game(b, o, [hi, lo], g, &mut slow) } else { -game(b, o, [lo, hi], g, &mut slow) };
                    pts += (r + 1) as f32 / 2.0;
                }
                (pts, slow)
            })).collect();
            hands.into_iter().map(|h| h.join().unwrap()).collect()
        });
        let (pts, slow) = total.iter().fold((0.0, 0.0f64), |a, b| (a.0 + b.0, a.1.max(b.1)));
        println!("skill {hi:>3} beats {lo:>3}: {:>5.1}%   slowest move {slow:.0} ms", pts / games as f32 * 100.0);
    }
}
