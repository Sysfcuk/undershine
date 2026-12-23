// The two worlds the game can be played in. The renderer, stage and score each read their part.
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
export const THEMES = [lake, synthwave];
export const themeOf = (id) => THEMES.find((t) => t.id === id) || lake;
