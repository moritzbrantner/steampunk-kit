// Spur wheels with involute flanks. Two wheels of one module run together at the sum of their pitch radii,
// at a constant ratio, whatever their tooth counts. All sizes in metres. Wheels lie in XY and turn about Z.
import * as THREE from "three";
import type { Shop } from "./shop.ts";
import type { Role } from "./styles.ts";

export const PRESSURE = THREE.MathUtils.degToRad(20);
/** Play between flanks, as a share of the module. Real wheels need it for oil and heat. */
export const BACKLASH = 0.06;
const ADDENDUM = 1, DEDENDUM = 1.25;
const involute = (a: number) => Math.tan(a) - a;

export const pitchRadius = (teeth: number, module: number) => (teeth * module) / 2;
export const outerRadius = (teeth: number, module: number) => pitchRadius(teeth, module) + ADDENDUM * module;
export const rootRadius = (teeth: number, module: number) => pitchRadius(teeth, module) - DEDENDUM * module;

/** Half the angle a tooth fills at a radius. */
export function toothHalfAngle(teeth: number, module: number, radius: number) {
  const pitch = pitchRadius(teeth, module), base = pitch * Math.cos(PRESSURE);
  const atPitch = Math.PI / (2 * teeth) - (BACKLASH * module) / (2 * pitch);
  // Below the base circle there is no involute. The flank runs straight to the root.
  const pressure = Math.acos(Math.min(1, base / Math.max(radius, base)));
  return Math.max(atPitch + involute(PRESSURE) - involute(pressure), 0.12 / teeth);
}

/** The outline, counter-clockwise, with the first tooth centred on +X. */
export function gearOutline(teeth: number, module: number, steps = 4): THREE.Vector2[] {
  if (!Number.isInteger(teeth) || teeth < 8) throw new Error("A wheel needs at least 8 whole teeth");
  const root = rootRadius(teeth, module), outer = outerRadius(teeth, module);
  const start = Math.max(root, pitchRadius(teeth, module) * Math.cos(PRESSURE));
  const radii = Array.from({ length: steps + 1 }, (_, i) => start + ((outer - start) * i) / steps);
  if (start > root + 1e-9) radii.unshift(root);
  const points: THREE.Vector2[] = [];
  for (let tooth = 0; tooth < teeth; tooth++) {
    const centre = (tooth / teeth) * Math.PI * 2;
    for (const r of radii) points.push(polar(r, centre - toothHalfAngle(teeth, module, r)));
    for (const r of [...radii].reverse()) points.push(polar(r, centre + toothHalfAngle(teeth, module, r)));
  }
  return points;
}
const polar = (r: number, a: number) => new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);

/** An opening between two arms. The arms keep their width from boss to rim, and lean when the style curves them. */
function opening(inner: number, outer: number, middle: number, half: number, arm: number, lean: number) {
  const steps = 8, path = new THREE.Path(), points: THREE.Vector2[] = [];
  const edge = (r: number, side: number) => middle + side * (half - Math.asin(Math.min(0.95, arm / 2 / r))) + lean * Math.sin(((r - inner) / (outer - inner)) * Math.PI * 0.5);
  const radius = (i: number) => inner + ((outer - inner) * i) / steps;
  for (let i = 0; i <= steps; i++) points.push(polar(radius(i), edge(radius(i), -1)));
  for (let i = 1; i < steps; i++) points.push(polar(outer, edge(outer, -1) + ((edge(outer, 1) - edge(outer, -1)) * i) / steps));
  for (let i = steps; i >= 0; i--) points.push(polar(radius(i), edge(radius(i), 1)));
  for (let i = steps - 1; i > 0; i--) points.push(polar(inner, edge(inner, -1) + ((edge(inner, 1) - edge(inner, -1)) * i) / steps));
  // Round the four corners, as a founder would, by leaving out the sharpest points.
  return path.setFromPoints(points.filter((_, i) => ![0, steps, steps * 2, steps * 3].includes(i))).closePath() as unknown as THREE.Path;
}

export type Wheel = { teeth: number; module: number; thickness: number; role?: Role; bore?: number };

/** A finished wheel: a toothed rim, a thinner web cut the way the style cuts it, a boss, its bolts and its key. */
export function wheel(shop: Shop, { teeth, module, thickness, role = "brass", bore = module * 1.6 }: Wheel) {
  const root = rootRadius(teeth, module), boss = Math.max(bore * 1.9, root * 0.24), rim = root - Math.max(module * 1.3, root * 0.09);
  const { cut } = shop.style, group = new THREE.Group(), bevel = Math.min(module * 0.1, thickness * 0.15);
  group.name = `wheel-${teeth}`;
  const toothed = new THREE.Shape(gearOutline(teeth, module));
  if (rim > boss * 1.35) {
    toothed.holes.push(new THREE.Path().absarc(0, 0, rim, 0, Math.PI * 2, true));
    const web = new THREE.Shape().absarc(0, 0, rim + bevel * 1.5, 0, Math.PI * 2, false) as THREE.Shape;
    const gap = rim - boss, clear = rim - module * 0.35;
    if (cut === "drilled") {
      const holes = teeth >= 30 ? 8 : teeth >= 20 ? 6 : 5, middle = (boss + rim) / 2;
      const size = Math.min(gap * 0.38, middle * Math.sin(Math.PI / holes) * 0.76);
      for (let i = 0; i < holes; i++) {
        const c = polar(middle, ((i + 0.5) / holes) * Math.PI * 2);
        web.holes.push(new THREE.Path().absarc(c.x, c.y, size, 0, Math.PI * 2, true));
      }
    } else {
      const arms = cut === "fine" ? (teeth >= 24 ? 8 : 5) : teeth >= 44 ? 8 : teeth >= 20 ? 6 : 5;
      const arm = Math.max((cut === "fine" ? 0.075 : 0.13) * root, module * 0.7);
      for (let i = 0; i < arms; i++) {
        const half = Math.PI / arms;
        if (half - Math.asin(Math.min(0.95, arm / 2 / boss)) > 0.08) web.holes.push(opening(boss, clear, i * half * 2 + half, half, arm, cut === "curved" ? 0.5 : 0));
      }
    }
    group.add(shop.plate(toothed, thickness, role, bevel, 24), shop.plate(web, thickness * 0.5, role, bevel, 24));
  } else group.add(shop.plate(toothed, thickness, role, bevel));
  const b = Math.min(boss, root * 0.7), deep = thickness * 0.82;
  const hub = shop.turned([[0, -deep], [bore * 1.4, -deep], [bore * 1.55, -deep * 0.86], [bore * 1.55, -thickness * 0.4], [b * 0.96, -thickness * 0.3], [b * 0.96, thickness * 0.3], [bore * 1.55, thickness * 0.4], [bore * 1.55, deep * 0.86], [bore * 1.4, deep], [0, deep]], cut === "curved" ? "trim" : teeth % 4 ? "iron" : role, 20);
  hub.rotation.x = Math.PI / 2;
  // A key makes slow turning visible on a round boss.
  group.add(hub, shop.box(bore * 0.5, bore * 0.55, deep * 2.08, "steel", [bore * 1.05, 0, 0]));
  if (b > bore * 2.4) {
    const bolts = teeth >= 40 ? 8 : 6, ring = (bore * 1.55 + b * 0.96) / 2;
    for (const s of [-1, 1]) group.add(shop.rivets(Array.from({ length: bolts }, (_, i) => ({ x: Math.cos(((i + 0.5) / bolts) * Math.PI * 2) * ring, y: Math.sin(((i + 0.5) / bolts) * Math.PI * 2) * ring, z: s * thickness * 0.34 })), Math.min(module * 0.28, (b - bore * 1.55) * 0.3), "steel", new THREE.Vector3(0, 0, s)));
  }
  return group;
}

/** The gaps of a ring gear: a wheel's outline, deeper outside and shallower inside, with play for the planet's teeth. */
export function ringOutline(teeth: number, module: number, steps = 4): THREE.Vector2[] {
  const pitch = pitchRadius(teeth, module), base = pitch * Math.cos(PRESSURE), points: THREE.Vector2[] = [];
  const radii = Array.from({ length: steps + 1 }, (_, i) => pitch + module * (-ADDENDUM * 0.9 + ((ADDENDUM * 0.9 + DEDENDUM) * i) / steps));
  const half = (r: number) => Math.PI / (2 * teeth) + (BACKLASH * module) / (2 * pitch) + involute(PRESSURE) - involute(Math.acos(Math.min(1, base / Math.max(r, base))));
  for (let gap = 0; gap < teeth; gap++) {
    const centre = (gap / teeth) * Math.PI * 2;
    for (const r of radii) points.push(polar(r, centre - half(r)));
    for (const r of [...radii].reverse()) points.push(polar(r, centre + half(r)));
  }
  return points;
}
/** A ring gear in a flanged housing. The first gap is centred on +X. */
export function ringGear(shop: Shop, teeth: number, module: number, thickness: number, role: Role = "iron") {
  const outer = pitchRadius(teeth, module) + module * 4, shape = new THREE.Shape().absarc(0, 0, outer, 0, Math.PI * 2, false) as THREE.Shape;
  shape.holes.push(new THREE.Path().setFromPoints(ringOutline(teeth, module).reverse()).closePath() as unknown as THREE.Path);
  const group = new THREE.Group();
  group.name = `ring-${teeth}`;
  group.add(shop.plate(shape, thickness, role, module * 0.1, 64), shop.rivets(Array.from({ length: 18 }, (_, i) => ({ x: Math.cos((i / 18) * Math.PI * 2) * (outer - module * 1.3), y: Math.sin((i / 18) * Math.PI * 2) * (outer - module * 1.3), z: thickness / 2 })), module * 0.45, "brass"));
  return group;
}

/** The angle at which wheel B must stand so that its teeth fill A's gaps. `towards` points from A's centre to B's. */
export function meshAngle(angleA: number, teethA: number, teethB: number, towards: number) {
  const step = Math.PI * 2;
  const a = ((towards - angleA) * teethA) / step;
  const b = 0.5 - a;
  return towards + Math.PI - (b * step) / teethB;
}
/** The same for a planet A inside a ring B, whose first gap stands at angle zero. The gap receives the planet's tooth. */
export function ringAngle(angleA: number, teethA: number, teethRing: number, towards: number) {
  return towards - ((towards - angleA) * teethA) / teethRing;
}
