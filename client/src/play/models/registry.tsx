/**
 * AR models — the interface between the 3D assets and the AR screen (role B).
 * PROPOSED on 12 Dec, to be confirmed with role B. Do not change it without telling the main assistant.
 *
 * 1. Ask for a model by the asset key that comes from the server catalog:
 *
 *      import { AssetModel, ModelLights } from '@/play/models'
 *
 *      <ModelLights />                                  // once per scene: the two lights the models are tuned for
 *      <group position={pointOnTheFloor}>               // metres, Y up; the model's origin is its base, centre;
 *        <AssetModel assetKey="chest_starter"           // its front faces +Z (turn the group to aim it)
 *                    open={claimConfirmed} onOpened={showReward} />
 *      </group>
 *
 *    An unknown key, a key whose model is not built yet, or a model file that fails to load
 *    shows the fallback object. `AssetModel` never throws and never blanks the rest of the scene.
 *
 * 2. Props (all optional except `assetKey`; a model ignores the props that are not its own):
 *
 *      assetKey   string                 key from the catalog
 *      open       boolean                chests. false = closed (twitches every 3 s). false -> true plays the
 *                                        opening (CHEST_OPEN_SECONDS = 1.25 s) and then stays open.
 *                                        Mounted with open = true: appears open, no animation, no event.
 *                                        true -> false closes at once (a demo reset).
 *      onOpened   () => void             chests. Called once, when the opening animation has finished.
 *      children   ReactNode              chests. The reward; it rises out of the chest once the lid is open
 *                                        (e.g. <AssetModel assetKey="coin_bundle" shadow={false} />).
 *      state      'idle' | 'talk' | 'wave' | 'cheer'   NPCs. Loops while it stays set; 0.25 s cross-fade.
 *      lookAt     [x, y, z] | 'camera'   NPCs. World position to face, or the player. Turns around Y only.
 *      animate    boolean (default true) landmarks and floating pieces. The model's own slow motion (stage
 *                                        lights that pulse, a pennant that sways, a piece that bobs and
 *                                        turns); false holds the rest pose, with nothing moving.
 *      shadow     boolean (default true) contact shadow disc on the floor.
 *
 *    The models hold no game state and listen to no taps. `open` and `state` must come from the server's
 *    answer (invariant 1): the lid opens after the claim is confirmed, not when the screen is touched.
 *    Hit areas for taps belong to the AR screen; `getAssetInfo(key).size` gives the box to use.
 *
 * 3. Real sizes, in metres (width x height x depth, height from the floor) — see sizes.ts:
 *
 *      fallback        0.25 x 0.40 x 0.25   cube of 0.25 floating 0.15 above the floor
 *      chest_starter   0.50 x 0.38 x 0.34   closed; about 0.57 high with the lid open
 *      chest_rare      same box, pivot and opening as chest_starter. Its own look, one tier up: dark body in
 *                      a light frame, gold arches, corner blocks and feet, a lime stone on the lock, more light
 *      coin_bundle     0.21 x 0.29 x 0.15   floating 0.12 above the floor, bobbing by 0.03. A stack of festival
 *                                           tokens (the key is the catalog's): gold, graphite faces, a lime star
 *      token           0.14 x 0.29 x 0.14   one token on its edge, turning; same hover and bob
 *      voucher         0.27 x 0.33 x 0.27   the prizes (RewardItem.tsx, kind 'collectible'): same hover, bob and
 *      tshirt          0.27 x 0.34 x 0.27   turn as the coin bundle; width and depth are the circle they sweep.
 *      cap             0.25 x 0.27 x 0.25   No gold on them (a prize has no value in G). A notched ticket, a
 *      wristband       0.22 x 0.26 x 0.22   violet tee, a graphite cap with a lime peak, a cloth band with a
 *      drink           0.14 x 0.40 x 0.14   clasp, a cup with a straw. Icons: /models/markers/<key>.png
 *      npc_dj          0.95 x 1.36 x 0.80   idle, headphones included; loads /models/npc_dj.glb (183 KB),
 *                                           call preloadNpc() early to avoid the wait
 *      npc_explorer    1.01 x 1.42 x 0.99   the same robot and file (loaded once for all three), with a wide-brimmed
 *                                           hat, a backpack, a bedroll and shoulder straps (accessory 'backpack')
 *      npc_barista     0.89 x 1.34 x 0.85   the same robot and file, with a folded cap and an apron with a pocket,
 *                                           ties and a bow at the back (accessory 'apron')
 *      stage           1.30 x 0.96 x 0.70   landmark (kind 'landmark'): a model of a festival stage, not at scale
 *      sponsor_stand   0.90 x 1.15 x 0.78   landmark: a sponsor's tent with a counter and an empty board
 *      prize_stand     0.78 x 1.10 x 0.38   landmark: an open counter with a gift, an arched backdrop with a star
 *      announcement    0.53 x 0.58 x 0.22   landmark: a megaphone on a short leg, pointing to its right (+X)
 *
 * 4. Keys with no model yet (emerald, diamond, crown, zone_marker, guide_arrow)
 *    resolve to the fallback object; `getAssetInfo(key).known` is false for them. ASSET_KEYS lists what exists.
 *
 * 5. The materials are not tone mapped and carry part of their colour as emission, so they look the same
 *    whatever tone mapping the canvas uses and never turn black under weak lights. No environment map,
 *    no shadow maps, no scene background are needed (and a background would hide the camera in AR).
 */
import type { ReactNode } from 'react'
import { Chest } from './Chest'
import { Collectible } from './Collectible'
import { Fallback } from './Fallback'
import { Landmark } from './Landmark'
import { LANDMARK_SIZES, type LandmarkKind } from './landmarkKinds'
import { Npc, type NpcAccessory, type NpcLookAt, type NpcState } from './Npc'
import { RewardItem, type RewardItemKind } from './RewardItem'
import { type AssetSize, CHEST_SIZE, COIN_BUNDLE_SIZE, FALLBACK_SIZE, NPC_SIZE, TOKEN_SIZE } from './sizes'
import { NPC_BARISTA_SIZE, NPC_EXPLORER_SIZE } from './sizes'
import { CAP_SIZE, DRINK_SIZE, TSHIRT_SIZE, VOUCHER_SIZE, WRISTBAND_SIZE } from './sizes'

export type AssetKind = 'fallback' | 'chest' | 'collectible' | 'npc' | 'landmark'

export interface AssetModelProps {
  assetKey: string
  open?: boolean
  onOpened?: () => void
  state?: NpcState
  lookAt?: NpcLookAt
  /** Landmarks and floating pieces. The model's own slow motion; default true, false holds the rest pose. */
  animate?: boolean
  shadow?: boolean
  children?: ReactNode
}

export interface AssetInfo {
  /** The key that is actually rendered: `fallback` when the requested key is unknown. */
  key: string
  /** False when the requested key has no model and the fallback object is shown instead. */
  known: boolean
  kind: AssetKind
  /** Bounding box in metres; the origin is on the floor, in the centre. */
  size: AssetSize
}

export interface AssetEntry {
  kind: AssetKind
  size: AssetSize
  /** True when the model loads a file: it then gets its own Suspense and error boundary. */
  loadsFile?: boolean
  render: (props: AssetModelProps) => ReactNode
}

const FALLBACK_KEY = 'fallback'

const chest = (variant: 'starter' | 'rare'): AssetEntry => ({
  kind: 'chest',
  size: CHEST_SIZE,
  render: (props) => (
    <Chest variant={variant} open={props.open ?? false} onOpened={props.onOpened} shadow={props.shadow}>
      {props.children}
    </Chest>
  ),
})

const landmark = (kind: LandmarkKind): AssetEntry => ({
  kind: 'landmark',
  size: LANDMARK_SIZES[kind],
  render: (props) => <Landmark kind={kind} animate={props.animate} shadow={props.shadow} />,
})

/** A prize that comes out of a chest: it floats and turns like the coin bundle, and is the same kind of asset. */
const rewardItem = (kind: RewardItemKind, size: AssetSize): AssetEntry => ({
  kind: 'collectible',
  size,
  render: (props) => <RewardItem kind={kind} animate={props.animate} shadow={props.shadow} />,
})

/** The NPCs: one model file (loaded once, shared), each with its own accessory built in code. */
const npc = (accessory: NpcAccessory, size: AssetSize): AssetEntry => ({
  kind: 'npc',
  size,
  loadsFile: true,
  render: (props) => <Npc state={props.state} lookAt={props.lookAt} accessory={accessory} shadow={props.shadow} />,
})

// A Map, not an object: a key such as "constructor" must resolve to the fallback, not to a prototype member.
const REGISTRY = new Map<string, AssetEntry>([
  [FALLBACK_KEY, { kind: 'fallback', size: FALLBACK_SIZE, render: (props) => <Fallback shadow={props.shadow} /> }],
  ['chest_starter', chest('starter')],
  ['chest_rare', chest('rare')],
  ['stage', landmark('stage')],
  ['sponsor_stand', landmark('sponsor_stand')],
  ['prize_stand', landmark('prize_stand')],
  ['announcement', landmark('announcement')],
  [
    'coin_bundle',
    {
      kind: 'collectible',
      size: COIN_BUNDLE_SIZE,
      render: (props) => <Collectible kind="coin_bundle" animate={props.animate} shadow={props.shadow} />,
    },
  ],
  [
    'token',
    {
      kind: 'collectible',
      size: TOKEN_SIZE,
      render: (props) => <Collectible kind="token" animate={props.animate} shadow={props.shadow} />,
    },
  ],
  ['voucher', rewardItem('voucher', VOUCHER_SIZE)],
  ['tshirt', rewardItem('tshirt', TSHIRT_SIZE)],
  ['cap', rewardItem('cap', CAP_SIZE)],
  ['wristband', rewardItem('wristband', WRISTBAND_SIZE)],
  ['drink', rewardItem('drink', DRINK_SIZE)],
  ['npc_dj', npc('headphones', NPC_SIZE)],
  ['npc_explorer', npc('backpack', NPC_EXPLORER_SIZE)],
  ['npc_barista', npc('apron', NPC_BARISTA_SIZE)],
])

/** The asset keys that have a model today. */
export const ASSET_KEYS: readonly string[] = [...REGISTRY.keys()]

/** The registry entry for a key; an unknown key gets the entry of the fallback object. */
export function resolveAsset(assetKey: string): { key: string; known: boolean; entry: AssetEntry } {
  const entry = REGISTRY.get(assetKey)
  if (entry) return { key: assetKey, known: true, entry }
  return { key: FALLBACK_KEY, known: false, entry: REGISTRY.get(FALLBACK_KEY)! }
}

/** Kind and real size of the model that `assetKey` resolves to (for hit areas, labels, layout). */
export function getAssetInfo(assetKey: string): AssetInfo {
  const { key, known, entry } = resolveAsset(assetKey)
  return { key, known, kind: entry.kind, size: entry.size }
}
