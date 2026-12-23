// The opponent thinks here, so the picture never stutters.
const core = (async () => { const r = await fetch(new URL('../undershine.wasm', self.location)); return (await WebAssembly.instantiate(await r.arrayBuffer(), {})).instance.exports; })();
onmessage = async ({ data: { id, me, foe, board, skill } }) => { const m = (await core).think(me, foe, board, skill, (Math.random() * 4294967295) >>> 0); postMessage({ id, from: m < 0 ? -1 : m >> 8, to: m & 255 }); };
