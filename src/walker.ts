// A steam carriage on Theo Jansen's legs. The feet decide how far it travels: at every moment the machine moves
// back by exactly what its standing feet do, so nothing slides. One crankshaft, geared to a small engine, does it all.
import { settle } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import type { Jet } from "./steam.ts";
import { steam } from "./steam.ts";
import type { Shop } from "./shop.ts";
import { wheel, pitchRadius } from "./gears.ts";

/** Jansen's lengths, in his own units. The kit builds them at `scale` metres each. */
export const holy = { a: 38, b: 41.5, c: 39.3, d: 40.1, e: 55.8, f: 39.4, g: 36.7, h: 65.7, i: 49, j: 50, k: 61.9, l: 7.8, m: 15 } as const;
type P = [number, number];
/** The point at two given distances from two others, on the left of the way from p to q. */
export function joint(p: P, r: number, q: P, s: number): P {
  const dx = q[0] - p[0], dy = q[1] - p[1], gap = Math.hypot(dx, dy);
  const along = (r * r - s * s + gap * gap) / (2 * gap), height = r * r - along * along;
  if (height < 0) throw new Error("The links do not reach each other");
  const side = Math.sqrt(height);
  return [p[0] + (dx * along - dy * side) / gap, p[1] + (dy * along + dx * side) / gap];
}
export type Leg = { crank: P; pivot: P; top: P; back: P; under: P; knee: P; foot: P };
/** Every joint of a leg that points to -X, for a crank angle. The crankshaft is the origin. */
export function leg(angle: number): Leg {
  const crank: P = [Math.cos(angle) * holy.m, Math.sin(angle) * holy.m], pivot: P = [-holy.a, -holy.l];
  const top = joint(pivot, holy.b, crank, holy.j), under = joint(crank, holy.k, pivot, holy.c);
  const back = joint(pivot, holy.d, top, holy.e), knee = joint(under, holy.g, back, holy.f), foot = joint(under, holy.i, knee, holy.h);
  return { crank, pivot, top, back, under, knee, foot };
}
/** Crank phases of the pairs along the shaft. Three pairs keep a foot of each kind on the ground. */
export const phases = [0, 1, 2].map((i) => (i * Math.PI * 2) / 3);
export const feet = (angle: number) => phases.flatMap((p) => {
  const right = leg(angle + p).foot, left = leg(Math.PI - angle - p).foot;
  return [right, [-left[0], left[1]] as P];
});

export type Gait = { height: number[]; travel: number[]; stride: number; slip: number };
/** Height and travel over one turn, from the lowest foot at each moment. */
export function gait(steps = 720): Gait {
  const height: number[] = [], travel = [0];
  let slip = 0, before = feet(0);
  height.push(-Math.min(...before.map((f) => f[1])));
  for (let i = 1; i <= steps; i++) {
    const now = feet((i / steps) * Math.PI * 2), standing = now.reduce((low, f, k) => (f[1] < now[low][1] ? k : low), 0);
    height.push(-now[standing][1]);
    const moved = before[standing][0] - now[standing][0];
    travel.push(travel[i - 1] + moved);
    // Other feet that also touch would have to slide by the difference.
    now.forEach((f, k) => { if (f[1] < now[standing][1] + 0.15) slip = Math.max(slip, Math.abs(before[k][0] - f[0] - moved) * steps); });
    before = now;
  }
  return { height, travel, stride: travel[steps], slip };
}
const read = (list: number[], turn: number) => {
  const n = list.length - 1, x = (turn - Math.floor(turn)) * n, i = Math.min(Math.floor(x), n - 1);
  return list[i] + (list[i + 1] - list[i]) * (x - i);
};

export type Walker = {
  object: THREE.Group; jets: Jet[]; stride: number; ratio: number;
  /** Pose for a crank angle. Returns the metres walked along +X. */
  pose(angle: number): number;
  sample(time: number): number; clips(): THREE.AnimationClip[];
};

export function buildWalker(shop: Shop, { scale = 0.0245, turnsPerMinute = 14, inPlace = false } = {}): Walker {
  const walk = gait(), object = new THREE.Group(), body = new THREE.Group();
  object.name = "walker";
  body.name = "body";
  object.add(body);
  const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const s = scale, plate = 0.034, gap = 0.05, halfWidth = 0.62;
  const moving: { node: THREE.Object3D; pose: (angle: number) => void }[] = [];
  let count = 0;
  const node = (name: string, parent: THREE.Object3D = body) => {
    const g = new THREE.Group();
    g.name = `${name}-${count++}`;
    parent.add(g);
    return g;
  };

  /** A forged link with an eye at both ends, lying along +X. */
  const bar = (length: number, wide: number, role: "brass" | "iron" | "steel" | "copper") => {
    const g = new THREE.Group(), long = length * s, w = wide / 2, shape = new THREE.Shape();
    shape.absarc(0, 0, w, Math.PI / 2, Math.PI * 1.5, false);
    shape.quadraticCurveTo(long / 2, -w * 0.25, long, -w * 0.86);
    shape.absarc(long, 0, w * 0.86, -Math.PI / 2, Math.PI / 2, false);
    shape.quadraticCurveTo(long / 2, w * 0.25, 0, w);
    g.add(shop.plate(shape, plate, role, 0.005, 8));
    return g;
  };
  const pin = (at: P, z: number, long: number, role: "brass" | "steel" = "brass") => {
    const m = shop.turned([[0, -long / 2], [0.024, -long / 2], [0.034, -long / 2 + 0.012], [0.034, long / 2 - 0.012], [0.024, long / 2], [0, long / 2]], role, 12);
    m.rotation.x = Math.PI / 2;
    m.position.set(at[0] * s, at[1] * s, z);
    return m;
  };
  /** A triangular frame between three joints, cut out in the middle. */
  const frame = (a: P, b: P, c: P, role: "paint" | "trim") => {
    const points = [a, b, c].map((p) => new THREE.Vector2(p[0] * s, p[1] * s)), middle = points[0].clone().add(points[1]).add(points[2]).divideScalar(3);
    if (THREE.ShapeUtils.area(points) < 0) points.reverse();
    // Round every corner about its joint.
    const shape = new THREE.Shape(), r = 0.062;
    points.forEach((p, i) => {
      const before = points[(i + 2) % 3], after = points[(i + 1) % 3];
      const inward = p.clone().sub(before).normalize(), outward = after.clone().sub(p).normalize();
      const from = Math.atan2(-inward.x, inward.y), to = Math.atan2(-outward.x, outward.y);
      shape.absarc(p.x, p.y, r, from, to, false);
    });
    shape.closePath();
    // absarc draws on the outside for clockwise frames, so the offsets above point away from the triangle.
    shape.holes.push(new THREE.Path().setFromPoints(points.map((p) => p.clone().lerp(middle, 0.5)).reverse()).closePath() as unknown as THREE.Path);
    return shop.plate(shape, plate, role, 0.006, 6);
  };

  // Six legs on each side: three cranks, each driving a leg forward and a mirrored one back.
  const layers = [-1, 1].flatMap((side) => phases.map((phase, i) => ({ side, phase, z: side * (halfWidth + i * (gap * 5.2)) })));
  const shaftEnd = Math.max(...layers.map((l) => l.z)) + gap * 2.4;
  const crankshaft = node("crankshaft");
  moving.push({ node: crankshaft, pose: (angle) => { crankshaft.rotation.z = angle; } });
  crankshaft.add(shop.rod(V(0, 0, -halfWidth + gap * 1.6), V(0, 0, halfWidth - gap * 1.6), 0.045, "steel", 14));
  for (const { side, phase, z } of layers) {
    const at = V(Math.cos(phase) * holy.m * s, Math.sin(phase) * holy.m * s);
    for (const d of [-1, 1]) {
      const web = shop.rod(V(0, 0, z + d * gap * 1.9), V(at.x, at.y, z + d * gap * 1.9), 0.036, "iron", 10);
      const cheek = shop.box(holy.m * s + 0.13, 0.115, 0.03, "iron", [0, 0, 0]);
      cheek.position.set(at.x / 2, at.y / 2, z + d * gap * 1.9);
      cheek.rotation.z = phase;
      crankshaft.add(cheek);
      void web;
    }
    crankshaft.add(shop.rod(V(at.x, at.y, z - gap * 1.9), V(at.x, at.y, z + gap * 1.9), 0.03, "steel", 12), shop.rod(V(0, 0, z + side * gap * 1.9), V(0, 0, z + side * gap * 3.4), 0.04, "steel", 12));
    for (const mirror of [1, -1]) {
      const legNode = node("leg");
      legNode.position.z = z;
      if (mirror < 0) legNode.rotation.y = Math.PI;
      // Seen from behind, the crank of a mirrored leg turns the other way round.
      const angleOf = (angle: number) => (mirror > 0 ? angle + phase : Math.PI - angle - phase);
      const rest = leg(0), layer = mirror * gap * 0.55;
      const parts = {
        j: bar(holy.j, 0.085, "brass"), k: bar(holy.k, 0.085, "brass"), c: bar(holy.c, 0.08, "copper"), f: bar(holy.f, 0.08, "copper"),
        upper: new THREE.Group(), lower: new THREE.Group(),
      };
      const local = (from: P, axis: P, p: P): P => {
        const t = Math.atan2(axis[1] - from[1], axis[0] - from[0]), x = p[0] - from[0], y = p[1] - from[1];
        return [x * Math.cos(t) + y * Math.sin(t), -x * Math.sin(t) + y * Math.cos(t)];
      };
      const top = local(rest.pivot, rest.top, rest.top), back = local(rest.pivot, rest.top, rest.back);
      parts.upper.add(frame([0, 0], top, back, "paint"), pin([0, 0], 0, gap * 2.6), pin(top, 0, gap * 2.4), pin(back, 0, gap * 2.4));
      const knee = local(rest.under, rest.knee, rest.knee), foot = local(rest.under, rest.knee, rest.foot);
      parts.lower.add(frame([0, 0], knee, foot, "paint"), pin([0, 0], 0, gap * 2.6), pin(knee, 0, gap * 2.4));
      // The foot: a leather-faced iron ball that rolls a little as the leg swings.
      const sole = shop.mesh(new THREE.SphereGeometry(0.075, 20, 14).scale(1, 1, 1.15), "iron", "foot");
      sole.position.set(foot[0] * s, foot[1] * s, 0);
      parts.lower.add(sole);
      for (const [key, part] of Object.entries(parts)) {
        part.name = `${key}-${count++}`;
        legNode.add(part);
      }
      const put = (part: THREE.Object3D, from: P, to: P, z: number) => {
        part.position.set(from[0] * s, from[1] * s, z);
        part.rotation.z = Math.atan2(to[1] - from[1], to[0] - from[0]);
      };
      for (const part of Object.values(parts)) moving.push({ node: part, pose: () => {} });
      moving.push({ node: legNode, pose: (angle) => {
        const p = leg(angleOf(angle));
        put(parts.j, p.crank, p.top, layer + gap * 0.8);
        put(parts.k, p.crank, p.under, layer - gap * 0.8);
        put(parts.c, p.pivot, p.under, -gap * 0.8);
        put(parts.f, p.back, p.knee, gap * 0.8);
        put(parts.upper, p.pivot, p.top, 0);
        put(parts.lower, p.under, p.knee, 0);
      } });
    }
  }

  // Chassis: two riveted side frames inside the legs, joined by the pivot axles that carry them.
  const pivotX = holy.a * s, pivotY = -holy.l * s, inner = halfWidth - gap * 3;
  for (const x of [-pivotX, pivotX]) body.add(shop.rod(V(x, pivotY, -shaftEnd), V(x, pivotY, shaftEnd), 0.032, "steel", 14));
  for (const side of [-1, 1]) {
    const cheek = new THREE.Shape([[-1.28, 0.16], [-1.12, -0.02], [-0.98, -0.34], [0.98, -0.34], [1.12, -0.02], [1.28, 0.16], [1.28, 0.36], [-1.28, 0.36]].map(([x, y]) => new THREE.Vector2(x, y)));
    for (const x of [-0.62, 0, 0.62]) cheek.holes.push(new THREE.Path().absarc(x, x ? 0.02 : 0.12, x ? 0.17 : 0.001, 0, Math.PI * 2, true));
    const made = shop.plate(cheek, 0.05, "iron", 0.008);
    made.position.z = side * inner;
    body.add(made, shop.rivets(Array.from({ length: 15 }, (_, i) => V(-1.2 + (i / 14) * 2.4, 0.31, side * (inner + 0.026))), 0.017, "brass", V(0, 0, side)));
    const bearing = shop.turned([[0.046, -0.06], [0.12, -0.06], [0.12, 0.06], [0.046, 0.06]], "brass", 20);
    bearing.rotation.x = Math.PI / 2;
    bearing.position.z = side * inner;
    body.add(bearing);
  }
  for (const x of [-1.24, 1.24]) body.add(shop.box(0.07, 0.2, inner * 2, "iron", [x, 0.26, 0]));
  body.add(shop.box(2.5, 0.045, inner * 2 + 0.16, "wood", [0, 0.385, 0]));

  // Boiler, with bands, smokebox, funnel, dome and safety valve.
  const by = 0.88, br = 0.42, from = -0.86, to = 1.06;
  const barrel = shop.turned([[0, from], [br * 0.94, from], [br, from + 0.03], [br, to - 0.34], [br * 1.05, to - 0.34], [br * 1.05, to - 0.02], [br * 0.99, to], [0, to]], "copper", 40);
  barrel.rotation.z = -Math.PI / 2;
  barrel.position.y = by;
  body.add(barrel);
  for (const x of [from + 0.12, -0.38, 0.1, 0.56]) {
    const band = shop.turned([[br, -0.024], [br * 1.028, -0.02], [br * 1.028, 0.02], [br, 0.024]], "brass", 40);
    band.rotation.z = Math.PI / 2;
    band.position.set(x, by, 0);
    body.add(band);
  }
  const door = shop.turned([[0, 0], [br * 0.8, 0], [br * 0.8, 0.02], [br * 0.6, 0.055], [br * 0.2, 0.075], [0, 0.075]], "iron", 32);
  door.rotation.z = -Math.PI / 2;
  door.position.set(to, by, 0);
  const wheelLock = shop.mesh(new THREE.TorusGeometry(0.075, 0.012, 10, 24), "brass");
  wheelLock.rotation.y = Math.PI / 2;
  wheelLock.position.set(to + 0.12, by, 0);
  body.add(door, wheelLock, shop.rod(V(to + 0.05, by), V(to + 0.13, by), 0.02, "steel", 10), shop.rivets(Array.from({ length: 16 }, (_, i) => V(to + 0.004, by + Math.cos((i / 16) * Math.PI * 2) * br * 0.9, Math.sin((i / 16) * Math.PI * 2) * br * 0.9)), 0.016, "brass", V(1, 0)));
  const funnel = V(0.86, by + br * 0.93, 0);
  body.add(shop.turnedAt([[0.19, 0], [0.13, 0.07], [0.115, 0.14], [0.115, 0.52], [0.2, 0.74], [0.215, 0.76], [0.215, 0.81], [0.18, 0.81], [0.1, 0.55], [0.1, 0.4]], "iron", funnel, 28), shop.turnedAt([[0.2, 0], [0.228, 0], [0.228, 0.055], [0.2, 0.055]], "brass", V(funnel.x, funnel.y + 0.755), 28));
  body.add(shop.turnedAt([[0.16, 0], [0.16, 0.05], [0.13, 0.09], [0.13, 0.2], [0.115, 0.26], [0.07, 0.31], [0, 0.325]], "brass", V(0.32, by + br * 0.95), 26));
  body.add(shop.turnedAt([[0.06, 0], [0.06, 0.04], [0.035, 0.06], [0.035, 0.15], [0.055, 0.165], [0.055, 0.185], [0, 0.185]], "brass", V(-0.14, by + br * 0.98), 16));
  for (const x of [-0.6, 0.5]) body.add(shop.box(0.16, 0.2, 0.56, "iron", [x, 0.49, 0]));

  // The driver's stand: footplate, rail, seat, levers and lamps.
  const bench = V(-1.02, 0.41, 0);
  body.add(shop.box(0.34, 0.09, 0.62, "leather", [bench.x - 0.02, 0.8, 0]), shop.box(0.09, 0.42, 0.62, "leather", [bench.x - 0.2, 1.02, 0]), shop.box(0.3, 0.34, 0.54, "wood", [bench.x - 0.02, 0.58, 0]));
  for (const z of [-0.4, 0.4]) {
    body.add(shop.rod(V(-1.2, 0.4, z), V(-1.2, 1.28, z), 0.016, "brass", 10), shop.rod(V(-0.84, 0.4, z), V(-0.84, 1.28, z), 0.016, "brass", 10), shop.rod(V(-1.24, 1.28, z), V(-0.78, 1.28, z), 0.02, "brass", 10));
    const lamp = V(1.2, 0.62, z * 1.05);
    body.add(shop.rod(V(1.2, 0.38, z * 1.05), lamp, 0.016, "iron", 8));
    const shell = shop.turned([[0.03, -0.1], [0.085, -0.06], [0.1, 0.05], [0.112, 0.055], [0.112, 0.075], [0.09, 0.075]], "brass", 24), glow = shop.turned([[0.092, 0.062], [0.05, 0.08], [0, 0.084]], "lamp", 20);
    for (const part of [shell, glow]) {
      part.rotation.z = -Math.PI / 2;
      part.position.copy(lamp);
      body.add(part);
    }
  }
  for (const z of [-0.14, 0.02]) body.add(shop.rod(V(-0.78, 0.4, z + 0.3), V(-0.86, 1.0, z + 0.3), 0.012, "steel", 8), shop.mesh(new THREE.SphereGeometry(0.028, 14, 10), "trim").translateX(-0.86).translateY(1.0).translateZ(z + 0.3));

  // Engine on the frame: its pinion turns the crank wheel. Two double-acting cylinders give four beats a turn.
  const module = 0.02, big = 40, small = 10, ratio = big / small, reach = pitchRadius(big + small, module), drive = V(-0.42, Math.sqrt(reach ** 2 - 0.42 ** 2));
  const crankWheel = wheel(shop, { teeth: big, module, thickness: 0.05, bore: 0.045 });
  crankWheel.position.z = 0.2;
  crankshaft.add(crankWheel);
  const pinion = node("pinion"), gear = wheel(shop, { teeth: small, module, thickness: 0.06, bore: 0.024, role: "steel" });
  const towards = Math.atan2(drive.y, drive.x), resting = towards + Math.PI - ((0.5 - ((towards * big) / (Math.PI * 2))) * Math.PI * 2) / small;
  gear.rotation.z = resting;
  gear.position.z = 0.2;
  pinion.add(gear, shop.rod(V(0, 0, -0.36), V(0, 0, 0.36), 0.024, "steel", 12));
  pinion.position.copy(drive);
  moving.push({ node: pinion, pose: (angle) => { pinion.rotation.z = -angle * ratio; } });

  const beat = 60 / turnsPerMinute / ratio;
  const mouth = V(funnel.x, funnel.y + 0.82, 0);
  const jets: Jet[] = [0, 1, 2, 3].map((k) => ({ at: mouth, velocity: { x: 0.06, y: 1.45, z: 0 }, period: beat, offset: -beat * 8 + (k * beat) / 4, clouds: 6, life: 2.7, size: 0.085, strength: 0.95 }));
  const cloud = steam(jets, { color: shop.style.steam, wind: { x: inPlace ? -0.1 : -0.25, y: 0, z: 0.05 } });
  body.add(cloud.object);

  const omega = (turnsPerMinute * Math.PI) / 30, footRadius = 0.075;
  const stride = Math.abs(walk.stride) * s, sign = Math.sign(walk.stride);
  function pose(angle: number) {
    const turn = angle / (Math.PI * 2);
    for (const m of moving) m.pose(angle);
    const distance = (Math.floor(turn) * walk.stride + read(walk.travel, turn)) * s;
    object.position.set(inPlace ? 0 : distance, read(walk.height, turn) * s + footRadius, 0);
    return distance;
  }
  pose(0);
  settle(object, ["body", ...moving.map((m) => m.node.name)]);
  return {
    object, jets, stride, ratio, pose,
    sample(time) { cloud.sample(time); return pose(time * omega * sign); },
    clips() {
      const steps = 48, times = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * (60 / turnsPerMinute));
      const nodes = [...new Set(moving.map((m) => m.node))].filter((n) => !n.name.startsWith("leg-")), at = nodes.map(() => [] as number[]), turn = nodes.map(() => [] as number[]), lift: number[] = [];
      for (let i = 0; i <= steps; i++) {
        pose(sign * (i / steps) * Math.PI * 2);
        nodes.forEach((n, k) => { at[k].push(...n.position.toArray()); turn[k].push(...n.quaternion.toArray()); });
        lift.push(0, object.position.y, 0);
      }
      pose(0);
      return [new THREE.AnimationClip("walk", 60 / turnsPerMinute, [
        new THREE.VectorKeyframeTrack("walker.position", times, lift),
        ...nodes.flatMap((n, k) => [new THREE.VectorKeyframeTrack(`${n.name}.position`, times, at[k]), new THREE.QuaternionKeyframeTrack(`${n.name}.quaternion`, times, turn[k])]),
      ])];
    },
  };
}
