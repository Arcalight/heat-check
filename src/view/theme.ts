// Every colour of the neon night court. The drawing code reads its look from here.
export const theme = {
  /** Player one is pink, player two is cyan. */
  team: [0xff2e88, 0x19dcff] as [number, number],
  /** Inner colours of the big ring, where pink blends into cyan. */
  ring: [0xff5ab0, 0x5a6bff] as [number, number],
  night: 0x050817,
  court: 0x080d28,
  centre: 0x8fa2ff,
  hoop: 0xffa04a,
  sky: [0x141233, 0x090a1f, 0x04040c],
  /** How far characters' own colours sink into the night, then their dark and light tones. */
  sink: 0.62, lo: 0.5, hi: 1.0,
  rim: 0.55, edge: 0.02, edgeGain: 1.7,
  prop: 0x0a1030, propEdge: 0x5b78ff,
  /** Phone lights in the dark stands. */
  lights: 240, lightColors: [0xffffff, 0xff9cc8, 0x9fdcff, 0xb9a8ff],
  reflect: 0.5,
  bloom: { strength: 0.4, radius: 0.55, threshold: 0.82 },
};
export const TEAM_COLORS = theme.team;
