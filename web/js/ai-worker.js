// The opponent thinks here, so the picture never stutters.
const core = (async () => { const r = await fetch(new URL('../undershine.wasm', self.location)); return (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; })();
onmessage = async ({ data: { id, me, foe, board, skill, moving, spins, falls, clock } }) => { const seed = (Math.random() * 4294967295) >>> 0, c = await core, m = moving ? c.think_orbit(me, foe, board, skill, seed, spins, falls, clock) : c.think(me, foe, board, skill, seed); postMessage({ id, from: m < 0 ? -1 : m >> 8, to: m & 255 }); };
