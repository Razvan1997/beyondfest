/**
 * The two lights every model is tuned for, as plain numbers: one hemisphere light and one directional
 * light from the front, above, left. `<ModelLights />` builds them for an R3F scene; code that renders
 * with plain three (the avatar portrait) builds the same lights from these values.
 */
export const LIGHT_RIG = {
  hemisphere: { sky: '#ffffff', ground: '#70768a', intensity: 2 },
  directional: { color: '#ffffff', position: [-1.5, 3.5, 2.5], intensity: 2.5 },
} as const satisfies {
  hemisphere: { sky: string; ground: string; intensity: number }
  directional: { color: string; position: readonly [number, number, number]; intensity: number }
}
