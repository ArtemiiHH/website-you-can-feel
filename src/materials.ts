/** What a cell of the wall is made of. The numbers are shared with the shader. */
export const Material = { wall: 0, word: 1, quiet: 2, paper: 3, iron: 4, stone: 5 } as const;
export type Material = (typeof Material)[keyof typeof Material];

/** `cool`: heat lost per second. `conduct`: how readily heat moves to neighbours, 0 to 1. */
export const PHYSICS: Record<Material, { cool: number; conduct: number }> = {
  [Material.wall]: { cool: 1.5, conduct: 0.3 },
  [Material.word]: { cool: 0.45, conduct: 0.06 },
  [Material.quiet]: { cool: 1.5, conduct: 0.3 },
  [Material.paper]: { cool: 8, conduct: 0.02 },
  [Material.iron]: { cool: 0.5, conduct: 0.95 },
  [Material.stone]: { cool: 0.04, conduct: 0.004 },
};
