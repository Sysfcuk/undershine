// The worlds the game can be played in. The renderer, stage and score each read their part.
const lake = {
  id: 'lake', name: 'Lake', bar: '#060d14',
  gems: [[0.98, 0.20, 0.42], [1.0, 0.62, 0.16], [0.24, 0.78, 1.0], [0.66, 0.36, 1.0], [1.0, 0.42, 0.74]], // rose, amber, aqua, violet, pink
  jelly: [0.40, 0.90, 0.30],
  tint: [[0.62, 0.36, 1.0], [0.30, 0.86, 0.20]],
  spark: [[[2.4, 0.9, 1.6], [2.6, 1.6, 0.5], [0.8, 1.9, 2.8], [1.7, 1.0, 2.8]], [[0.9, 2.4, 0.5], [1.7, 2.6, 0.6], [0.5, 1.9, 0.8]]],
  mote: [1.0, 0.75, 0.5], shaft: [0.95, 0.62, 0.36],
  pool: [[0.30, 0.17, 0.46], [0.10, 0.36, 0.06]], caustic: [0.24, 0.85, 0.14], flash: [[1.5, 0.9, 2.2], [0.6, 1.9, 0.5]],
  sides: ['Crystal', 'Jelly'], pieces: ['crystals', 'jellies'], spikes: 'Crystal surge', rain: 'Slime rain', place: 'lake', tagline: 'Crystal against jelly, by the light of an underground lake.',
};
const synthwave = {
  id: 'synthwave', name: 'Synthwave', bar: '#12051f',
  gems: [[1.0, 0.12, 0.58], [0.60, 0.24, 1.0], [1.0, 0.50, 0.12], [0.98, 0.20, 0.95], [0.40, 0.30, 1.0]], // hot pink, violet, orange, magenta, indigo
  jelly: [0.56, 0.80, 1.0],
  tint: [[1.0, 0.14, 0.72], [0.06, 0.72, 1.0]],
  spark: [[[2.8, 0.5, 1.9], [2.6, 0.7, 2.7], [1.6, 0.6, 3.0], [2.8, 1.4, 0.4]], [[0.4, 2.1, 2.9], [1.5, 2.2, 2.8], [0.3, 1.3, 3.0]]],
  mote: [1.0, 0.35, 0.95], shaft: [0.85, 0.16, 0.62],
  pool: [[0.46, 0.07, 0.34], [0.03, 0.30, 0.44]], caustic: [0.05, 0.40, 0.60], flash: [[2.2, 0.6, 1.8], [0.4, 1.5, 2.2]],
  sides: ['Neon', 'Chrome'], pieces: ['diamonds', 'chrome blobs'], spikes: 'Neon surge', rain: 'Mercury rain', place: 'city', tagline: 'Neon against chrome, under a sun that never quite sets.',
};
// a pop-up book in daylight: folded cranes against ink that soaks into the page
const inkfold = {
  id: 'inkfold', name: 'Inkfold', bar: '#f0dfc0', matte: true,
  gems: [[0.90, 0.13, 0.08], [0.95, 0.36, 0.04], [0.93, 0.24, 0.36], [0.82, 0.10, 0.22], [0.97, 0.54, 0.05]], // vermilion, tangerine, rose, crimson, marigold
  jelly: [0.10, 0.14, 0.42],
  tint: [[0.84, 0.25, 0.14], [0.11, 0.15, 0.40]],
  spark: [[[2.2, 0.45, 0.25], [2.3, 1.35, 0.15], [0.2, 1.3, 1.35], [2.2, 0.8, 1.0]], [[0.10, 0.14, 0.62], [0.16, 0.20, 0.80], [0.07, 0.09, 0.40]]],
  mote: [1.0, 0.95, 0.85], shaft: [0.9, 0.75, 0.5],
  pool: [[0, 0, 0], [0, 0, 0]], caustic: [0, 0, 0], flash: [[1.0, 0.7, 0.4], [0.2, 0.3, 0.8]],
  sides: ['Paper', 'Ink'], pieces: ['cranes', 'ink drops'], spikes: 'Paper cuts', rain: 'Ink rain', place: 'page', tagline: 'Paper against ink, inside a pop-up book.',
};
// rings of ice turning round a black hole: every light in the place comes from things falling in
const ringfall = {
  id: 'ringfall', name: 'Ringfall', bar: '#05070d', matte: true, rings: true,
  gems: [[1.0, 0.46, 0.07], [1.0, 0.20, 0.06], [1.0, 0.66, 0.13], [1.2, 0.13, 0.30], [1.3, 0.98, 0.56]], // amber, ember, gold, rose, white-gold
  jelly: [0.40, 0.42, 1.0],
  tint: [[1.0, 0.52, 0.16], [0.30, 0.30, 1.0]],
  spark: [[[2.8, 1.5, 0.4], [2.8, 0.8, 0.3], [2.6, 2.1, 1.3], [2.6, 0.6, 0.8]], [[0.6, 0.7, 2.8], [1.5, 0.5, 2.8], [0.3, 1.7, 2.4]]],
  mote: [1.0, 0.8, 0.6], shaft: [0, 0, 0],
  pool: [[0.52, 0.27, 0.09], [0.10, 0.08, 0.40]], caustic: [0.05, 0.05, 0.28], flash: [[2.4, 1.4, 0.7], [0.7, 0.7, 2.2]],
  sides: ['Light', 'Void'], pieces: ['suns', 'voids'], spikes: 'Solar flare', rain: 'Dark rain', place: 'galaxy', tagline: 'Suns against voids, on rings that turn around a black hole.',
};
// a planet with no edges, where whoever holds the ground decides what season it is
const everwild = {
  id: 'everwild', name: 'Everwild', bar: '#8fc3e6', matte: true, wild: true,
  gems: [[0.98, 0.34, 0.52], [1.0, 0.52, 0.20], [1.0, 0.80, 0.24], [0.64, 0.40, 1.0], [1.0, 0.76, 0.82]], // cherry, apricot, buttercup, lilac, blossom
  jelly: [0.70, 0.88, 1.0],
  tint: [[0.55, 0.95, 0.25], [0.45, 0.75, 1.0]],
  spark: [[[2.2, 0.8, 1.2], [2.4, 1.5, 0.4], [1.5, 2.2, 0.5], [1.5, 0.9, 2.4]], [[1.0, 1.8, 2.6], [1.8, 2.2, 2.6], [1.0, 1.1, 2.6]]],
  mote: [1.0, 0.95, 0.8], shaft: [0, 0, 0],
  pool: [[0.05, 0.05, 0.01], [0.02, 0.05, 0.09]], caustic: [0, 0, 0], flash: [[1.4, 1.2, 0.6], [0.7, 1.1, 1.7]],
  sides: ['Spring', 'Winter'], pieces: ['trees', 'snowflakes'], spikes: 'Brambles', rain: 'Snowfall', place: 'planet', tagline: 'Spring against winter, on a little planet with no edges.',
};
// a night walk through a wood strung with lights, wired in series: land on a string and the current runs
const glimmerwood = {
  id: 'glimmerwood', name: 'Glimmerwood', bar: '#070916', glim: true,
  gems: [[1.0, 0.10, 0.34], [1.0, 0.22, 0.72], [0.60, 0.20, 1.0], [0.12, 0.46, 1.0], [1.0, 0.30, 0.10]], // ruby, fuchsia, violet, blue, coral
  jelly: [1.0, 0.72, 0.36],
  tint: [[0.95, 0.16, 0.62], [1.0, 0.54, 0.20]],
  spark: [[[2.6, 0.4, 1.0], [1.5, 0.5, 2.6], [0.4, 1.2, 2.7], [2.6, 0.6, 1.9]], [[2.6, 1.7, 0.8], [2.5, 2.2, 1.6], [2.6, 1.2, 0.4]]],
  mote: [0.7, 0.8, 1.0], shaft: [0, 0, 0],
  pool: [[0.42, 0.07, 0.30], [0.46, 0.23, 0.08]], caustic: [0.30, 0.17, 0.05], flash: [[1.5, 0.45, 1.5], [1.6, 0.85, 0.36]],
  sides: ['Blooms', 'Reindeer'], pieces: ['flowers', 'reindeer'], spikes: 'Icicles', rain: 'Falling lights', place: 'wood', tagline: 'Neon blooms against wire reindeer, in a wood strung with lights.',
};
export const THEMES = [lake, synthwave, inkfold, ringfall, everwild, glimmerwood];
export const themeOf = (id) => THEMES.find((t) => t.id === id) || lake;
