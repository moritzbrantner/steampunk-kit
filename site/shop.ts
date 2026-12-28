import type { Stage } from "@moritzbrantner/asset-kit-core/stage";
import { Shop } from "../src/shop.ts";
import { dress, readFinishes, style, styles } from "../src/styles.ts";

const open = new Map<string, Promise<Shop>>();
/** The workshop of one style, with the finishes from the kit. */
export function shopOf(stage: Stage, id: string) {
  let shop = open.get(id);
  if (!shop) open.set(id, shop = stage.load(`finishes-${id}`).then(({ scene }) => new Shop(dress(readFinishes(scene), style(id)), style(id))));
  return shop;
}
export const styleChoice = { key: "style", label: "Style", type: "choice" as const, options: styles.map((s) => ({ value: s.id, label: s.title })), value: styles[0].id };
