import { type AssetSize, SPONSOR_STAND_SIZE, STAGE_SIZE } from './sizes'

/** The landmarks that have a model. Each is also an asset key of the registry, with kind 'landmark'. */
export type LandmarkKind = 'stage' | 'sponsor_stand'

/** The box of each landmark, in metres (sizes.ts). */
export const LANDMARK_SIZES: Record<LandmarkKind, AssetSize> = { stage: STAGE_SIZE, sponsor_stand: SPONSOR_STAND_SIZE }
