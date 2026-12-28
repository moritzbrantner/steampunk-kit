// A planetary gear. Hold the ring, the carrier or the sun, and the same wheels give three different gears.
import { settle } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { meshAngle, pitchRadius, ringAngle, ringGear, wheel } from "./gears.ts";
import type { Shop } from "./shop.ts";
import { epicyclic, planetsFit, show, value } from "./train.ts";

export type Held = "ring" | "carrier" | "sun";
export type Planetary = { object: THREE.Group; ratio: string; turn(input: number): void; clips(seconds: number): THREE.AnimationClip[]; facts: Record<string, string | number> };

export function buildPlanetary(shop: Shop, { sun = 24, planet = 18, planets = 3, held = "ring" as Held, module = 0.026 } = {}): Planetary {
  // Unequal seats would jam. Take the nearest number of planets that fits.
  const count = [planets, planets - 1, planets + 1, 3, 2, 1].find((n) => n > 0 && n <= 6 && planetsFit(sun, planet, n) && fitsRound(sun, planet, n)) ?? 1;
  const gear = epicyclic(sun, planet, held), rate = value(gear.rate), reach = pitchRadius(sun + planet, module), thickness = module * 3;
  const object = new THREE.Group();
  object.name = "planetary";
  const named = (name: string, ...children: THREE.Object3D[]) => {
    const g = new THREE.Group();
    g.name = name;
    if (children.length) g.add(...children);
    object.add(g);
    return g;
  };
  const size = pitchRadius(gear.ring, module) + module * 4;
  const sunWheel = named("sun", wheel(shop, { teeth: sun, module, thickness, bore: module * 1.7 }));
  const ring = named("ring", ringGear(shop, gear.ring, module, thickness * 1.15));
  const seats = Array.from({ length: count }, (_, i) => (i / count) * Math.PI * 2);
  const spider = new THREE.Shape().absarc(0, 0, module * 5, 0, Math.PI * 2, false) as THREE.Shape;
  const carrier = named("carrier", shop.plate(spider, module * 1.1, "paint", module * 0.15, 24).translateZ(-thickness * 1.05));
  const wheels = seats.map((seat, i) => {
    const at = { x: Math.cos(seat) * reach, y: Math.sin(seat) * reach };
    const arm = shop.box(reach, module * 4, module * 1.1, "paint", [at.x / 2, at.y / 2, -thickness * 1.05]);
    arm.rotation.z = seat;
    const eye = shop.turned([[0, 0], [module * 3, 0], [module * 3, module * 1.1], [0, module * 1.1]], "paint", 24);
    eye.rotation.x = Math.PI / 2;
    eye.position.set(at.x, at.y, -thickness * 1.05 - module * 0.55);
    carrier.add(arm, eye, shop.rod({ ...at, z: -thickness * 1.4 }, { ...at, z: thickness * 0.9 }, module * 1.1, "steel", 14));
    const p = wheel(shop, { teeth: planet, module, thickness, role: "copper", bore: module * 1.1 });
    p.name = `planet-${i}`;
    p.position.set(at.x, at.y, 0);
    carrier.add(p);
    return { node: p, seat };
  });
  sunWheel.add(shop.rod({ x: 0, y: 0, z: -thickness * 0.6 }, { x: 0, y: 0, z: thickness * 2.6 }, module * 1.6, "steel", 16));
  carrier.add(shop.rod({ x: 0, y: 0, z: -thickness * 3 }, { x: 0, y: 0, z: -thickness * 0.85 }, module * 1.6, "steel", 16));
  // A stand holds the housing by its rim. A brake band shows which member is held.
  const stand = named("stand");
  stand.add(shop.box(size * 1.5, 0.06, thickness * 5, "iron", [0, -size * 1.32, 0]));
  for (const s of [-1, 1]) stand.add(shop.rod({ x: s * size * 0.62, y: -size * 1.3, z: -thickness * 1.9 }, { x: s * size * 0.3, y: 0, z: -thickness * 2.3 }, module * 0.9, "iron", 12));
  const bearing = shop.turned([[module * 1.7, -thickness * 0.3], [module * 4, -thickness * 0.3], [module * 4, thickness * 0.3], [module * 1.7, thickness * 0.3]], "brass", 20);
  bearing.rotation.x = Math.PI / 2;
  bearing.position.z = -thickness * 2.3;
  stand.add(bearing, shop.box(size * 0.66, module * 2.4, module * 1.6, "iron", [0, 0, -thickness * 2.3]));

  function turn(input: number) {
    const member = { sun: 0, carrier: 0, ring: 0 };
    member[gear.input] = input;
    member[gear.output] = input * rate;
    sunWheel.rotation.z = member.sun;
    carrier.rotation.z = member.carrier;
    // Seen from the carrier, the sun turns by the difference, and each planet answers it.
    const seen = member.sun - member.carrier;
    wheels.forEach(({ node, seat }) => { node.rotation.z = meshAngle(seen, sun, planet, seat); });
    ring.rotation.z = member.ring + ringAngle(meshAngle(0, sun, planet, 0), planet, gear.ring, 0);
  }
  turn(0);
  settle(object, ["sun", "ring", "carrier", ...wheels.map((w) => w.node.name)]);
  return {
    object, turn, ratio: show(gear.rate),
    facts: { "Ring teeth": gear.ring, Planets: count, Driven: `${gear.input} → ${gear.output}`, "Output per turn": show(gear.rate) },
    clips(seconds) {
      // After as many turns as the output's denominator, everything stands where it began.
      const turns = Number(gear.rate.under), steps = turns * 24, times = Array.from({ length: steps + 1 }, (_, i) => (i / steps) * seconds * turns);
      const nodes = [sunWheel, ring, carrier, ...wheels.map((w) => w.node)], values = nodes.map(() => [] as number[]);
      for (let i = 0; i <= steps; i++) {
        turn((i / steps) * turns * Math.PI * 2);
        nodes.forEach((n, k) => values[k].push(...n.quaternion.toArray()));
      }
      turn(0);
      return [new THREE.AnimationClip(`${held}-held`, seconds * turns, nodes.map((n, k) => new THREE.QuaternionKeyframeTrack(`${n.name}.quaternion`, times, values[k])))];
    },
  };
}
/** Neighbouring planets must not touch each other. */
const fitsRound = (sun: number, planet: number, count: number) => count === 1 || (sun + planet) * Math.sin(Math.PI / count) > planet + 2.4;
