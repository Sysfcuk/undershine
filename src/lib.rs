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
const fn ring(d: i32) -> [u64; N] {
    let mut out = [0u64; N];
    let mut a = 0;
    while a < N {
        let mut b = 0;
        while b < N { if dist(a, b) == d { out[a] |= 1 << b; } b += 1; }
        a += 1;
    }
    out
}
pub const NEAR: [u64; N] = ring(1);
pub const FAR: [u64; N] = ring(2);

/// Every cell touching the set.
#[inline]
pub fn spread(mut m: u64) -> u64 { let mut o = 0; while m != 0 { o |= NEAR[m.trailing_zeros() as usize]; m &= m - 1; } o }
#[inline]
pub fn spread_far(mut m: u64) -> u64 { let mut o = 0; while m != 0 { o |= FAR[m.trailing_zeros() as usize]; m &= m - 1; } o }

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
    pub fn play(self, m: Move) -> Pos {
        let (f, t) = (m.from as usize, m.to as usize);
        let flips = NEAR[t] & self.foe;
        let keep = if NEAR[f] >> t & 1 == 1 { self.me } else { self.me & !(1 << f) };
        Pos { me: self.foe & !flips, foe: keep | flips | 1 << t }
    }
    #[inline]
    pub fn stuck(self, board: u64) -> bool {
        let e = board & !(self.me | self.foe);
        spread(self.me) & e == 0 && spread_far(self.me) & e == 0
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

#[cfg(test)]
mod tests {
    use super::*;
    fn at(q: i8, r: i8) -> usize { COORDS.iter().position(|&c| c == (q, r)).unwrap() }
    const ALL: u64 = (1 << N) - 1;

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
    #[test] fn takes_the_win() {
        // one leap wipes the enemy out
        let p = Pos { me: 1 << at(0, 0) , foe: 1 << at(3, 0) };
        let m = ai::choose(p, ALL, 100.0, 1).unwrap();
        assert_eq!(p.play(m).me, 0);
    }
}
