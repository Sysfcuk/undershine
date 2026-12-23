//! Undershine rules and AI.
//!
//! Every board is a subset of one fixed 61-cell hexagon (radius 4), so a side's pieces are a single
//! `u64` and the neighbour tables are shared by every board.
//!
//! - Step to a neighbouring empty cell: the piece divides, and a copy grows there.
//! - Leap two cells: the piece moves, leaving its old cell empty.
//! - Every enemy next to the landing cell changes sides.
//! - If the side to move is stuck, the other side takes every empty cell and the game ends.
//! - It also ends when the board is full, a side is wiped out, or QUIET_LIMIT turns in a row were
//!   all leaps (strong players can otherwise trade leaps for ever without filling the board).
//!
//! On an *orbiting* board (see `Orbit`) the hexagon's rings also turn. Laid out as circles, with
//! ring r cut into 6r equal arcs, two cells share an edge exactly when they're neighbours in the
//! hexagon, and that stays true however far each ring has turned.
//!
//! On a *wild* board (see `Geo`) the hexagon has no edge. Copies of it tile the plane, so walking off
//! one side brings you back on another: every cell has six neighbours and nowhere is a corner. There,
//! too, an empty cell with one side's pieces all round it is theirs: it fills in by itself.
//!
//! On a *lit* board strings of lights run from cell to cell, wired in series. Land on a string and the
//! current runs from there both ways along it, turning every enemy it passes, until it meets a gap.

pub mod ai;

pub const N: usize = 61;
pub const QUIET_LIMIT: u32 = 24;

/// Axial coordinates of every cell: row by row, `r` then `q`.
pub const COORDS: [(i8, i8); N] = {
    let mut out = [(0i8, 0i8); N];
    let (mut i, mut r) = (0, -4i8);
    while r <= 4 {
        let mut q = -4i8;
        while q <= 4 {
            if q + r <= 4 && q + r >= -4 { out[i] = (q, r); i += 1; }
            q += 1;
        }
        r += 1;
    }
    out
};

const fn dist(a: usize, b: usize) -> i32 {
    let dq = COORDS[a].0 as i32 - COORDS[b].0 as i32;
    let dr = COORDS[a].1 as i32 - COORDS[b].1 as i32;
    (dq.abs() + dr.abs() + (dq + dr).abs()) / 2
}
/// The same, on a board that wraps round: the nearest of the seven copies of `b` that could be it.
const fn wrap(a: usize, b: usize) -> i32 {
    const S: [(i32, i32); 7] = [(0, 0), (9, -4), (4, 5), (-5, 9), (-9, 4), (-4, -5), (5, -9)];
    let (mut best, mut k) = (99, 0);
    while k < 7 {
        let dq = COORDS[a].0 as i32 - COORDS[b].0 as i32 + S[k].0;
        let dr = COORDS[a].1 as i32 - COORDS[b].1 as i32 + S[k].1;
        let d = (dq.abs() + dr.abs() + (dq + dr).abs()) / 2;
        if d < best { best = d; }
        k += 1;
    }
    best
}
const fn ring(d: i32, wild: bool) -> [u64; N] {
    let mut out = [0u64; N];
    let mut a = 0;
    while a < N {
        let mut b = 0;
        while b < N { if (if wild { wrap(a, b) } else { dist(a, b) }) == d { out[a] |= 1 << b; } b += 1; }
        a += 1;
    }
    out
}
pub const NEAR: [u64; N] = ring(1, false);
pub const FAR: [u64; N] = ring(2, false);

/// Who is next to whom, whether surrounded gaps fill in, and the way the current runs from each cell
/// (`runs`: for each cell, the cells along each string in each direction, nearest first).
pub struct Geo { pub near: [u64; N], pub far: [u64; N], pub fills: bool, pub runs: Vec<Vec<Vec<u8>>> }
pub static FLAT: Geo = Geo { near: NEAR, far: FAR, fills: false, runs: Vec::new() };
pub static WILD: Geo = Geo { near: ring(1, true), far: ring(2, true), fills: true, runs: Vec::new() };
impl Geo {
    /// A flat board with these strings of lights on it. A string that ends where it began is a loop.
    pub fn lit(strings: &[Vec<u8>]) -> Geo {
        let mut runs = vec![Vec::new(); N];
        for s in strings {
            let looped = s.len() > 3 && s[0] == s[s.len() - 1];
            let s = if looped { &s[..s.len() - 1] } else { &s[..] };
            for (k, &c) in s.iter().enumerate() {
                let (on, back): (Vec<u8>, Vec<u8>) = if looped {
                    let n = s.len(); ((1..n).map(|j| s[(k + j) % n]).collect(), (1..n).map(|j| s[(k + n - j) % n]).collect())
                } else { (s[k + 1..].to_vec(), s[..k].iter().rev().copied().collect()) };
                for r in [on, back] { if !r.is_empty() { runs[c as usize].push(r); } }
            }
        }
        Geo { near: NEAR, far: FAR, fills: false, runs }
    }
    /// Every piece the current reaches from `t`, given which cells have a piece on them.
    #[inline]
    pub fn current(&self, t: usize, taken: u64) -> u64 {
        let mut o = 0;
        if let Some(rs) = self.runs.get(t) { for r in rs { for &c in r { if taken >> c & 1 == 0 { break; } o |= 1 << c; } } }
        o
    }
    /// The enemies that turn when `mine` lands on `t`.
    #[inline]
    pub fn turns(&self, t: usize, mine: u64, foe: u64) -> u64 { (self.near[t] | self.current(t, mine | foe)) & foe }
    #[inline]
    pub fn spread(&self, mut m: u64) -> u64 { let mut o = 0; while m != 0 { o |= self.near[m.trailing_zeros() as usize]; m &= m - 1; } o }
    #[inline]
    pub fn spread_far(&self, mut m: u64) -> u64 { let mut o = 0; while m != 0 { o |= self.far[m.trailing_zeros() as usize]; m &= m - 1; } o }
    /// The empty cells that have only `mine` around them.
    pub fn enclosed(&self, mine: u64, foe: u64, board: u64) -> u64 {
        if !self.fills { return 0; }
        let empty = board & !(mine | foe);
        Bits(empty & self.spread(mine)).filter(|&i| self.near[i] & board & !mine == 0).fold(0, |m, i| m | 1 << i)
    }
}

/// Every cell touching the set.
#[inline]
pub fn spread(mut m: u64) -> u64 { let mut o = 0; while m != 0 { o |= NEAR[m.trailing_zeros() as usize]; m &= m - 1; } o }
#[inline]
pub fn spread_far(mut m: u64) -> u64 { let mut o = 0; while m != 0 { o |= FAR[m.trailing_zeros() as usize]; m &= m - 1; } o }

// ------------------------------------------------------------------------------------------ orbits
pub const RINGS: usize = 5;
const fn find(q: i32, r: i32) -> usize { let mut i = 0; while i < N { if COORDS[i].0 as i32 == q && COORDS[i].1 as i32 == r { return i; } i += 1; } N }
/// The cells of each ring in order round the circle (ring 0 is the centre).
pub const LOOP: [[u8; 24]; RINGS] = {
    const D: [(i32, i32); 6] = [(1, 0), (0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1)];
    let mut out = [[0u8; 24]; RINGS];
    out[0][0] = find(0, 0) as u8;
    let mut r = 1;
    while r < RINGS {
        let mut k = 0;
        while k < 6 * r {
            let (s, j) = (k / r, (k % r) as i32);
            let (a, b) = (D[s], D[(s + 2) % 6]);
            out[r][k] = find(a.0 * r as i32 + b.0 * j, a.1 * r as i32 + b.1 * j) as u8;
            k += 1;
        }
        r += 1;
    }
    out
};
pub const RING: [u64; RINGS] = {
    let mut out = [0u64; RINGS];
    out[0] = 1 << LOOP[0][0];
    let mut r = 1;
    while r < RINGS { let mut k = 0; while k < 6 * r { out[r] |= 1 << LOOP[r][k]; k += 1; } r += 1; }
    out
};

/// How a board moves: after every `EVERY`th move each ring turns one place by its `spin`, and a ring
/// whose number is up (`falls`: the turning on which it goes, 0 for never) is lost with all on it.
#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub struct Orbit { pub spin: [i8; RINGS], pub falls: [u8; RINGS] }
pub const EVERY: u32 = 3; // odd, so the two sides take it in turns to move just before a turning
impl Orbit {
    pub fn still(&self) -> bool { *self == Orbit::default() }
    /// From the page: four bits a ring for the spins (plus one), eight for the falls. Ring 1 lowest.
    pub fn unpack(spins: u32, falls: u32) -> Orbit {
        let mut o = Orbit::default();
        for r in 1..RINGS { o.spin[r] = (spins >> (4 * (r - 1)) & 15) as i8 - 1; o.falls[r] = (falls >> (8 * (r - 1))) as u8; }
        o
    }
    pub fn turned(&self, m: u64) -> u64 {
        let mut o = m & RING[0];
        for r in 1..RINGS {
            if m & RING[r] == 0 { continue; }
            let n = 6 * r as i32;
            for k in 0..n { if m >> LOOP[r][k as usize] & 1 == 1 { o |= 1 << LOOP[r][(k + self.spin[r] as i32).rem_euclid(n) as usize]; } }
        }
        o
    }
    /// Every ring that has gone by the `n`th turning.
    pub fn fallen(&self, n: u32) -> u64 { (1..RINGS).filter(|&r| self.falls[r] > 0 && self.falls[r] as u32 <= n).fold(0, |m, r| m | RING[r]) }
}

pub struct Bits(pub u64);
impl Iterator for Bits {
    type Item = usize;
    #[inline]
    fn next(&mut self) -> Option<usize> {
        if self.0 == 0 { return None; }
        let i = self.0.trailing_zeros() as usize;
        self.0 &= self.0 - 1;
        Some(i)
    }
}

/// A position from the point of view of the side to move.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub struct Pos { pub me: u64, pub foe: u64 }

#[derive(Clone, Copy, PartialEq, Eq, Debug, Default)]
pub struct Move { pub from: u8, pub to: u8 }

impl Pos {
    /// Play a move; the result is from the other side's point of view.
    #[inline]
    pub fn play(self, m: Move) -> Pos { self.play_on(&FLAT, m, 0) }
    #[inline]
    pub fn play_on(self, g: &Geo, m: Move, board: u64) -> Pos {
        let (f, t) = (m.from as usize, m.to as usize);
        let keep = if g.near[f] >> t & 1 == 1 { self.me } else { self.me & !(1 << f) };
        let flips = g.turns(t, keep, self.foe); // (leaping off a string leaves a gap in it)
        let (mine, foe) = (keep | flips | 1 << t, self.foe & !flips);
        Pos { me: foe, foe: mine | g.enclosed(mine, foe, board) }
    }
    #[inline]
    pub fn stuck(self, board: u64) -> bool { self.stuck_on(&FLAT, board) }
    #[inline]
    pub fn stuck_on(self, g: &Geo, board: u64) -> bool {
        let e = board & !(self.me | self.foe);
        g.spread(self.me) & e == 0 && g.spread_far(self.me) & e == 0
    }
}

// ------------------------------------------------------------------------------- WebAssembly API
// Stateless: the page owns the position and passes it in.

/// Cells a piece can reach.
#[no_mangle] pub extern "C" fn targets(from: u32, me: u64, foe: u64, board: u64) -> u64 {
    if me >> from & 1 == 0 { return 0; }
    (NEAR[from as usize] | FAR[from as usize]) & board & !(me | foe)
}
#[no_mangle] pub extern "C" fn near(i: u32) -> u64 { NEAR[i as usize] }
#[no_mangle] pub extern "C" fn stuck(me: u64, foe: u64, board: u64) -> u32 { Pos { me, foe }.stuck(board) as u32 }
/// The AI's move: `from << 8 | to`, or -1. `skill` is 0..=100 (see `ai::Style`).
#[no_mangle] pub extern "C" fn think(me: u64, foe: u64, board: u64, skill: u32, seed: u32) -> i32 {
    match ai::choose(Pos { me, foe }, board, skill as f32, seed as u64) { Some(m) => (m.from as i32) << 8 | m.to as i32, None => -1 }
}

// The same again for wild boards, with what fills in after a move.
#[no_mangle] pub extern "C" fn wild_targets(from: u32, me: u64, foe: u64, board: u64) -> u64 {
    if me >> from & 1 == 0 { return 0; }
    (WILD.near[from as usize] | WILD.far[from as usize]) & board & !(me | foe)
}
#[no_mangle] pub extern "C" fn wild_near(i: u32) -> u64 { WILD.near[i as usize] }
#[no_mangle] pub extern "C" fn wild_stuck(me: u64, foe: u64, board: u64) -> u32 { Pos { me, foe }.stuck_on(&WILD, board) as u32 }
#[no_mangle] pub extern "C" fn wild_enclosed(me: u64, foe: u64, board: u64) -> u64 { WILD.enclosed(me, foe, board) }
#[no_mangle] pub extern "C" fn wild_think(me: u64, foe: u64, board: u64, skill: u32, seed: u32) -> i32 {
    match ai::choose_wild(Pos { me, foe }, board, skill as f32, seed as u64) { Some(m) => (m.from as i32) << 8 | m.to as i32, None => -1 }
}

// Lit boards: tell it the strings (cell by cell, `fresh` at the start of each), then ask as usual.
#[derive(Default)]
struct Lamps { strings: Vec<Vec<u8>>, geo: Option<Geo> }
thread_local! { static LAMPS: std::cell::RefCell<Lamps> = Default::default(); }
#[no_mangle] pub extern "C" fn lit_clear() { LAMPS.with(|l| *l.borrow_mut() = Lamps::default()) }
#[no_mangle] pub extern "C" fn lit_add(cell: u32, fresh: u32) {
    LAMPS.with(|l| { let mut l = l.borrow_mut(); if fresh != 0 || l.strings.is_empty() { l.strings.push(Vec::new()); } l.strings.last_mut().unwrap().push((cell as u8).min(N as u8 - 1)); l.geo = None; })
}
fn lamps<T>(f: impl FnOnce(&Geo) -> T) -> T { LAMPS.with(|l| { let l = &mut *l.borrow_mut(); let s = &l.strings; f(l.geo.get_or_insert_with(|| Geo::lit(s))) }) }
/// What a move would turn.
#[no_mangle] pub extern "C" fn lit_turns(from: u32, to: u32, me: u64, foe: u64) -> u64 {
    lamps(|g| g.turns(to as usize, if g.near[from as usize] >> to & 1 == 1 { me } else { me & !(1 << from) }, foe))
}
#[no_mangle] pub extern "C" fn lit_think(me: u64, foe: u64, board: u64, skill: u32, seed: u32) -> i32 {
    match lamps(|g| ai::choose_lit(g, Pos { me, foe }, board, skill as f32, seed as u64)) { Some(m) => (m.from as i32) << 8 | m.to as i32, None => -1 }
}

/// An orbiting board after its `n`th turning; use it for each side's pieces and for the cells.
#[no_mangle] pub extern "C" fn turned(m: u64, spins: u32, falls: u32, n: u32) -> u64 { let o = Orbit::unpack(spins, falls); o.turned(m) & !o.fallen(n) }
/// `think` on an orbiting board, `clock` moves into the game.
#[no_mangle] pub extern "C" fn think_orbit(me: u64, foe: u64, board: u64, skill: u32, seed: u32, spins: u32, falls: u32, clock: u32) -> i32 {
    match ai::choose_orbit(Pos { me, foe }, board, skill as f32, seed as u64, Orbit::unpack(spins, falls), clock) { Some(m) => (m.from as i32) << 8 | m.to as i32, None => -1 }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn at(q: i8, r: i8) -> usize { COORDS.iter().position(|&c| c == (q, r)).unwrap() }
    const ALL: u64 = (1 << N) - 1;

    #[test]
    fn wild_boards_have_no_edge() {
        for i in 0..N {
            assert_eq!((WILD.near[i].count_ones(), WILD.far[i].count_ones()), (6, 12));
            assert_eq!(WILD.near[i] & WILD.far[i], 0);
            assert_eq!(NEAR[i] & !WILD.near[i], 0); // everything that touched still does
            for j in Bits(WILD.near[i]) { assert!(WILD.near[j] >> i & 1 == 1); assert_eq!((WILD.near[i] & WILD.near[j]).count_ones(), 2); }
        }
    }
    #[test]
    fn surrounded_gaps_fill_in() {
        let c = at(4, 0); // a corner of the flat board, but not of this one
        let round: Vec<usize> = Bits(WILD.near[c]).collect();
        let all = WILD.near[c];
        assert_eq!(WILD.enclosed(all, 0, ALL), 1 << c);
        assert_eq!(WILD.enclosed(all & !(1 << round[0]), 1 << round[0], ALL), 0);
        assert_eq!(FLAT.enclosed(NEAR[at(0, 0)], 0, ALL), 0);
        // leaping out of the middle of your own ground leaves nothing behind
        let to = Bits(WILD.far[c]).next().unwrap();
        let n = Pos { me: all | 1 << c, foe: 0 }.play_on(&WILD, Move { from: c as u8, to: to as u8 }, ALL);
        assert_eq!(n.foe, all | 1 << c | 1 << to);
    }
    #[test]
    fn wild_games_finish() {
        for seed in 0..6u64 {
            let s: u64 = [at(3, 0), at(-3, 3), at(0, -3)].iter().fold(0, |m, &i| m | 1 << i);
            let t: u64 = [at(-3, 0), at(3, -3), at(0, 3)].iter().fold(0, |m, &i| m | 1 << i);
            let (mut p, mut n, mut quiet) = (Pos { me: s, foe: t }, 0, 0);
            while !p.stuck_on(&WILD, ALL) && quiet < QUIET_LIMIT {
                let m = ai::choose_wild(p, ALL, 40.0, seed * 1000 + n).unwrap();
                assert!(p.me >> m.from & 1 == 1 && (p.me | p.foe) >> m.to & 1 == 0 && (WILD.near[m.from as usize] | WILD.far[m.from as usize]) >> m.to & 1 == 1);
                quiet = if WILD.near[m.from as usize] >> m.to & 1 == 1 { 0 } else { quiet + 1 };
                p = p.play_on(&WILD, m, ALL); n += 1; assert!(p.me & p.foe == 0 && n < 400);
            }
        }
    }

    #[test]
    fn current_runs_to_the_first_gap() {
        let row: Vec<u8> = (-4..=4).map(|q| at(q, 0) as u8).collect();
        let g = Geo::lit(&[row]);
        let m = |v: &[i8]| v.iter().fold(0u64, |m, &q| m | 1 << at(q, 0));
        // from the middle: through friends, up to the gap at 3; nothing the other way past the gap at -2
        assert_eq!(g.turns(at(0, 0), m(&[1]), m(&[2, 4, -1, -3])), m(&[2, -1]));
        // a leap along the string leaves a gap behind it, which stops the current
        let p = Pos { me: m(&[-2]), foe: m(&[-3, -1, 1, 2]) };
        let n = p.play_on(&g, Move { from: at(-2, 0) as u8, to: at(0, 0) as u8 }, ALL);
        assert_eq!((n.foe, n.me), (m(&[-1, 0, 1, 2]), m(&[-3])));
        // off the string it's the ordinary game
        assert_eq!(g.turns(at(0, 2), 0, m(&[1, 2])), 0);
        // round a loop, both ways; one gap anywhere still leaves it all lit
        let l: Vec<u8> = LOOP[2][..12].iter().copied().chain([LOOP[2][0]]).collect();
        let g = Geo::lit(&[l]); let t = LOOP[2][0] as usize;
        assert_eq!(g.turns(t, 0, RING[2] & !(1 << t) & !(1 << LOOP[2][5])), RING[2] & !(1 << t) & !(1 << LOOP[2][5]));
        assert_eq!(g.turns(t, 0, RING[2] & !(1 << t) & !(1 << LOOP[2][2]) & !(1 << LOOP[2][9])).count_ones(), 3);
    }

    #[test] fn rings() {
        assert_eq!(NEAR[at(0, 0)].count_ones(), 6);
        assert_eq!(FAR[at(0, 0)].count_ones(), 12);
        assert_eq!(NEAR[at(4, 0)].count_ones(), 3);
        for a in 0..N { for b in 0..N { assert_eq!(NEAR[a] >> b & 1, NEAR[b] >> a & 1); } }
    }
    #[test] fn step_divides_and_leap_moves() {
        let p = Pos { me: 1 << at(0, 0), foe: 1 << at(3, 0) };
        let step = p.play(Move { from: at(0, 0) as u8, to: at(1, 0) as u8 });
        assert_eq!(step.foe.count_ones(), 2);
        assert_eq!(step.me.count_ones(), 1);
        let leap = p.play(Move { from: at(0, 0) as u8, to: at(2, 0) as u8 });
        assert_eq!(leap.foe, 1 << at(2, 0) | 1 << at(3, 0)); // moved, and turned its neighbour
        assert_eq!(leap.me, 0);
    }
    #[test] fn stuck_when_walled_in() {
        let corner = 1u64 << at(4, 0);
        let wall = NEAR[at(4, 0)] | FAR[at(4, 0)];
        assert!(Pos { me: corner, foe: wall }.stuck(ALL));
        assert!(!Pos { me: wall, foe: corner }.stuck(ALL));
    }
    #[test] fn ai_is_legal_at_every_skill() {
        for skill in [0, 15, 40, 70, 90] {
            let mut p = Pos { me: 1 << at(4, 0) | 1 << at(-4, 4), foe: 1 << at(-4, 0) | 1 << at(4, -4) };
            for seed in 0..12 {
                let Some(m) = ai::choose(p, ALL, skill as f32, seed) else { break };
                assert!(targets(m.from as u32, p.me, p.foe, ALL) >> m.to & 1 == 1);
                p = p.play(m);
            }
        }
    }
    #[test] fn arcs_that_touch_are_neighbours() {
        // cut ring r into 6r equal arcs: cells of adjacent rings are neighbours exactly when their arcs overlap
        for r in 1..4usize { for k in 0..6 * r { for m in 0..6 * (r + 1) {
            let (a, b) = (LOOP[r][k] as usize, LOOP[r + 1][m] as usize);
            // compare centres as fractions of a turn, over the common denominator 12 r (r+1)
            let full = 12 * r as i32 * (r as i32 + 1);
            let d = (2 * k as i32 * (r as i32 + 1) - 2 * m as i32 * r as i32).rem_euclid(full); let d = d.min(full - d);
            assert_eq!(NEAR[a] >> b & 1 == 1, d < 2 * r as i32 + 1, "ring {r} cell {k} and {m}");
        } } for k in 0..6 * r { assert!(NEAR[LOOP[r][k] as usize] >> LOOP[r][(k + 1) % (6 * r)] & 1 == 1); } }
        assert_eq!(RING.iter().fold(0, |a, b| a | b), ALL);
    }
    #[test] fn rings_come_full_circle() {
        let o = Orbit { spin: [0, 1, -1, 1, -1], falls: [0; 5] };
        let m = 0x0123_4567_89AB_CDEFu64 & ALL;
        let mut x = m;
        for n in 1..=72 { x = o.turned(x); assert_eq!(x.count_ones(), m.count_ones()); if n < 72 { assert_ne!(x, m); } }
        assert_eq!(x, m); // 72 is the least number that 6, 12, 18 and 24 all divide
        assert_eq!(Orbit { spin: [0; 5], falls: [0, 4, 9, 0, 0] }.fallen(9), RING[1] | RING[2]);
    }
    #[test] fn ai_gets_off_a_falling_ring() {
        // one piece on the inner ring with a last move before it goes: a leap to safety, not a step that stays
        let o = Orbit { spin: [0, 1, 1, 1, 1], falls: [0, 1, 0, 0, 0] };
        let p = Pos { me: 1 << LOOP[1][0] , foe: 1 << LOOP[4][12] };
        let m = ai::choose_orbit(p, ALL & !RING[0], 100.0, 3, o, 2).unwrap();
        assert_eq!(RING[1] >> m.to & 1, 0);
    }
    #[test] fn orbit_games_finish() {
        let o = Orbit { spin: [0, 1, 1, 1, 1], falls: [0, 4, 10, 0, 0] };
        for seed in 0..6 {
            let (mut board, mut clock) = (ALL & !RING[0], 0u32);
            let mut p = Pos { me: 1 << at(4, 0) | 1 << at(-4, 4) | 1 << at(0, -4), foe: 1 << at(-4, 0) | 1 << at(4, -4) | 1 << at(0, 4) };
            while clock < 200 {
                let Some(m) = ai::choose_orbit(p, board, [10.0, 60.0][clock as usize % 2], seed * 50 + clock as u64, o, clock) else { break };
                assert!(targets(m.from as u32, p.me, p.foe, board) >> m.to & 1 == 1);
                p = p.play(m); clock += 1;
                if board & !(p.me | p.foe) == 0 { break; }
                if clock % EVERY == 0 { let gone = o.fallen(clock / EVERY); board = o.turned(board) & !gone; p = Pos { me: o.turned(p.me) & !gone, foe: o.turned(p.foe) & !gone }; }
                assert_eq!((p.me | p.foe) & !board, 0); assert_eq!(p.me & p.foe, 0);
            }
            assert!(clock < 200);
        }
    }
    #[test] fn takes_the_win() {
        // one leap wipes the enemy out
        let p = Pos { me: 1 << at(0, 0) , foe: 1 << at(3, 0) };
        let m = ai::choose(p, ALL, 100.0, 1).unwrap();
        assert_eq!(p.play(m).me, 0);
    }
}
