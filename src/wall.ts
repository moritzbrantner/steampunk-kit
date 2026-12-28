// Grow a wall of wheels in which every wheel is driven and nothing passes through anything else.
import * as THREE from "three";
import { random, settle } from "@moritzbrantner/asset-kit-core";
import { outerRadius, pitchRadius, wheel } from "./gears.ts";
import type { Shop } from "./shop.ts";
import type { Role } from "./styles.ts";
import { type Link, type Motion, type Placed, solve, type Train, value } from "./train.ts";

export type WallSpec = { seed: number; width: number; height: number; wheels: number; module?: number; layers?: number };
export type Wall = Train & { module: number; thickness: number; pitch: number; axle: number; width: number; height: number };
const counts = [10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64];

/** Every rule a finished wall must keep. `null` means that the wheel fits. */
export function clash(wall: Pick<Wall, "wheels" | "links" | "module" | "axle">, w: Placed, partner?: string): string | null {
  const r = outerRadius(w.teeth, wall.module);
  for (const other of wall.wheels) {
    if (other.id === w.id) continue;
    const gap = Math.hypot(w.x - other.x, w.y - other.y), theirs = outerRadius(other.teeth, wall.module);
    if (other.shaft === w.shaft) {
      if (other.layer === w.layer) return `${w.id} shares a seat with ${other.id}`;
      continue;
    }
    if (other.layer === w.layer && other.id !== partner && gap < r + theirs + wall.module * 0.5) return `${w.id} runs into ${other.id}`;
    // Axles start at the plate behind layer 0. A wheel in front of another needs its axle to pass beside it.
    if (w.layer > other.layer && gap < theirs + wall.axle * 1.6) return `the axle of ${w.id} goes through ${other.id}`;
    if (other.layer > w.layer && gap < r + wall.axle * 1.6) return `the axle of ${other.id} goes through ${w.id}`;
  }
  return null;
}

export function growWall({ seed, width, height, wheels: wanted, module = 0.035, layers = 2 }: WallSpec): Wall {
  const next = random(`wall/${seed}`);
  const wall: Wall = { wheels: [], links: [], module, thickness: module * 2.2, pitch: module * 3.3, axle: module * 0.95, width, height };
  const inside = (x: number, y: number, r: number) => Math.abs(x) + r < width / 2 && Math.abs(y) + r < height / 2;
  const fits = counts.filter((n) => outerRadius(n, module) < Math.min(width, height) * 0.32);
  const first = fits.at(-2) ?? fits.at(-1) ?? 16;
  wall.wheels.push({ id: "w0", shaft: "s0", teeth: first, x: next.range(-0.12, 0.12) * width, y: next.range(-0.1, 0.1) * height, layer: 0 });
  let misses = 0;
  while (wall.wheels.length < wanted && misses < 60) {
    // Try many places for the next wheel and keep the one that fills the wall best.
    let best: { score: number; wheel: Placed; hub?: Placed; from: Placed } | undefined;
    for (let i = 0; i < 90; i++) {
      const parent = next.pick(wall.wheels), id = `w${wall.wheels.length}`;
      let from = parent, hub: Placed | undefined;
      const layer = parent.layer + (next() < 0.5 ? 1 : -1);
      if (layers > 1 && next() < 0.38 && layer >= 0 && layer < layers && !wall.wheels.some((w) => w.shaft === parent.shaft && w.layer === layer)) {
        // A second wheel on the same axle takes the motion to another layer and changes its speed.
        hub = { id, shaft: parent.shaft, teeth: next.pick(fits), x: parent.x, y: parent.y, layer };
        if (hub.teeth === parent.teeth || !inside(hub.x, hub.y, outerRadius(hub.teeth, module)) || clash(wall, hub)) continue;
        from = hub;
      }
      const teeth = next.pick(fits), angle = next() * Math.PI * 2, reach = pitchRadius(from.teeth + teeth, module);
      const wheel: Placed = { id: hub ? `w${wall.wheels.length + 1}` : id, shaft: `s${wall.wheels.length + 1}`, teeth, x: from.x + Math.cos(angle) * reach, y: from.y + Math.sin(angle) * reach, layer: from.layer };
      const r = outerRadius(teeth, module);
      if (!inside(wheel.x, wheel.y, r)) continue;
      const with_ = hub ? { ...wall, wheels: [...wall.wheels, hub] } : wall;
      if (clash(with_, wheel, from.id)) continue;
      const spread = Math.min(...wall.wheels.filter((w) => w.id !== from.id).map((w) => Math.hypot(w.x - wheel.x, w.y - wheel.y) - outerRadius(w.teeth, module) - r), module * 9);
      const alike = wall.wheels.filter((w) => w.teeth === teeth).length;
      const score = r / module - spread / module * 1.2 - alike * 1.6 + next() * 7;
      if (!best || score > best.score) best = { score, wheel, hub, from };
    }
    if (!best) {
      misses++;
      continue;
    }
    if (best.hub) wall.wheels.push(best.hub);
    wall.wheels.push(best.wheel);
    wall.links.push({ kind: "mesh", a: best.from.id, b: best.wheel.id });
  }
  return wall;
}

/** Join two wheels of the finished wall with an idler that touches both, to see a train lock. */
export function closeLoop(wall: Wall): Wall {
  const linked = new Set(wall.links.flatMap((l) => [`${l.a}/${l.b}`, `${l.b}/${l.a}`]));
  for (const a of wall.wheels) for (const b of wall.wheels) {
    if (a.id >= b.id || a.layer !== b.layer || a.shaft === b.shaft || linked.has(`${a.id}/${b.id}`)) continue;
    const gap = Math.hypot(b.x - a.x, b.y - a.y);
    for (const teeth of counts) {
      const ra = pitchRadius(a.teeth + teeth, wall.module), rb = pitchRadius(b.teeth + teeth, wall.module);
      if (ra + rb < gap || Math.abs(ra - rb) > gap) continue;
      const along = (ra * ra - rb * rb + gap * gap) / (2 * gap), side = Math.sqrt(Math.max(0, ra * ra - along * along));
      for (const sign of [1, -1]) {
        const ux = (b.x - a.x) / gap, uy = (b.y - a.y) / gap;
        const idler: Placed = { id: "idler", shaft: "idler", teeth, x: a.x + ux * along - uy * side * sign, y: a.y + uy * along + ux * side * sign, layer: a.layer };
        if (clash({ ...wall, wheels: wall.wheels.filter((w) => w.id !== b.id) }, idler, a.id) || clash({ ...wall, wheels: wall.wheels.filter((w) => w.id !== a.id) }, idler, b.id)) continue;
        const closed = { ...wall, wheels: [...wall.wheels, idler], links: [...wall.links, { kind: "mesh", a: a.id, b: "idler" }, { kind: "mesh", a: b.id, b: "idler" }] satisfies Link[] };
        if (solve(closed, "s0").jams.length) return closed;
      }
    }
  }
  return wall;
}

const metals: Role[] = ["brass", "brass", "copper", "steel", "brass", "iron"];

export type RunningWall = { object: THREE.Group; motion: Motion; wall: Wall; /** Pose for a driver angle in radians. */ turn(angle: number): void; drive(shaft: string): void; wheelOf(object: THREE.Object3D): Placed | undefined };

export function buildWall(shop: Shop, wall: Wall, driver = "s0"): RunningWall {
  const object = new THREE.Group();
  object.name = "gear-wall";
  const { width, height, module, thickness, pitch, axle } = wall;
  const frame = 0.07, back = -pitch * 0.75;
  // The plate: dark, riveted, and set back so the wheels throw shadows on it.
  object.add(shop.box(width + frame * 2, height + frame * 2, 0.05, "paint", [0, height / 2, back - 0.025]));
  for (const [w, h, x, y] of [[width + frame * 4, frame, 0, height + frame * 1.5], [width + frame * 4, frame, 0, -frame * 1.5], [frame, height + frame * 2, -width / 2 - frame * 1.5, height / 2], [frame, height + frame * 2, width / 2 + frame * 1.5, height / 2]] as const)
    object.add(shop.box(w, h, frame * 1.8, "iron", [x, y, back + frame * 0.2]));
  const heads: THREE.Vector3[] = [];
  const pace = 0.22, across = Math.round((width + frame * 3) / pace), up = Math.round((height + frame * 3) / pace);
  for (let i = 0; i <= across; i++) for (const y of [-frame * 1.5, height + frame * 1.5]) heads.push(new THREE.Vector3(((i / across) - 0.5) * (width + frame * 3), y, back + frame * 1.1));
  for (let i = 1; i < up; i++) for (const x of [-1, 1]) heads.push(new THREE.Vector3(x * (width / 2 + frame * 1.5), (i / up) * (height + frame * 3) - frame * 1.5, back + frame * 1.1));
  object.add(shop.rivets(heads, 0.016, "brass"));

  const turning = new Map<string, THREE.Group>(), owner = new Map<THREE.Object3D, Placed>();
  let motion = solve(wall, driver);
  const top = new Map<string, number>();
  for (const w of wall.wheels) top.set(w.shaft, Math.max(top.get(w.shaft) ?? 0, w.layer));
  wall.wheels.forEach((w, i) => {
    const made = wheel(shop, { teeth: w.teeth, module, thickness, role: w.id === "idler" ? "trim" : metals[i % metals.length], bore: axle });
    made.name = w.id;
    made.position.set(w.x, w.y + height / 2, w.layer * pitch);
    owner.set(made, w);
    turning.set(w.id, made);
    object.add(made);
  });
  const seated = new Set<string>();
  for (const w of wall.wheels) {
    if (seated.has(w.shaft)) continue;
    seated.add(w.shaft);
    const front = top.get(w.shaft)! * pitch + thickness * 1.15, y = w.y + height / 2;
    object.add(shop.rod({ x: w.x, y, z: back }, { x: w.x, y, z: front }, axle, "steel", 12));
    const seat = shop.turned([[axle * 2.6, 0], [axle * 2.6, 0.012], [axle * 1.7, 0.03], [0, 0.03]], "brass", 16);
    seat.rotation.x = Math.PI / 2;
    seat.position.set(w.x, y, back);
    const cap = shop.turned([[axle * 1.25, 0], [axle * 1.25, axle * 0.7], [axle * 0.5, axle * 1.2], [0, axle * 1.2]], "brass", 12);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(w.x, y, front);
    object.add(seat, cap);
  }
  let angle = 0;
  const running: RunningWall = {
    object, wall,
    get motion() { return motion; },
    turn(next) {
      angle = next;
      for (const w of wall.wheels) turning.get(w.id)!.rotation.z = (motion.rest.get(w.id) ?? 0) + angle * value(motion.rates.get(w.shaft)!);
    },
    drive(shaft) {
      motion = solve(wall, shaft);
      running.turn(angle);
    },
    wheelOf(hit) {
      for (let o: THREE.Object3D | null = hit; o; o = o.parent) if (owner.has(o)) return owner.get(o);
    },
  };
  running.turn(0);
  settle(object, wall.wheels.map((w) => w.id));
  return running;
}
