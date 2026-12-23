//! Measures the AI: each skill against the next one down, on several boards, both colours.
//!   cargo run --release --bin arena -- [games per pairing] [a b]
//! ORBIT=1 plays on turning, falling rings instead, and WILD=1 on boards with no edge.
use std::time::Instant;
use undershine::{ai, Geo, FLAT, WILD, Orbit, Pos, COORDS, EVERY, N, QUIET_LIMIT, RING};

fn start(wild: bool) -> (u64, u64) {
    let at = |q: i8, r: i8| 1u64 << COORDS.iter().position(|&c| c == (q, r)).unwrap();
    if wild { return (at(3, 0) | at(-3, 3) | at(0, -3), at(-3, 0) | at(3, -3) | at(0, 3)); }
    (at(4, 0) | at(-4, 4) | at(0, -4), at(-4, 0) | at(4, -4) | at(0, 4))
}
/// +1 if `a` (moving first) wins, -1 if it loses.
pub fn game(mut board: u64, orbit: Orbit, wild: bool, skill: [f32; 2], seed: u64, slow: &mut f64) -> i32 {
    let (a, b) = start(wild); let g: &'static Geo = if wild { &WILD } else { &FLAT };
    let think = |p: Pos, board: u64, skill: f32, seed: u64, clock: u32| if wild { ai::choose_wild(p, board, skill, seed) } else { ai::choose_orbit(p, board, skill, seed, orbit, clock) }.unwrap();
    let mut p = Pos { me: a & board, foe: b & board };
    let (mut ply, mut quiet) = (0usize, 0);
    // four random moves first: two careful players would otherwise repeat one game over and over
    let turn = |p: &mut Pos, board: &mut u64, clock: u32| if !orbit.still() && clock % EVERY == 0 { let gone = orbit.fallen(clock / EVERY); *board = orbit.turned(*board) & !gone; *p = Pos { me: orbit.turned(p.me) & !gone, foe: orbit.turned(p.foe) & !gone }; };
    for k in 0..4 { let m = think(p, board, 0.0, (seed / 6) * 131 + k, k as u32); p = p.play_on(g, m, board); turn(&mut p, &mut board, k as u32 + 1); }
    loop {
        let e = board & !(p.me | p.foe);
        let who = if ply % 2 == 0 { 1 } else { -1 };
        let d = p.me.count_ones() as i32 - p.foe.count_ones() as i32;
        if p.me == 0 || p.stuck_on(g, board) { return who * (d - e.count_ones() as i32).signum(); }
        if e == 0 || quiet >= QUIET_LIMIT { return who * d.signum(); }
        let t = Instant::now();
        let m = think(p, board, skill[ply % 2], seed * 997 + ply as u64, ply as u32 + 4);
        *slow = slow.max(t.elapsed().as_secs_f64() * 1e3);
        let n = p.play_on(g, m, board);
        quiet = if (n.me | n.foe).count_ones() == (p.me | p.foe).count_ones() { quiet + 1 } else { 0 };
        p = n; ply += 1;
        if board & !(p.me | p.foe) != 0 { turn(&mut p, &mut board, ply as u32 + 4); }
    }
}
/// LEN=1 arena [games] [skills…] [boards…]: how long games between equals last, how often they end in a wipe-out, and what moving first is worth.
fn lengths(games: u64) {
    // boards come from the game itself, as name:cells:first:second (bit masks), with strings of lights after that as a-b-c/d-e-f
    let lit = |v: &Vec<&str>| v.get(4).map(|s| Geo::lit(&s.split('/').map(|s| s.split('-').map(|c| c.parse().unwrap()).collect()).collect::<Vec<Vec<u8>>>()));
    let mut starts: Vec<(String, Option<Geo>, u64, u64, u64)> = std::env::args().skip(2).filter(|a| a.contains(':')).map(|a| { let v: Vec<&str> = a.split(':').collect(); let n = |k: usize| v[k].parse().unwrap(); (v[0].into(), lit(&v), n(1), n(2), n(3)) }).collect(); let flat = starts.is_empty();
    let skills: Vec<f32> = std::env::args().skip(2).filter_map(|a| a.parse().ok()).collect();
    if starts.is_empty() { let (a, b) = start(false); starts.push(("flat corners".into(), None, (1 << N) - 1, a, b)); }
    let cores = std::thread::available_parallelism().map_or(4, |c| c.get().saturating_sub(2).max(1)) as u64;
    if std::env::var("LADDER").is_ok() { // does playing better still win? (each skill against the one before it in the list)
        for (name, geo, board, a, b) in &starts { let g = geo.as_ref().unwrap_or(if flat { &FLAT } else { &WILD });
            for w in skills.windows(2) { let pts: i32 = std::thread::scope(|sc| { let hands: Vec<_> = (0..cores).map(|c| sc.spawn(move || (c..games).step_by(cores as usize).map(|s| if s % 2 == 0 { length(g, *board, *a, *b, [w[1], w[0]], s).2 } else { -length(g, *board, *a, *b, [w[0], w[1]], s).2 }).sum::<i32>())).collect(); hands.into_iter().map(|h| h.join().unwrap()).sum() });
                println!("{name:<13} skill {:>3} beats {:>3}: {:>3}%", w[1], w[0], (pts + games as i32) * 50 / games as i32); } }
        return;
    }
    for (name, geo, board, a, b) in &starts { let (g, board, a, b) = (geo.as_ref().unwrap_or(if flat { &FLAT } else { &WILD }), *board, *a, *b);
        for &skill in &skills {
            let mut all: Vec<(usize, bool, i32, u32)> = std::thread::scope(|sc| { let hands: Vec<_> = (0..cores).map(|c| sc.spawn(move || (c..games).step_by(cores as usize).map(|s| length(g, board, a, b, [skill; 2], s)).collect::<Vec<_>>())).collect(); hands.into_iter().flat_map(|h| h.join().unwrap()).collect() });
            all.sort_by_key(|x| x.3); let n = all.len(); let takes = (all[n / 2].3, all[n * 9 / 10].3); all.sort(); let pc = |k: usize| k * 100 / n;
            println!("{name:<13} skill {skill:>2}: plies {:>3} / {:>3} / {:>3}   wiped out {:>3}%   under 20 plies {:>3}%   first wins {:>3}%   biggest take {:>2} / {:>2}", all[n / 10].0, all[n / 2].0, all[n * 9 / 10].0, pc(all.iter().filter(|x| x.1).count()), pc(all.iter().filter(|x| x.0 < 20).count()), pc(all.iter().filter(|x| x.2 > 0).count()), takes.0, takes.1);
        }
    }
}
fn length(g: &Geo, board: u64, a: u64, b: u64, skill: [f32; 2], seed: u64) -> (usize, bool, i32, u32) {
    let mut top = 0; let mut p = Pos { me: a, foe: b }; let (mut ply, mut quiet) = (0usize, 0);
    loop {
        let e = board & !(p.me | p.foe); let who = if ply % 2 == 0 { 1 } else { -1 }; let d = p.me.count_ones() as i32 - p.foe.count_ones() as i32;
        if p.me == 0 || p.stuck_on(g, board) { return (ply, p.me == 0, who * (d - e.count_ones() as i32).signum(), top); }
        if e == 0 || quiet >= QUIET_LIMIT { return (ply, false, who * d.signum(), top); }
        let m = ai::choose_lit(g, p, board, skill[ply % 2], seed * 997 + ply as u64).unwrap();
        let n = p.play_on(g, m, board); top = top.max(p.foe.count_ones() - n.me.count_ones()); quiet = if (n.me | n.foe).count_ones() == (p.me | p.foe).count_ones() { quiet + 1 } else { 0 }; p = n; ply += 1;
    }
}
fn main() {
    if std::env::var("LEN").is_ok() { return lengths(std::env::args().nth(1).map_or(120, |a| a.parse().unwrap())); }
    let args: Vec<f32> = std::env::args().skip(1).map(|a| a.parse().unwrap()).collect();
    let games = args.first().copied().unwrap_or(40.0) as u64;
    let ladder = [0., 10., 20., 30., 40., 50., 60., 70., 80., 90., 100.];
    let pairs: Vec<(f32, f32)> = if args.len() >= 3 { vec![(args[1], args[2])] } else { ladder.windows(2).map(|w| (w[1], w[0])).collect() };
    let holes = |hs: &[(i8, i8)]| hs.iter().fold((1u64 << N) - 1, |b, h| b & !(1 << COORDS.iter().position(|c| c == h).unwrap()));
    let ringed = std::env::var("ORBIT").is_ok(); let wild = std::env::var("WILD").is_ok();
    let orbits = if ringed { let s = |falls| Orbit { spin: [0, 1, 1, 1, 1], falls }; [s([0; 5]), s([0, 4, 10, 0, 0]), Orbit { spin: [0, 1, -1, 1, -1], falls: [0; 5] }] } else { [Orbit::default(); 3] };
    let boards = if ringed { [holes(&[]) & !RING[0]; 3] } else { [holes(&[]), holes(&[(0, 0), (2, -1), (-2, 1)]), holes(&[(2, 0), (-2, 0), (0, 2), (0, -2)])] };
    let cores = std::thread::available_parallelism().map_or(4, |c| c.get().saturating_sub(2).max(1)) as u64;
    for (hi, lo) in pairs {
        let total: Vec<(f32, f64)> = std::thread::scope(|sc| {
            let hands: Vec<_> = (0..cores).map(|c| sc.spawn(move || {
                let (mut pts, mut slow) = (0.0, 0.0f64);
                for g in (c..games).step_by(cores as usize) {
                    let (b, o) = (boards[g as usize % 3], orbits[g as usize % 3]);
                    let r = if g / 3 % 2 == 0 { game(b, o, wild, [hi, lo], g, &mut slow) } else { -game(b, o, wild, [lo, hi], g, &mut slow) };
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
