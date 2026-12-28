// What turns what. Speeds are exact fractions of the driver, so a clock is a clock and a jam is found, not animated.
import { meshAngle } from "./gears.ts";

export type Ratio = { over: bigint; under: bigint };
const gcd = (a: bigint, b: bigint): bigint => (b ? gcd(b, a % b) : a < 0n ? -a : a);
export function ratio(over: number | bigint, under: number | bigint = 1n): Ratio {
  let a = BigInt(over), b = BigInt(under);
  if (!b) throw new Error("A ratio cannot be over zero");
  if (b < 0n) [a, b] = [-a, -b];
  const g = gcd(a, b) || 1n;
  return { over: a / g, under: b / g };
}
export const times = (a: Ratio, b: Ratio) => ratio(a.over * b.over, a.under * b.under);
export const equal = (a: Ratio, b: Ratio) => a.over === b.over && a.under === b.under;
export const value = (r: Ratio) => Number(r.over) / Number(r.under);
export const show = (r: Ratio) => `${r.over}${r.under === 1n ? "" : `/${r.under}`}`;

export type Placed = { id: string; shaft: string; teeth: number; x: number; y: number; layer: number };
export type Link =
  /** Teeth outside teeth: the wheels turn against each other. */
  | { kind: "mesh"; a: string; b: string }
  /** Teeth inside a ring: they turn together. */
  | { kind: "ring"; a: string; b: string }
  /** An open belt or chain over pulleys. `teeth` counts the pulley's size. */
  | { kind: "belt"; a: string; b: string }
  /** A crossed belt. */
  | { kind: "crossed"; a: string; b: string };
export type Train = { wheels: Placed[]; links: Link[] };
export type Motion = {
  /** Turns of each shaft for one turn of the driver. Shafts that nothing reaches are missing. */
  rates: Map<string, Ratio>;
  /** Links that ask one shaft for two speeds. One is enough to stop everything it touches. */
  jams: Link[];
  /** Angle of each wheel when the driver stands at zero. */
  rest: Map<string, number>;
};

export function solve({ wheels, links }: Train, driver: string): Motion {
  const byId = new Map(wheels.map((w) => [w.id, w]));
  const at = (id: string) => {
    const found = byId.get(id);
    if (!found) throw new Error(`No wheel ${id}`);
    return found;
  };
  if (!wheels.some((w) => w.shaft === driver)) throw new Error(`No shaft ${driver}`);
  const touching = new Map<string, { from: Placed; to: Placed; link: Link }[]>();
  for (const link of links) {
    const a = at(link.a), b = at(link.b);
    for (const [from, to] of [[a, b], [b, a]]) {
      const list = touching.get(from.shaft) ?? [];
      list.push({ from, to, link });
      touching.set(from.shaft, list);
    }
  }
  const rates = new Map([[driver, ratio(1)]]), rest = new Map<string, number>(), jams = new Set<Link>();
  // A shaft carries its wheels at any angle to each other. The first wheel reached fixes nothing but itself.
  for (const w of wheels) if (w.shaft === driver) rest.set(w.id, 0);
  const queue = [driver];
  while (queue.length) {
    const shaft = queue.shift()!;
    for (const { from, to, link } of touching.get(shaft) ?? []) {
      const against = link.kind === "mesh" || link.kind === "crossed";
      const rate = times(rates.get(shaft)!, ratio(against ? -from.teeth : from.teeth, to.teeth));
      const known = rates.get(to.shaft);
      if (known) {
        if (!equal(known, rate)) jams.add(link);
        continue;
      }
      rates.set(to.shaft, rate);
      for (const w of wheels) if (w.shaft === to.shaft) rest.set(w.id, 0);
      if (link.kind === "mesh") rest.set(to.id, meshAngle(rest.get(from.id)!, from.teeth, to.teeth, Math.atan2(to.y - from.y, to.x - from.x)));
      queue.push(to.shaft);
    }
  }
  if (jams.size) for (const shaft of rates.keys()) rates.set(shaft, ratio(0));
  return { rates, rest, jams: [...jams] };
}

/** Sun, planets and ring. Hold one, drive another: the third follows from Willis's equation. */
export function epicyclic(sun: number, planet: number, held: "ring" | "carrier" | "sun") {
  const ring = sun + 2 * planet;
  // sun × ωs + ring × ωr = (sun + ring) × ωc
  switch (held) {
    case "ring": return { ring, input: "sun" as const, output: "carrier" as const, rate: ratio(sun, sun + ring) };
    case "carrier": return { ring, input: "sun" as const, output: "ring" as const, rate: ratio(-sun, ring) };
    case "sun": return { ring, input: "ring" as const, output: "carrier" as const, rate: ratio(ring, sun + ring) };
  }
}
/** Equal spacing works only if the planets' teeth meet both wheels at every seat. */
export const planetsFit = (sun: number, planet: number, count: number) => (2 * (sun + planet)) % count === 0;
