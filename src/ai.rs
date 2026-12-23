//! The opponent: iterative-deepening alpha-beta over bitboards with a transposition table.
//!
//! Weaker levels are not a strong player with dice bolted on. They play like a person who is still
//! learning: they look less far ahead, they *overlook* moves (leaps far more often than steps), and
//! they settle for a move that looks about as good as the best one they noticed.

use crate::*;

const INF: i32 = 1_000_000;
const WIN: i32 = 100_000;
const TT_BITS: u32 = 17;

#[derive(Clone, Copy)]
struct Entry { key: u64, score: i32, depth: i8, kind: u8, best: Move }
const EMPTY: Entry = Entry { key: 0, score: 0, depth: -1, kind: 0, best: Move { from: 0, to: 0 } };

/// What a skill of 0..=100 means. Every part changes smoothly, so an opponent that adapts to the
/// player never lurches from pushover to brick wall.
#[derive(Clone, Copy, Debug)]
pub struct Style { pub depth: f32, pub nodes: u64, pub slack: f32, pub miss_step: f32, pub miss_leap: f32 }
impl Style {
    pub fn of(skill: f32) -> Style {
        let s = skill.clamp(0.0, 100.0);
        let fade = |until: f32| (1.0 - s / until).max(0.0);
        const DEPTH: [(f32, f32); 7] = [(0.0, 1.0), (28.0, 1.0), (48.0, 2.0), (62.0, 3.0), (72.0, 4.0), (84.0, 6.0), (90.0, 40.0)];
        let k = DEPTH.iter().rposition(|d| d.0 <= s).unwrap().min(DEPTH.len() - 2);
        let (a, b) = (DEPTH[k], DEPTH[k + 1]);
        Style {
            depth: a.1 + (b.1 - a.1) * ((s - a.0) / (b.0 - a.0)).min(1.0),
            nodes: 400_000 + ((s - 86.0).max(0.0) / 14.0 * 2_600_000.0) as u64,
            slack: 420.0 * fade(66.0),
            miss_step: 0.62 * fade(55.0),
            miss_leap: 0.90 * fade(62.0),
        }
    }
}

/// How much exposure, sole reach and the move itself are worth, in hundredths of a piece.
#[derive(Clone, Copy, Debug)]
pub struct Taste { pub open: i32, pub safe: i32, pub tempo: i32 }
pub const TASTE: Taste = Taste { open: 6, safe: 12, tempo: 31 };

struct Search { taste: Taste, board: u64, tt: Vec<Entry>, nodes: u64, limit: u64, out: bool }

struct List { m: [(i32, Move); 400], n: usize }

impl Search {
    fn new(board: u64, limit: u64, taste: Taste) -> Search { Search { taste, board, tt: vec![EMPTY; 1 << TT_BITS], nodes: 0, limit, out: false } }

    /// Material, minus how exposed each side is: a piece beside an empty cell can be turned.
    fn eval(&self, p: Pos) -> i32 {
        let empty = self.board & !(p.me | p.foe);
        let edge = spread(empty);
        let (mine, theirs) = (p.me.count_ones() as i32, p.foe.count_ones() as i32);
        let (open_me, open_foe) = ((p.me & edge).count_ones() as i32, (p.foe & edge).count_ones() as i32);
        // empty cells only one side can reach are as good as owned
        let (rm, rf) = (spread(p.me) | spread_far(p.me), spread(p.foe) | spread_far(p.foe));
        let safe = (empty & rm & !rf).count_ones() as i32 - (empty & rf & !rm).count_ones() as i32;
        100 * (mine - theirs) - self.taste.open * (open_me - open_foe) + self.taste.safe * safe + self.taste.tempo
    }

    fn end(&self, p: Pos) -> Option<i32> {
        let empty = self.board & !(p.me | p.foe);
        let (a, b, e) = (p.me.count_ones() as i32, p.foe.count_ones() as i32, empty.count_ones() as i32);
        let d = if p.me == 0 || p.stuck(self.board) { a - b - e } else if p.foe == 0 { a - b + e } else if e == 0 { a - b } else { return None };
        Some(if d > 0 { WIN + d } else if d < 0 { d - WIN } else { 0 })
    }

    fn moves(&self, p: Pos, first: Move) -> List {
        let mut l = List { m: [(0, Move::default()); 400], n: 0 };
        let empty = self.board & !(p.me | p.foe);
        let edge_after = |t: usize| (NEAR[t] & empty).count_ones() as i32;
        let steps = spread(p.me) & empty;
        for t in Bits(steps) {
            // the same cell from any neighbour gives the same position
            let m = Move { from: (NEAR[t] & p.me).trailing_zeros() as u8, to: t as u8 };
            let s = 200 * (NEAR[t] & p.foe).count_ones() as i32 + 100 - 8 * edge_after(t);
            l.m[l.n] = (if m == first { INF } else { s }, m); l.n += 1;
        }
        for t in Bits(spread_far(p.me) & empty) {
            let gain = (NEAR[t] & p.foe).count_ones() as i32;
            for f in Bits(FAR[t] & p.me) {
                if l.n == 400 { break; }
                let m = Move { from: f as u8, to: t as u8 };
                // leaving a gap beside your own pieces invites a counter-attack
                let hole = (NEAR[f] & p.me).count_ones() as i32;
                l.m[l.n] = (if m == first { INF } else { 200 * gain - 28 * hole - 8 * edge_after(t) }, m); l.n += 1;
            }
        }
        l
    }

    fn nega(&mut self, p: Pos, depth: i32, mut alpha: i32, beta: i32) -> i32 {
        self.nodes += 1;
        if self.nodes >= self.limit { self.out = true; return 0; }
        if let Some(v) = self.end(p) { return v; }
        if depth <= 0 { return self.eval(p); }
        let key = (p.me ^ p.foe.rotate_left(31).wrapping_mul(0x9E37_79B9_7F4A_7C15)).wrapping_mul(0xD6E8_FEB8_6659_FD93) | 1;
        let slot = (key >> (64 - TT_BITS)) as usize;
        let e = self.tt[slot];
        let mut first = Move { from: 255, to: 255 };
        if e.key == key {
            first = e.best;
            if e.depth as i32 >= depth && (e.kind == 0 || e.kind == 1 && e.score >= beta || e.kind == 2 && e.score <= alpha) { return e.score; }
        }
        let mut l = self.moves(p, first);
        let base = 100 * (p.me.count_ones() as i32 - p.foe.count_ones() as i32);
        let room = (self.board & !(p.me | p.foe)).count_ones() > 6;
        let (a0, mut best, mut bm) = (alpha, -INF, Move::default());
        for k in 0..l.n {
            // pick the best remaining (most nodes cut off after a move or two, so don't sort it all)
            let mut j = k;
            for i in k + 1..l.n { if l.m[i].0 > l.m[j].0 { j = i; } }
            l.m.swap(k, j);
            let (s, m) = l.m[k];
            if depth == 1 && k > 0 && room {
                // last ply: this move's material is known, and position is worth a piece and a half at most
                let step = (NEAR[m.from as usize] >> m.to & 1) as i32;
                let most = base + 100 * step + 200 * (NEAR[m.to as usize] & p.foe).count_ones() as i32 + 150;
                if most <= alpha { best = best.max(most); continue; }
            }
            let n = p.play(m);
            let v = if k == 0 { -self.nega(n, depth - 1, -beta, -alpha) } else {
                // later, quieter moves get a shallower look first
                let cut = (depth >= 4 && k >= 14 && s < 60) as i32;
                let mut v = -self.nega(n, depth - 1 - cut, -alpha - 1, -alpha);
                if v > alpha && (cut > 0 || v < beta) { v = -self.nega(n, depth - 1, -beta, -alpha); }
                v
            };
            if self.out { return 0; }
            if v > best { best = v; bm = m; }
            if v > alpha { alpha = v; }
            if alpha >= beta { break; }
        }
        self.tt[slot] = Entry { key, score: best, depth: depth as i8, kind: if best >= beta { 1 } else if best <= a0 { 2 } else { 0 }, best: bm };
        best
    }
}

// A null-window search only proves a move is *no better* than the best so far, so ties are never
// broken in a later move's favour.
struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Rng { let mut r = Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) ^ 0x5DEE_CE66D); for _ in 0..4 { r.f(); } r }
    fn f(&mut self) -> f32 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; (self.0 >> 40) as f32 / (1u64 << 24) as f32 }
}

pub fn choose(p: Pos, board: u64, skill: f32, seed: u64) -> Option<Move> { choose_with(p, board, skill, seed, TASTE) }
pub fn choose_with(p: Pos, board: u64, skill: f32, seed: u64, mut taste: Taste) -> Option<Move> {
    let style = Style::of(skill);
    let mut rng = Rng::new(seed + 1);
    // a slightly different mood each move, so a strong opponent doesn't replay the same game
    taste.open += (rng.f() * 5.0) as i32 - 2; taste.safe += (rng.f() * 5.0) as i32 - 2;
    let mut s = Search::new(board, style.nodes, taste);
    let l = s.moves(p, Move { from: 255, to: 255 });
    if l.n == 0 || p.stuck(board) { return None; }
    let mut root: Vec<(i32, Move)> = l.m[..l.n].to_vec();
    // shuffle first (the sort is stable), so equal-looking openings vary from game to game
    for i in (1..root.len()).rev() { root.swap(i, (rng.f() * (i + 1) as f32) as usize % (i + 1)); }
    root.sort_by_key(|x| -x.0);
    // a depth of 2.3 looks three moves ahead on three turns in ten
    let depth = style.depth as u32 + (rng.f() < style.depth.fract()) as u32;
    if style.slack <= 0.0 { return Some(strongest(&mut s, p, root, depth)); }

    // A learner: score only what it noticed, then pick something that looks about right.
    let mut seen: Vec<(i32, Move)> = root.iter().copied().filter(|&(_, m)| {
        let miss = if NEAR[m.from as usize] >> m.to & 1 == 1 { style.miss_step } else { style.miss_leap };
        rng.f() >= miss
    }).collect();
    if seen.is_empty() { seen.push(root[(rng.f() * root.len() as f32) as usize % root.len()]); }
    let mut best = (f32::MIN, seen[0].1);
    for &(_, m) in &seen {
        let v = -s.nega(p.play(m), depth as i32 - 1, -INF, INF);
        if s.out { break; }
        let v = v as f32 + (rng.f() + rng.f() - 1.0) * style.slack;
        if v > best.0 { best = (v, m); }
    }
    Some(best.1)
}

fn strongest(s: &mut Search, p: Pos, mut root: Vec<(i32, Move)>, depth: u32) -> Move {
    let mut best = root[0].1;
    for d in 1..=depth as i32 {
        let (mut alpha, mut top, mut scored) = (-INF, None, Vec::with_capacity(root.len()));
        for (k, &(_, m)) in root.iter().enumerate() {
            let n = p.play(m);
            let v = if k == 0 { -s.nega(n, d - 1, -INF, INF) } else {
                let v = -s.nega(n, d - 1, -alpha - 1, -alpha);
                if v > alpha && !s.out { -s.nega(n, d - 1, -INF, -alpha) } else { v }
            };
            if s.out { break; }
            if v > alpha { alpha = v; top = Some(m); }
            scored.push((v, m));
        }
        if let Some(m) = top { best = m; } // even a part-finished pass has checked the previous best first
        if s.out || alpha.abs() >= WIN { break; }
        scored.sort_by_key(|x| -x.0);
        root = scored;
    }
    best
}
