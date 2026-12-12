/**
 * Real sizes of the models, in metres: the bounding box of each model with its origin on the floor,
 * in the centre. Heights are measured from the floor, so a floating piece includes its hover gap.
 * The numbers were read from the preview sheets (tools/models/out), not estimated.
 */
export interface AssetSize {
  readonly width: number
  readonly height: number
  readonly depth: number
}

/** A cube of 0.25 floating 0.15 above the floor. */
export const FALLBACK_SIZE: AssetSize = { width: 0.25, height: 0.4, depth: 0.25 }

/** The closed chest. Open, the lid reaches about 0.57 and leans 0.12 behind the back wall. */
export const CHEST_SIZE: AssetSize = { width: 0.5, height: 0.38, depth: 0.34 }

/** Stack of six coins plus one leaning coin, floating 0.12 above the floor and bobbing by 0.03. */
export const COIN_BUNDLE_SIZE: AssetSize = { width: 0.21, height: 0.29, depth: 0.15 }

/** One token on its edge, leaning back a little, floating 0.12 above the floor and bobbing by 0.03. It turns: 0.14 across. */
export const TOKEN_SIZE: AssetSize = { width: 0.14, height: 0.29, depth: 0.14 }

/** The NPC while idle, headphones included. `wave` reaches 1.35 wide, `cheer` jumps about 0.25 high. */
export const NPC_SIZE: AssetSize = { width: 0.95, height: 1.36, depth: 0.8 }

/** The festival stage, a model and not a building: deck, roof on towers, speaker stacks. Its light beams reach 0.2 further forward. */
export const STAGE_SIZE: AssetSize = { width: 1.3, height: 0.96, depth: 0.7 }

/** The sponsor's tent with its counter; the pennant on the peak included. */
export const SPONSOR_STAND_SIZE: AssetSize = { width: 0.9, height: 1.15, depth: 0.78 }
