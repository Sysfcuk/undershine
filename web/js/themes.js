// The two worlds the game can be played in. The renderer, stage and score each read their part.
const lake = {
  id: 'lake', name: 'Lake', bar: '#060d14',
  gems: [[0.98, 0.20, 0.42], [1.0, 0.62, 0.16], [0.24, 0.78, 1.0], [0.66, 0.36, 1.0], [1.0, 0.42, 0.74]], // rose, amber, aqua, violet, pink
  jelly: [0.40, 0.90, 0.30],
  tint: [[0.62, 0.36, 1.0], [0.30, 0.86, 0.20]],
  spark: [[[2.4, 0.9, 1.6], [2.6, 1.6, 0.5], [0.8, 1.9, 2.8], [1.7, 1.0, 2.8]], [[0.9, 2.4, 0.5], [1.7, 2.6, 0.6], [0.5, 1.9, 0.8]]],
  mote: [1.0, 0.75, 0.5], shaft: [0.95, 0.62, 0.36],
};
const synthwave = {
  id: 'synthwave', name: 'Synthwave', bar: '#12051f',
  gems: [[1.0, 0.14, 0.62], [1.0, 0.56, 0.14], [0.12, 0.86, 1.0], [0.58, 0.26, 1.0], [0.26, 0.46, 1.0]], // hot pink, amber, cyan, violet, electric blue
  jelly: [0.26, 1.0, 0.46],
  tint: [[1.0, 0.16, 0.78], [0.10, 1.0, 0.42]],
  spark: [[[2.8, 0.5, 1.9], [0.4, 2.2, 2.9], [1.5, 0.6, 3.0], [2.8, 1.5, 0.5]], [[0.4, 2.8, 1.0], [1.4, 2.8, 0.5], [0.3, 2.3, 1.9]]],
  mote: [1.0, 0.35, 0.95], shaft: [0.85, 0.16, 0.62],
};
export const THEMES = [lake, synthwave];
export const themeOf = (id) => THEMES.find((t) => t.id === id) || lake;
