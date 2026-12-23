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

/// Who is next to whom, and whether surrounded gaps fill in.
pub struct Geo { pub near: [u64; N], pub far: [u64; N], pub fills: bool }
pub static FLAT: Geo = Geo { near: NEAR, far: FAR, fills: false };
pub static WILD: Geo = Geo { near: ring(1, true), far: ring(2, true), fills: true };
impl Geo {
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
        let flips = g.near[t] & self.foe;
        let keep = if g.near[f] >> t & 1 == 1 { self.me } else { self.me & !(1 << f) };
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
