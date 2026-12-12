/**
 * The prizes that come out of a chest and are not wealth (RewardItem.tsx). Each name is also the asset
 * key of the model in the registry and the name of its icon in public/models/markers.
 */
export const REWARD_ITEM_KINDS = ['voucher', 'tshirt', 'cap', 'wristband', 'drink'] as const
export type RewardItemKind = (typeof REWARD_ITEM_KINDS)[number]
