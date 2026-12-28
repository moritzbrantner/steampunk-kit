// A tower clock whose hands follow from its pendulum: a rod of 0.994 m swings once a second, the escape wheel lets one
// of its 30 teeth pass on every second swing, and two pairs of wheels bring its minute down to the hour.
import { settle } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { pitchRadius, wheel } from "./gears.ts";
import type { Shop } from "./shop.ts";
import { type Link, type Placed, solve, value } from "./train.ts";

export const GRAVITY = 9.80665;
/** Seconds for a full swing there and back. */
export const swing = (length: number, gravity = GRAVITY) => 2 * Math.PI * Math.sqrt(length / gravity);
export const secondsPendulum = GRAVITY / Math.PI ** 2;

const M = 0.0125, SPREAD = Math.PI * 0.5;
// The minute arbor stands in the middle of the dial and the escape arbor below it, where everybody can watch it work.
export const movement = (() => {
  const centre = { x: 0, y: 0 }, reach1 = pitchRadius(64 + 8, M), reach2 = pitchRadius(60 + 8, M);
  const third = { x: reach1 * Math.sin(0.62), y: -reach1 * Math.cos(0.62) };
  const escape = { x: 0, y: third.y - Math.sqrt(reach2 ** 2 - third.x ** 2) };
  const motion = pitchRadius(40, M), minute = { x: -motion * Math.sin(0.9), y: motion * Math.cos(0.9) };
  const wheels: Placed[] = [
    { id: "escape-pinion", shaft: "escape", teeth: 8, ...escape, layer: 1 },
    { id: "third-wheel", shaft: "third", teeth: 60, ...third, layer: 1 },
    { id: "third-pinion", shaft: "third", teeth: 8, ...third, layer: 2 },
    { id: "centre-wheel", shaft: "minute", teeth: 64, ...centre, layer: 2 },
    { id: "cannon-pinion", shaft: "minute", teeth: 10, ...centre, layer: 4 },
    { id: "minute-wheel", shaft: "motion", teeth: 30, ...minute, layer: 4 },
    { id: "minute-pinion", shaft: "motion", teeth: 8, ...minute, layer: 5 },
    { id: "hour-wheel", shaft: "hour", teeth: 32, ...centre, layer: 5 },
  ];
  const links: Link[] = [["escape-pinion", "third-wheel"], ["third-pinion", "centre-wheel"], ["cannon-pinion", "minute-wheel"], ["minute-pinion", "hour-wheel"]].map(([a, b]) => ({ kind: "mesh", a, b }));
  return { wheels, links, escape, module: M };
})();
export const clockRates = () => solve(movement, "escape").rates;

export type Tick = { /** Whole seconds let through. */ beats: number; /** Radians the escape wheel has turned. */ escape: number; pendulum: number };
/** The state at a moment. A tooth passes as the pendulum goes through the middle, and takes a twelfth of a second. */
export function tick(seconds: number, length = secondsPendulum, amplitude = 0.052): Tick {
  const beat = swing(length) / 2, x = seconds / beat, beats = Math.floor(x), since = (x - beats) * beat;
  const jump = Math.min(1, since / 0.085), eased = jump * jump * (3 - 2 * jump);
  return { beats, escape: ((beats - 1 + eased) * Math.PI * 2) / 60, pendulum: amplitude * Math.sin(Math.PI * x) };
}

export type Clock = { object: THREE.Group; /** Seconds shown gain on true seconds when the pendulum is short. */ rate: number; show(secondsOfDay: number, seconds: number): void; clips(): THREE.AnimationClip[] };

export function buildClock(shop: Shop, { length = secondsPendulum, faceRadius = 0.52 } = {}): Clock {
  const whole = new THREE.Group(), object = new THREE.Group(), deep = 0.052, thickness = 0.024;
  whole.name = "clock";
  object.name = "movement";
  whole.add(object);
  const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const solved = solve(movement, "escape"), rates = solved.rates, zOf = (layer: number) => (layer - 5) * deep;
  const arbors = new Map<string, THREE.Group>();
  const arbor = (shaft: string) => {
    let g = arbors.get(shaft);
    if (!g) {
      arbors.set(shaft, g = new THREE.Group());
      g.name = `arbor-${shaft}`;
      const w = movement.wheels.find((k) => k.shaft === shaft)!;
      g.position.set(w.x, w.y, 0);
      object.add(g);
    }
    return g;
  };
  for (const w of movement.wheels) {
    const made = wheel(shop, { teeth: w.teeth, module: M, thickness: w.teeth < 12 ? deep * 0.8 : thickness, bore: w.shaft === "hour" ? 0.016 : 0.0105, role: w.teeth < 12 ? "steel" : w.shaft === "motion" ? "copper" : "brass" });
    made.position.z = zOf(w.layer);
    made.rotation.z = solved.rest.get(w.id) ?? 0;
    arbor(w.shaft).add(made);
  }
  const backZ = zOf(-1.2), frontZ = zOf(3.1);
  for (const [shaft, from, to] of [["escape", backZ - 0.1, frontZ], ["third", backZ, frontZ], ["minute", backZ, 0.105], ["motion", frontZ, zOf(5.7)]] as const) arbor(shaft).add(shop.rod(V(0, 0, from), V(0, 0, to), 0.009, "steel", 12));

  // Escape wheel: thirty pointed teeth that lean into the turn, on slim arms.
  const R = 0.165, teeth = 30, outline: THREE.Vector2[] = [];
  const spot = (r: number, a: number) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, step = (Math.PI * 2) / teeth;
    outline.push(spot(R * 0.83, a - step * 0.42), spot(R * 0.88, a - step * 0.16), spot(R, a - step * 0.02), spot(R, a + step * 0.02), spot(R * 0.86, a + step * 0.1), spot(R * 0.83, a + step * 0.2));
  }
  const escape = new THREE.Shape(outline);
  escape.holes.push(...Array.from({ length: 5 }, (_, i) => {
    const half = Math.PI / 5, m = i * half * 2 + half, p: THREE.Vector2[] = [];
    for (let k = 0; k <= 8; k++) p.push(spot(R * 0.74, m + (k / 4 - 1) * (half - 0.09)));
    for (let k = 8; k >= 0; k--) p.push(spot(R * 0.24, m + (k / 4 - 1) * (half - 0.28)));
    return new THREE.Path().setFromPoints(p.reverse()).closePath() as unknown as THREE.Path;
  }));
  const escapeZ = zOf(0), escapeWheel = shop.plate(escape, 0.014, "steel", 0.002, 4);
  escapeWheel.name = "escape-wheel";
  escapeWheel.position.z = escapeZ;
  const boss = shop.turned([[0, -0.016], [0.03, -0.016], [0.03, 0.016], [0, 0.016]], "brass", 18);
  boss.rotation.x = Math.PI / 2;
  boss.position.z = escapeZ;
  arbor("escape").add(escapeWheel, boss);

  // Anchor: its pallets reach over seven and a half teeth, so one lets go as the other catches.
  const hang = V(0, movement.escape.y + R / Math.cos(SPREAD / 2), escapeZ), anchor = new THREE.Group();
  anchor.name = "anchor";
  anchor.position.copy(hang);
  const armLong = R * Math.tan(SPREAD / 2), curve = new THREE.Shape();
  const p = (x: number, y: number) => new THREE.Vector2(x * armLong, y * armLong);
  const c = Math.SQRT1_2;
  curve.setFromPoints([p(0, 0.2), p(0.42, 0.02), p(c + 0.13, -c + 0.22), p(c + 0.1, -c - 0.06), p(c - 0.02, -c - 0.05), p(c - 0.04, -c + 0.13), p(0.3, -0.22), p(0, -0.13), p(-0.3, -0.22), p(-c + 0.04, -c + 0.13), p(-c + 0.02, -c - 0.05), p(-c - 0.1, -c - 0.06), p(-c - 0.13, -c + 0.22), p(-0.42, 0.02)]);
  anchor.add(shop.plate(curve, 0.02, "trim", 0.003, 6), shop.rod(V(0, 0, backZ - escapeZ - 0.13), V(0, 0, frontZ - escapeZ), 0.009, "steel", 12));
  object.add(anchor);

  // The pendulum hangs behind the frame from the anchor's own axis.
  const pendulum = new THREE.Group(), pz = backZ - 0.09;
  pendulum.name = "pendulum";
  pendulum.position.set(hang.x, hang.y, pz);
  pendulum.add(shop.rod(V(0, 0.02), V(0, -length - 0.2), 0.0095, "wood", 12));
  const bob = shop.turned([[0, -0.034], [0.06, -0.032], [0.128, -0.014], [0.136, 0], [0.128, 0.014], [0.06, 0.032], [0, 0.034]], "brass", 40);
  bob.rotation.x = Math.PI / 2;
  bob.position.y = -length;
  const nut = shop.turned([[0, -0.018], [0.026, -0.018], [0.026, 0.018], [0, 0.018]], "steel", 8);
  nut.position.y = -length - 0.165;
  pendulum.add(bob, nut);
  object.add(pendulum);

  // Two open plates carry the arbors, with turned pillars between them.
  const top = 0.4, low = movement.escape.y - 0.24, wide = 0.33, floor = hang.y - length - 0.36;
  const arch = () => {
    const shape = new THREE.Shape();
    shape.moveTo(-wide, low).lineTo(wide, low).lineTo(wide, top - 0.24).quadraticCurveTo(wide * 0.95, top, 0, top).quadraticCurveTo(-wide * 0.95, top, -wide, top - 0.24).closePath();
    const hole = new THREE.Path(), e = 0.05;
    hole.moveTo(-wide + e, low + e).lineTo(-wide + e, top - 0.26).quadraticCurveTo(-wide * 0.86, top - e, 0, top - e).quadraticCurveTo(wide * 0.86, top - e, wide - e, top - 0.26).lineTo(wide - e, low + e).closePath();
    shape.holes.push(hole);
    return shape;
  };
  for (const z of [backZ, frontZ]) {
    const plate = shop.plate(arch(), 0.018, "iron", 0.003, 14);
    plate.position.z = z;
    object.add(plate);
    // Cocks: a bar across the opening at the height of every arbor.
    for (const y of new Set([0, movement.wheels[1].y, movement.escape.y, hang.y].map((v) => Number(v.toFixed(4))))) if (y < top - 0.06) {
      const reach = y > top - 0.24 ? wide * Math.sqrt(Math.max(0.05, 1 - ((y - (top - 0.24)) / 0.26) ** 2)) : wide;
      object.add(shop.box(reach * 2 - 0.04, 0.034, 0.016, "iron", [0, y, z]));
    }
    for (const w of new Map(movement.wheels.filter((k) => k.shaft !== "motion" && k.shaft !== "hour").map((k) => [k.shaft, k])).values()) {
      const seat = shop.turned([[0, -0.013], [0.021, -0.013], [0.021, 0.013], [0, 0.013]], "brass", 16);
      seat.rotation.x = Math.PI / 2;
      seat.position.set(w.x, w.y, z);
      object.add(seat);
    }
  }
  for (const [x, y] of [[-wide + 0.025, low + 0.03], [wide - 0.025, low + 0.03], [-wide + 0.025, top - 0.27], [wide - 0.025, top - 0.27]]) {
    const long = frontZ - backZ, pillar = shop.turned([[0, 0], [0.024, 0], [0.024, 0.012], [0.013, 0.02], [0.018, long / 2], [0.013, long - 0.02], [0.024, long - 0.012], [0.024, long], [0, long]], "brass", 18);
    pillar.rotation.x = Math.PI / 2;
    pillar.position.set(x, y, backZ);
    object.add(pillar);
  }

  // A cast stand takes the frame down to the floor on either side of the pendulum.
  for (const x of [-1, 1]) {
    for (const z of [backZ, frontZ]) object.add(shop.rod(V(x * (wide - 0.02), low + 0.02, z), V(x * (wide + 0.1), floor + 0.08, z + Math.sign(z - (backZ + frontZ) / 2) * 0.12), 0.021, "iron", 14, 0.026));
    object.add(shop.box(0.1, 0.07, frontZ - backZ + 0.44, "iron", [x * (wide + 0.1), floor + 0.05, (backZ + frontZ) / 2]));
    for (const y of [0.35, 0.7]) object.add(shop.rod(V(x * (wide - 0.02 + 0.12 * y), low + (floor - low) * y, backZ - 0.12 * y), V(x * (wide - 0.02 + 0.12 * y), low + (floor - low) * y, frontZ + 0.12 * y), 0.012, "brass", 10));
  }
  for (const z of [backZ - 0.09, frontZ + 0.09]) object.add(shop.rod(V(-wide - 0.07, low + (floor - low) * 0.7, z), V(wide + 0.07, low + (floor - low) * 0.7, z), 0.013, "brass", 10));
  for (const x of [-1, 1]) for (const z of [-1, 1]) object.add(shop.turnedAt([[0, 0], [0.05, 0], [0.05, 0.012], [0.03, 0.03], [0, 0.03]], "brass", V(x * (wide + 0.1), floor - 0.012, (backZ + frontZ) / 2 + z * ((frontZ - backZ) / 2 + 0.16)), 16));

  // A skeleton dial: two rings, twelve numerals, sixty dots, and nothing in front of the wheels.
  const dialZ = 0.045, F = faceRadius;
  for (const [inner, outer, role] of [[F * 0.965, F * 1.05, "brass"], [F * 0.62, F * 0.965, "ivory"], [F * 0.585, F * 0.625, "brass"]] as const) {
    const ring = shop.turned([[inner, 0], [outer, 0], [outer, role === "ivory" ? 0.012 : 0.026], [inner, role === "ivory" ? 0.012 : 0.026], [inner, 0]], role, 84);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = dialZ;
    object.add(ring);
  }
  object.add(shop.rivets(Array.from({ length: 60 }, (_, i) => V(Math.sin((i / 30) * Math.PI) * F * 0.93, Math.cos((i / 30) * Math.PI) * F * 0.93, dialZ + 0.01)).filter((_, i) => i % 5), F * 0.0085, "iron"));
  ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach((text, i) => {
    const mark = numeral(shop, text, F * 0.2);
    const a = (i / 12) * Math.PI * 2, r = F * 0.785;
    mark.position.set(Math.sin(a) * r, Math.cos(a) * r, dialZ + 0.014);
    mark.rotation.z = -a;
    object.add(mark, shop.box(F * 0.012, F * 0.045, 0.006, "iron", [Math.sin(a) * F * 0.93, Math.cos(a) * F * 0.93, dialZ + 0.013]));
    object.children.at(-1)!.rotation.z = -a;
  });
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    object.add(shop.rod(V(Math.cos(a) * F * 0.61, Math.sin(a) * F * 0.61, dialZ + 0.006), V(Math.cos(a) * wide * 1.02, Math.sin(a) * wide * 1.02, frontZ), 0.009, "brass", 10));
  }
  // Hands: pierced, with a counterweight. The hour hand rides on the hour wheel's pipe.
  const hand = (long: number, spade: number) => {
    const s = new THREE.Shape();
    s.moveTo(-0.007, -long * 0.2).lineTo(0.007, -long * 0.2).lineTo(0.0085, long * 0.6).quadraticCurveTo(spade, long * 0.66, spade * 0.92, long * 0.76).quadraticCurveTo(0.012, long * 0.84, 0.0025, long).lineTo(-0.0025, long).quadraticCurveTo(-0.012, long * 0.84, -spade * 0.92, long * 0.76).quadraticCurveTo(-spade, long * 0.66, -0.0085, long * 0.6).closePath();
    s.holes.push(new THREE.Path().absarc(0, long * 0.735, spade * 0.5, 0, Math.PI * 2, true));
    return shop.plate(s, 0.007, "iron", 0.0012, 10);
  };
  const minuteHand = new THREE.Group(), hourHand = new THREE.Group();
  minuteHand.name = "minute-hand";
  hourHand.name = "hour-hand";
  minuteHand.add(hand(F * 0.9, 0.03));
  hourHand.add(hand(F * 0.6, 0.042));
  minuteHand.position.z = dialZ + 0.052;
  hourHand.position.z = dialZ + 0.036;
  const cap = shop.turned([[0, 0], [0.026, 0], [0.026, 0.006], [0.014, 0.016], [0, 0.018]], "brass", 20);
  cap.rotation.x = Math.PI / 2;
  cap.position.z = 0.004;
  minuteHand.add(cap);
  object.add(minuteHand, hourHand);

  const rate = (value(rates.get("minute")!) / value(rates.get("escape")!)) * 60;
  const beat = swing(length) / 2;
  function show(secondsOfDay: number, seconds: number) {
    const now = tick(seconds, length);
    // The escape wheel turns against the clock seen from the front only if the train says so. Follow the train.
    const minuteTurn = -(secondsOfDay + (now.escape * 30) / Math.PI) / 3600;
    const escapeTurn = (minuteTurn / value(rates.get("minute")!)) * Math.PI * 2;
    for (const [shaft, g] of arbors) g.rotation.z = escapeTurn * value(rates.get(shaft)!);
    minuteHand.rotation.z = minuteTurn * Math.PI * 2;
    hourHand.rotation.z = (minuteTurn / 12) * Math.PI * 2;
    pendulum.rotation.z = now.pendulum;
    anchor.rotation.z = now.pendulum * 0.9;
  }
  object.position.y = 0.012 - floor;
  show(10 * 3600 + 8 * 60, 0.5);
  settle(whole, ["movement", ...[...arbors.values(), minuteHand, hourHand, pendulum, anchor].map((n) => n.name)]);
  return {
    object: whole, rate: rate ? 1 / beat : 0, show,
    clips() {
      // One minute: the escape wheel comes round once, so the clip loops for everything but the hands.
      const times: number[] = [], nodes = [arbor("escape"), pendulum, anchor], values = nodes.map(() => [] as number[]);
      for (let i = 0; i < 60; i++) for (const part of [0, 0.03, 0.06, 0.09, 0.25, 0.5, 0.75]) times.push((i + part) * beat);
      times.push(60 * beat);
      for (const t of times) {
        show(0, t);
        nodes.forEach((n, k) => values[k].push(...n.quaternion.toArray()));
      }
      show(10 * 3600 + 8 * 60, 0.5);
      return [new THREE.AnimationClip("run", 60 * beat, nodes.map((n, k) => new THREE.QuaternionKeyframeTrack(`${n.name}.quaternion`, times, values[k])))];
    },
  };
}

/** Roman numerals cut from plate: broad and fine strokes, with serifs. */
function numeral(shop: Shop, text: string, height: number) {
  const group = new THREE.Group(), broad = height * 0.13, fine = height * 0.05, step: Record<string, number> = { I: height * 0.25, V: height * 0.55, X: height * 0.52 };
  const total = [...text].reduce((n, c) => n + step[c], 0);
  let x = -total / 2;
  const stroke = (x0: number, x1: number, w: number) => {
    const s = new THREE.Shape([[x0 - w / 2, -height / 2], [x0 + w / 2, -height / 2], [x1 + w / 2, height / 2], [x1 - w / 2, height / 2]].map(([a, b]) => new THREE.Vector2(a, b)));
    group.add(shop.plate(s, 0.006, "iron", 0.0008, 1));
  };
  for (const c of text) {
    const m = x + step[c] / 2, w = step[c] * 0.34;
    if (c === "I") stroke(m, m, broad);
    if (c === "V") { stroke(m, m - w, broad); stroke(m, m + w, fine); }
    if (c === "X") { stroke(m + w, m - w, broad); stroke(m - w, m + w, fine); }
    x += step[c];
  }
  for (const y of [-1, 1]) group.add(shop.box(total * 1.02, height * 0.035, 0.006, "iron", [0, (y * height) / 2, 0]));
  return group;
}
