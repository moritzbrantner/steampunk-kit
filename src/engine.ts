// A double-acting mill engine. One pressure sets everything: it balances the load at a speed, the governor opens
// or closes to hold that speed, and every dead centre lets out one puff.
import * as THREE from "three";
import { gauge } from "./gauge.ts";
import { type Jet, jetData, steam } from "./steam.ts";
import { settle } from "@moritzbrantner/asset-kit-core";
import type { Shop } from "./shop.ts";

export const machine = { bore: 0.34, crank: 0.3, rod: 1.05, wheel: 1.05, eccentric: 0.07, lap: 1.7, governorGear: 1.8, arm: 0.34, limit: 9 };

/** Piston position along the cylinder axis, measured from the crankshaft. */
export function crosshead(angle: number, crank = machine.crank, rod = machine.rod) {
  return crank * Math.cos(angle) + Math.sqrt(rod ** 2 - (crank * Math.sin(angle)) ** 2);
}
/** The slide valve runs ahead of the crank by a quarter turn and its angle of advance. */
export const valveShift = (angle: number) => machine.eccentric * Math.cos(angle + machine.lap);

/** Where the driving torque of the steam meets the load. Pressure in bar, load from 0 to 1. */
export function running(pressure: number, load: number, setSpeed = 95) {
  const area = Math.PI * (machine.bore / 2) ** 2, stroke = machine.crank * 2;
  const torque = (bar: number, admission: number) => (bar * 1e5 * (0.03 + 0.75 * admission) * area * stroke * 2) / (Math.PI * 2);
  const drag = 320 + 1500 * load, perSpeed = 150 + 420 * load;
  const speed = (admission: number) => Math.max(0, (torque(Math.max(0, pressure - 0.6), admission) - drag) / perSpeed);
  // The governor only ever closes the valve. Below its speed the engine gets all the steam there is.
  const target = (setSpeed * Math.PI) / 30;
  let low = 0, high = 1;
  if (speed(1) <= target) low = 1;
  else for (let i = 0; i < 30; i++) {
    const middle = (low + high) / 2;
    if (speed(middle) > target) high = middle;
    else low = middle;
  }
  const omega = speed(low);
  return { omega, rpm: (omega * 30) / Math.PI, admission: low, kilowatts: ((drag + perSpeed * omega) * omega) / 1000, venting: pressure > machine.limit };
}
/** Watt's governor: the balls rise until gravity and their circling balance. */
export function ballAngle(omega: number, arm = machine.arm) {
  const spin = omega * machine.governorGear, least = 0.32;
  return spin ? Math.max(least, Math.min(1.25, Math.acos(Math.min(1, 9.81 / (spin * spin * arm))))) : least;
}

export type Engine = { object: THREE.Group; state: ReturnType<typeof running>; period: number; jets: Jet[]; sample(time: number): void; clips(): THREE.AnimationClip[] };

export function buildEngine(shop: Shop, { pressure = 6, load = 0.5, setSpeed = 95 } = {}): Engine {
  const { bore, crank, rod, wheel: radius } = machine;
  const state = running(pressure, load, setSpeed), period = state.omega ? (Math.PI * 2) / state.omega : 1e6;
  const object = new THREE.Group(), axis = 1.25, shaftX = -1.1;
  object.name = "engine";
  const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);

  // Bed: masonry, an iron sole and two cheeks that carry the crankshaft.
  object.add(shop.box(4.2, 0.5, 1.5, "stone", [0.35, 0.25, 0]), shop.box(4, 0.1, 0.62, "iron", [0.4, 0.55, 0]));
  for (const z of [-0.36, 0.36]) {
    const cheek = new THREE.Shape([[-0.34, 0], [0.34, 0], [0.16, axis - 0.5], [-0.16, axis - 0.5]].map(([x, y]) => new THREE.Vector2(x, y)));
    const plate = shop.plate(cheek, 0.13, "paint");
    plate.position.set(shaftX, 0.5, z);
    const block = shop.turned([[0, -0.1], [0.15, -0.1], [0.17, -0.07], [0.17, 0.07], [0.15, 0.1], [0, 0.1]], "brass");
    block.rotation.x = Math.PI / 2;
    block.position.set(shaftX, axis, z);
    object.add(plate, block);
  }
  // Cylinder with lagging, bands, covers and studs.
  const middle = shaftX + rod + crank + 0.86, half = crank + 0.16;
  const barrel = shop.turned([[0, -half - 0.07], [bore * 0.82, -half - 0.07], [bore * 0.82, -half], [bore * 0.68, -half], [bore * 0.68, half], [bore * 0.82, half], [bore * 0.82, half + 0.07], [0, half + 0.07]], "wood", 28);
  barrel.rotation.z = -Math.PI / 2;
  barrel.position.set(middle, axis, 0);
  object.add(barrel);
  for (const s of [-1, 1]) {
    const cover = shop.turned([[0, 0], [bore * 0.84, 0], [bore * 0.84, 0.05], [bore * 0.5, 0.07], [bore * 0.42, 0.12], [0, 0.13]], "brass", 28);
    cover.rotation.z = (-s * Math.PI) / 2;
    cover.position.set(middle + s * (half + 0.04), axis, 0);
    object.add(cover, shop.rivets(Array.from({ length: 10 }, (_, i) => V(middle + s * (half + 0.09), axis + Math.cos((i / 10) * Math.PI * 2) * bore * 0.72, Math.sin((i / 10) * Math.PI * 2) * bore * 0.72)), 0.022, "steel", V(s, 0)));
    const band = shop.turned([[bore * 0.68, -0.025], [bore * 0.7, -0.025], [bore * 0.7, 0.025], [bore * 0.68, 0.025]], "brass", 28);
    band.rotation.z = Math.PI / 2;
    band.position.set(middle + s * half * 0.45, axis, 0);
    object.add(band);
  }
  // A cast cradle, hollowed to the cylinder's curve and splayed to its foot bolts.
  const seat = bore * 0.7, drop = axis - 0.6, cradle = new THREE.Shape();
  cradle.moveTo(-0.33, -drop).lineTo(0.33, -drop).lineTo(0.33, -drop + 0.05).quadraticCurveTo(0.19, -drop + 0.1, 0.19, -drop + 0.26).lineTo(seat * 0.96, -seat * 0.28);
  cradle.absarc(0, 0, seat, -0.28, Math.PI + 0.28, true);
  cradle.lineTo(-0.19, -drop + 0.26).quadraticCurveTo(-0.19, -drop + 0.1, -0.33, -drop + 0.05).closePath();
  for (const s of [-1, 1]) {
    const foot = shop.plate(cradle, 0.16, "paint", 0.012, 18);
    foot.rotation.y = Math.PI / 2;
    foot.position.set(middle + s * half * 0.62, axis, 0);
    object.add(foot, shop.rivets([V(middle + s * half * 0.62, 0.652, -0.28), V(middle + s * half * 0.62, 0.652, 0.28)], 0.026, "steel", V(0, 1)));
  }
  object.add(shop.box(half * 1.1, 0.16, 0.1, "paint", [middle, 0.72, 0]));
  // Steam chest on top, its valve rod, and the exhaust.
  const chestY = axis + bore * 0.72 + 0.13;
  object.add(shop.box(0.78, 0.26, 0.36, "paint", [middle, chestY, 0]), shop.box(0.84, 0.05, 0.42, "brass", [middle, chestY + 0.15, 0]));
  object.add(shop.rivets([-1, 1].flatMap((z) => [0, 1, 2, 3, 4].map((i) => V(middle - 0.36 + i * 0.18, chestY + 0.176, z * 0.175))), 0.017, "steel", V(0, 1)));
  const plate = shop.box(0.34, 0.11, 0.012, "brass", [middle + 0.12, chestY - 0.015, 0.186]);
  object.add(plate, shop.rivets([-1, 1].flatMap((x) => [-1, 1].map((y) => V(middle + 0.12 + x * 0.15, chestY - 0.015 + y * 0.038, 0.193))), 0.007, "steel"));
  // The gauge stands on the lid and shows the pressure that the engine runs on. Its red begins at the safety valve.
  const dial = gauge(shop, 0.105, pressure / (machine.limit / 0.8), "pressure-needle");
  dial.object.position.set(middle + 0.02, chestY + 0.42, 0.03);
  object.add(dial.object, shop.rod(V(middle + 0.02, chestY + 0.17, 0.03), V(middle + 0.02, chestY + 0.33, 0.03), 0.016, "copper", 10));
  const chimney = V(middle + 0.28, chestY + 1.25, -0.02);
  object.add(shop.rod(V(chimney.x, chestY + 0.1, chimney.z), chimney, 0.065, "copper", 16));
  const lip = shop.turned([[0.065, -0.1], [0.1, -0.06], [0.1, 0], [0.066, 0], [0.066, -0.05]], "brass", 16);
  lip.position.copy(chimney);
  object.add(lip);
  // Two slide bars keep the crosshead on the axis.
  const slideFrom = shaftX + rod - crank - 0.12, slideTo = middle - half - 0.1;
  for (const y of [-0.13, 0.13]) object.add(shop.box(slideTo - slideFrom, 0.035, 0.12, "steel", [(slideFrom + slideTo) / 2, axis + y, 0]));
  for (const x of [slideFrom, slideTo]) object.add(shop.box(0.06, axis - 0.5 + 0.17, 0.09, "iron", [x, 0.5 + (axis - 0.33) / 2, 0.1]), shop.box(0.06, axis - 0.33, 0.09, "iron", [x, 0.5 + (axis - 0.33) / 2, -0.1]));

  // Everything that moves hangs from a named node, so a clip can carry it into a game.
  const node = (name: string, ...children: THREE.Object3D[]) => {
    const g = new THREE.Group();
    g.name = name;
    if (children.length) g.add(...children);
    object.add(g);
    return g;
  };
  const webs = [-0.17, 0.17].map((z) => {
    const w = shop.box(crank + 0.24, 0.17, 0.09, "steel", [crank / 2, 0, z]);
    return w;
  });
  const flywheelZ = 0.95;
  const crankshaft = node("crankshaft", shop.rod(V(0, 0, -0.75), V(0, 0, -0.13), 0.07, "steel", 16), shop.rod(V(0, 0, 0.13), V(0, 0, flywheelZ + 0.18), 0.07, "steel", 16), shop.rod(V(crank, 0, -0.2), V(crank, 0, 0.2), 0.06, "steel", 16), ...webs);
  crankshaft.position.set(shaftX, axis, 0);
  const rim = shop.turned([[radius * 0.86, -0.09], [radius, -0.09], [radius, 0.09], [radius * 0.86, 0.09], [radius * 0.86, -0.09]], "iron", 56);
  rim.rotation.x = Math.PI / 2;
  rim.position.z = flywheelZ;
  crankshaft.add(rim);
  for (const z of [-0.092, 0.092]) {
    const edge = shop.turned([[radius * 0.93, 0], [radius * 0.985, 0], [radius * 0.985, 0.012], [radius * 0.93, 0.012]], "brass", 56);
    edge.rotation.x = z > 0 ? Math.PI / 2 : -Math.PI / 2;
    edge.position.z = flywheelZ + z;
    crankshaft.add(edge);
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    crankshaft.add(shop.rod(V(Math.cos(a) * 0.1, Math.sin(a) * 0.1, flywheelZ), V(Math.cos(a) * radius * 0.88, Math.sin(a) * radius * 0.88, flywheelZ), 0.05, "trim", 10, 0.036));
  }
  const boss = shop.turned([[0, -0.16], [0.13, -0.16], [0.17, -0.1], [0.17, 0.1], [0.13, 0.16], [0, 0.16]], "brass", 20);
  boss.rotation.x = Math.PI / 2;
  boss.position.z = flywheelZ;
  // The eccentric is a disc set off the shaft. Its strap drives the valve.
  const sheave = shop.turned([[0, -0.035], [0.17, -0.035], [0.17, 0.035], [0, 0.035]], "brass", 24);
  sheave.rotation.x = Math.PI / 2;
  sheave.position.set(Math.cos(machine.lap) * machine.eccentric, Math.sin(machine.lap) * machine.eccentric, -0.56);
  crankshaft.add(boss, sheave);

  const eye = (r: number) => {
    const m = shop.turned([[r * 0.55, -0.055], [r, -0.055], [r, 0.055], [r * 0.55, 0.055], [r * 0.55, -0.055]], "brass", 18);
    m.rotation.x = Math.PI / 2;
    return m;
  };
  const small = eye(0.075);
  small.position.x = rod;
  const connecting = node("connecting-rod", shop.rod(V(0.09, 0), V(rod - 0.06, 0), 0.05, "steel", 12, 0.036), eye(0.115), small);
  const piston = node("piston-rod", shop.box(0.2, 0.22, 0.14, "brass"), shop.rod(V(0.08, 0), V(middle - half - shaftX - rod + crank + 0.1, 0), 0.036, "steel", 14), shop.rod(V(0, 0, -0.09), V(0, 0, 0.09), 0.036, "steel", 12));
  const valveX = middle - 0.42, reach = valveX - shaftX;
  const eccentricRod = node("eccentric-rod", shop.rod(V(0.16, 0), V(reach, 0), 0.022, "steel", 10));
  const strap = eye(0.21);
  eccentricRod.add(strap);
  // The rocker turns the eccentric's low swing into the valve's high one.
  const valveRod = node("valve-rod", shop.rod(V(0, 0), V(0.55, 0), 0.02, "steel", 10), shop.box(0.07, 0.09, 0.09, "brass"));

  // Governor: spindle, two arms, two balls and a sleeve, driven from the crankshaft by a belt.
  const post = V(shaftX + 0.86, 0.6, -0.62), top = 1.95;
  object.add(shop.rod(post, V(post.x, top, post.z), 0.026, "steel", 12), shop.turnedAt([[0, 0], [0.13, 0], [0.13, 0.04], [0.05, 0.1], [0.045, 0.62], [0.07, 0.66], [0, 0.66]], "paint", post, 18));
  const governor = node("governor");
  governor.position.set(post.x, top, post.z);
  const crown = shop.turned([[0, -0.03], [0.055, -0.03], [0.055, 0.03], [0.02, 0.08], [0, 0.1]], "brass", 14);
  governor.add(crown);
  const beta = ballAngle(state.omega);
  const arms = [0, Math.PI].map((turn, i) => {
    const arm = new THREE.Group();
    arm.name = `governor-arm-${i}`;
    arm.add(shop.rod(V(0, 0), V(0, -machine.arm), 0.012, "steel", 8));
    const ball = shop.mesh(new THREE.SphereGeometry(0.066, 20, 14), "brass");
    ball.position.y = -machine.arm;
    arm.add(ball);
    arm.rotation.set(0, turn, 0);
    arm.rotateZ(beta);
    const knee = V(Math.sin(beta) * machine.arm * 0.6, -Math.cos(beta) * machine.arm * 0.6);
    const link = shop.rod(knee, V(0.03, -2 * Math.cos(beta) * machine.arm * 0.6), 0.009, "steel", 8);
    const holder = new THREE.Group().add(link);
    holder.rotation.y = turn;
    governor.add(arm, holder);
    return arm;
  });
  void arms;
  const sleeve = shop.turned([[0.027, -0.04], [0.055, -0.04], [0.055, 0.04], [0.027, 0.04]], "brass", 14);
  sleeve.position.y = -2 * Math.cos(beta) * machine.arm * 0.6;
  governor.add(sleeve);

  const jets: Jet[] = [];
  if (state.omega) for (const k of [0, 1]) jets.push({ at: chimney, velocity: { x: 0.12, y: 1.5 + 1.6 * state.admission + 0.12 * pressure, z: 0 }, period, offset: -period * 8 + (k * period) / 2, clouds: 7, life: 2.6, size: 0.05 + 0.025 * state.admission, strength: 0.55 + 0.45 * state.admission });
  if (state.venting) jets.push({ at: V(middle - 0.25, chestY + 0.3, 0), velocity: { x: -0.4, y: 5.2, z: 0.2 }, period: 0.05, offset: -4, clouds: 2, life: 1.8, size: 0.035, strength: 0.8 });
  const cloud = steam(jets, { color: shop.style.steam });
  object.add(cloud.object);
  // The safety valve sits on the chest whether it blows or not.
  object.add(shop.turnedAt([[0, 0], [0.05, 0], [0.05, 0.06], [0.03, 0.07], [0.03, 0.12], [0.055, 0.13], [0.055, 0.145], [0, 0.145]], "brass", V(middle - 0.25, chestY + 0.17, 0), 14));

  const moving = [crankshaft, connecting, piston, eccentricRod, valveRod, governor].map((n) => n.name);
  function pose(angle: number) {
    crankshaft.rotation.z = angle;
    const px = shaftX + Math.cos(angle) * crank, py = axis + Math.sin(angle) * crank, head = shaftX + crosshead(angle);
    connecting.position.set(px, py, 0);
    connecting.rotation.z = Math.atan2(axis - py, head - px);
    piston.position.set(head, axis, 0);
    const e = angle + machine.lap, ex = shaftX + Math.cos(e) * machine.eccentric, ey = axis + Math.sin(e) * machine.eccentric;
    const slide = valveShift(angle);
    eccentricRod.position.set(ex, ey, -0.56);
    eccentricRod.rotation.z = Math.atan2(chestY - ey, valveX + slide - ex);
    valveRod.position.set(valveX + slide - 0.2, chestY, -0.1);
    governor.rotation.y = angle * machine.governorGear;
  }
  // The rod must end at the valve gear. A link across takes the motion from the eccentric's plane to the chest's.
  const cross = shop.rod(V(0.2, 0, -0.5), V(0.2, 0, 0.06), 0.018, "steel", 8);
  valveRod.add(cross);
  pose(0.7);
  settle(object, moving);
  return {
    object, state, period, jets,
    sample(time) {
      pose(0.7 + (state.omega ? time * state.omega : 0));
      cloud.sample(time);
    },
    clips() {
      // One turn of the crank. The governor turns by a whole number only over five turns, so the clip holds five.
      const turns = 5, steps = turns * 24, times = Array.from({ length: steps + 1 }, (_, i) => (i / 24) * period);
      const names = [crankshaft, connecting, piston, eccentricRod, valveRod, governor];
      const positions = names.map(() => [] as number[]), rotations = names.map(() => [] as number[]);
      for (let i = 0; i <= steps; i++) {
        pose((i / 24) * Math.PI * 2);
        names.forEach((n, k) => { positions[k].push(...n.position.toArray()); rotations[k].push(...n.quaternion.toArray()); });
      }
      pose(0.7);
      return [new THREE.AnimationClip("run", turns * period, names.flatMap((n, k) => [
        ...([crankshaft, governor].includes(n) ? [] : [new THREE.VectorKeyframeTrack(`${n.name}.position`, times, positions[k])]),
        ...(n === piston || n === valveRod ? [] : [new THREE.QuaternionKeyframeTrack(`${n.name}.quaternion`, times, rotations[k])]),
      ]))];
    },
  };
}
export const engineData = (engine: Engine) => ({ secondsPerTurn: engine.period, jets: jetData(engine.jets), pressureLimitBar: machine.limit });
