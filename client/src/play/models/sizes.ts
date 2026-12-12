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

/** Stack of six festival tokens plus one leaning token, floating 0.12 above the floor and bobbing by 0.03. */
export const COIN_BUNDLE_SIZE: AssetSize = { width: 0.21, height: 0.29, depth: 0.15 }

/** One token on its edge, leaning back a little, floating 0.12 above the floor and bobbing by 0.03. It turns: 0.14 across. */
export const TOKEN_SIZE: AssetSize = { width: 0.14, height: 0.29, depth: 0.14 }

/**
 * The prizes that come out of a chest (RewardItem.tsx). Like the coin bundle they float 0.12 above the floor,
 * bob by 0.03 and turn; width and depth are the box in the rest pose, the height is the top of the bob.
 */
export const VOUCHER_SIZE: AssetSize = { width: 0.27, height: 0.33, depth: 0.1 }
export const TSHIRT_SIZE: AssetSize = { width: 0.27, height: 0.34, depth: 0.1 }
export const CAP_SIZE: AssetSize = { width: 0.2, height: 0.27, depth: 0.2 }
export const WRISTBAND_SIZE: AssetSize = { width: 0.2, height: 0.27, depth: 0.22 }
export const DRINK_SIZE: AssetSize = { width: 0.13, height: 0.36, depth: 0.12 }

/** The NPC while idle, headphones included. `wave` reaches 1.35 wide, `cheer` jumps about 0.25 high. */
export const NPC_SIZE: AssetSize = { width: 0.95, height: 1.36, depth: 0.8 }

/** The festival stage, a model and not a building: deck, roof on towers, speaker stacks. Its light beams reach 0.2 further forward. */
export const STAGE_SIZE: AssetSize = { width: 1.3, height: 0.96, depth: 0.7 }

/** The sponsor's tent with its counter; the pennant on the peak included. */
export const SPONSOR_STAND_SIZE: AssetSize = { width: 0.9, height: 1.15, depth: 0.78 }

/** The prize point: an open counter with a wrapped gift, the arched backdrop behind it and the star on top included. */
export const PRIZE_STAND_SIZE: AssetSize = { width: 0.78, height: 1.1, depth: 0.38 }

/** The organizer's announcement: a megaphone on a short leg, seen from its side, with its three arcs of sound. */
export const ANNOUNCEMENT_SIZE: AssetSize = { width: 0.53, height: 0.58, depth: 0.22 }
