import type { ShowScene } from "@moritzbrantner/asset-kit-core/stage";
import { random } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { buildClock, swing } from "../src/clock.ts";
import { buildEngine } from "../src/engine.ts";
import { pitchRadius } from "../src/gears.ts";
import { buildPipes, type Cell, plan, type Port, type Run, type Site } from "../src/pipes.ts";
import { buildPlanetary, type Held } from "../src/planetary.ts";
import { rollingRoad } from "../src/road.ts";
import type { Shop } from "../src/shop.ts";
import { steam } from "../src/steam.ts";
import { buildWalker } from "../src/walker.ts";
import { show, value } from "../src/train.ts";
import { buildWall, closeLoop, growWall } from "../src/wall.ts";
import { quayScene } from "./quay.ts";
import { shopOf, styleChoice } from "./shop.ts";

const wall: ShowScene = {
  id: "gears", title: "Gear wall", text: "Click a wheel to drive it. The kit works out every other speed as an exact fraction. Close the loop, and the train locks, as a real one would.",
  mood: "workshop", ground: "planks", duration: 60, start: 2, camera: { position: [0.9, 1.7, 5.5], target: [0.02, 1.12, 0], fov: 38 },
  controls: [
    styleChoice,
    { key: "seed", label: "Seed", type: "seed", value: 7 },
    { key: "wheels", label: "Wheels", type: "range", min: 4, max: 40, value: 22 },
    { key: "layers", label: "Layers", type: "range", min: 1, max: 3, value: 2 },
    { key: "speed", label: "Driver speed", type: "range", min: 1, max: 60, value: 10, unit: "rpm", live: true },
    { key: "loop", label: "Close the loop", type: "toggle", value: false },
  ],
  async build(stage, v) {
    const shop = await shopOf(stage, String(v.style));
    let spec = growWall({ seed: Number(v.seed), width: 4.2, height: 2.4, wheels: Number(v.wheels), layers: Number(v.layers) });
    if (v.loop) spec = closeLoop(spec);
    const running = buildWall(shop, spec);
    let speed = Number(v.speed), chosen = spec.wheels[0], now = 0;
    return {
      object: running.object,
      sample(t) { now = t; running.turn((t * speed * Math.PI) / 30); },
      set(next) { speed = Number(next.speed); running.turn((now * speed * Math.PI) / 30); },
      pick(hit) {
        const found = running.wheelOf(hit.object);
        if (!found) return;
        chosen = found;
        running.drive(found.shaft);
        return true;
      },
      facts() {
        const rates = [...running.motion.rates.values()].map((r) => Math.abs(value(r)));
        return { Driver: `${chosen.id}, ${chosen.teeth} teeth`, Wheels: spec.wheels.length, Shafts: running.motion.rates.size, ...(running.motion.jams.length ? { State: "Jammed" } : { "Fastest shaft": `${Math.max(...rates).toFixed(2)} × driver`, "Slowest shaft": `${Math.min(...rates).toFixed(3)} × driver`, "Last ratio": show([...running.motion.rates.values()].at(-1)!) }) };
      },
    };
  },
};
const engine: ShowScene = {
  id: "engine", title: "Mill engine", text: "Set the boiler pressure and the load. The governor's balls rise with the speed and close the valve, and each dead centre lets out one puff.",
  mood: "workshop", ground: "concrete", duration: 60, start: 1.3, camera: { position: [-2.4, 2.4, 5.2], target: [0.25, 1.35, 0], fov: 38 },
  controls: [
    styleChoice,
    { key: "pressure", label: "Pressure", type: "range", min: 0, max: 11, step: 0.1, value: 6, unit: "bar" },
    { key: "load", label: "Load", type: "range", min: 0, max: 1, step: 0.05, value: 0.5 },
    { key: "speed", label: "Governor set to", type: "range", min: 30, max: 160, value: 60, unit: "rpm" },
  ],
  async build(stage, v) {
    const made = buildEngine(await shopOf(stage, String(v.style)), { pressure: Number(v.pressure), load: Number(v.load), setSpeed: Number(v.speed) });
    return { object: made.object, sample: made.sample, clips: made.clips(), facts: () => ({ Speed: `${made.state.rpm.toFixed(0)} rpm`, Power: `${made.state.kilowatts.toFixed(1)} kW`, "Valve open": `${Math.round(made.state.admission * 100)} %`, ...(made.state.venting ? { "Safety valve": "Blowing" } : {}) }) };
  },
};

const planetary: ShowScene = {
  id: "planetary", title: "Planetary gear", text: "Hold one member and drive another. The same wheels give a low gear, a reverse, or a gentle step up.",
  mood: "workshop", ground: "planks", duration: 60, start: 1, camera: { position: [0.9, 1.75, 3.4], target: [0, 1.05, 0], fov: 38 },
  controls: [
    styleChoice,
    { key: "held", label: "Hold", type: "choice", options: [{ value: "ring", label: "Ring" }, { value: "carrier", label: "Carrier" }, { value: "sun", label: "Sun" }], value: "ring" },
    { key: "sun", label: "Sun teeth", type: "range", min: 12, max: 36, value: 24 },
    { key: "planet", label: "Planet teeth", type: "range", min: 12, max: 30, value: 18 },
    { key: "planets", label: "Planets", type: "range", min: 2, max: 5, value: 3 },
  ],
  async build(stage, v) {
    const made = buildPlanetary(await shopOf(stage, String(v.style)), { sun: Number(v.sun), planet: Number(v.planet), planets: Number(v.planets), held: v.held as Held });
    made.object.position.y = 1.32 * (pitchRadius(Number(v.sun) + 2 * Number(v.planet), 0.026) + 0.104) + 0.03;
    return { object: made.object, sample: (t) => made.turn(t * 1.2), clips: made.clips(Math.PI / 0.6), facts: () => made.facts };
  },
};

/** A boiler-house wall: a boiler and tank that can be moved, and gauges and outlets that must all be reached. */
function boilerHouse(shop: Shop, seed: number, count: number, tank: number) {
  const next = random(`pipes/${seed}`), site: Site = { size: [40, 22, 5], cell: 0.12, solid: [] };
  const t = Math.round(4 + tank * 24), boxes: { min: Cell; max: Cell }[] = [{ min: [t, 6, 0], max: [t + 7, 14, 4] }, { min: [t < 18 ? 29 : 4, 0, 0], max: [t < 18 ? 35 : 10, 8, 4] }];
  site.solid = boxes;
  const free = (c: Cell) => c.every((n, i) => n >= 0 && n < site.size[i]) && !boxes.some((b) => c.every((n, i) => n >= b.min[i] - 1 && n <= b.max[i] + 1));
  const ends: Port[] = [];
  // Outlets on the two vessels, on the floor and through the wall.
  for (const b of boxes) for (let i = 0; i < 3; i++) {
    const x = b.min[0] + 1 + i * Math.floor((b.max[0] - b.min[0]) / 2.5);
    if (b.max[1] + 1 < site.size[1]) ends.push({ cell: [x, b.max[1] + 1, 1 + (i % 3)], way: 2 });
    if (b.min[1] > 2) ends.push({ cell: [x, b.min[1] - 1, 1 + ((i + 1) % 3)], way: 3 });
  }
  const others: Port[] = [];
  for (let i = 0; i < 400 && others.length < count; i++) {
    const wall = next() < 0.5, cell: Cell = wall ? [next.int(1, 38), next.int(2, 20), 0] : [next.int(1, 38), 0, next.int(0, 3)];
    if (free(cell) && !others.some((o) => Math.abs(o.cell[0] - cell[0]) + Math.abs(o.cell[1] - cell[1]) < 4)) others.push({ cell, way: wall ? 4 : 2 });
  }
  const runs: Run[] = others.slice(0, count).map((to, i) => ({ id: `run-${i}`, from: i < ends.length ? ends[(i * 5) % ends.length] : { cell: [0, 2 + i, 1], way: 0 }, to, radius: [0.045, 0.032, 0.024, 0.036][i % 4] }));
  const laid = plan(site, runs), work = buildPipes(shop, laid, { leaks: 2 }), object = new THREE.Group();
  work.object.position.x = -(site.size[0] * site.cell) / 2;
  object.add(work.object);
  const wide = site.size[0] * site.cell, high = site.size[1] * site.cell;
  object.add(shop.box(wide + 0.5, high + 0.3, 0.3, "brick", [0, high / 2 + 0.05, -0.15]), shop.box(wide + 0.7, 0.16, 0.42, "stone", [0, high + 0.26, -0.13]), shop.box(wide + 0.7, 0.14, 0.9, "stone", [0, -0.07, 0.2]));
  boxes.forEach((b, i) => {
    const w = (b.max[0] - b.min[0] + 1) * site.cell, h = (b.max[1] - b.min[1] + 1) * site.cell, x = (b.min[0] + b.max[0] + 1) / 2 * site.cell - wide / 2, y = b.min[1] * site.cell, d = 5 * site.cell;
    if (i === 0) {
      // A lying receiver on two iron brackets.
      const r = Math.min(h, d * 1.6) / 2, shell = shop.turned([[0, -w / 2], [r * 0.5, -w / 2 + 0.02], [r * 0.86, -w / 2 + 0.07], [r, -w / 2 + 0.17], [r, w / 2 - 0.17], [r * 0.86, w / 2 - 0.07], [r * 0.5, w / 2 - 0.02], [0, w / 2]], "copper", 40);
      shell.rotation.z = -Math.PI / 2;
      shell.position.set(x, y + h / 2, d / 2 + 0.02);
      object.add(shell);
      for (const s of [-0.62, 0, 0.62]) {
        const band = shop.turned([[r, -0.03], [r * 1.03, -0.026], [r * 1.03, 0.026], [r, 0.03]], "brass", 40);
        band.rotation.z = Math.PI / 2;
        band.position.set(x + (s * w) / 2, y + h / 2, d / 2 + 0.02);
        object.add(band);
      }
      for (const [px, py] of [[1, 1], [4, 1], [7, 1], [1, -1], [4, -1], [7, -1]]) object.add(shop.rod({ x: x - w / 2 + (px - 0.5) * site.cell, y: y + h / 2, z: d / 2 }, { x: x - w / 2 + (px - 0.5) * site.cell, y: y + h / 2 + (py * h) / 2, z: d / 2 }, 0.05, "brass", 16));
    } else {
      object.add(shop.turnedAt([[0, 0], [w / 2, 0], [w / 2, 0.08], [w * 0.47, 0.09], [w * 0.47, h - 0.16], [w / 2, h - 0.15], [w / 2, h - 0.09], [w * 0.4, h - 0.03], [w * 0.16, h], [0, h]], "paint", { x, y, z: d / 2 }, 40));
      for (const s of [0.3, 0.6]) object.add(shop.turnedAt([[w * 0.47, -0.02], [w * 0.488, -0.018], [w * 0.488, 0.018], [w * 0.47, 0.02]], "brass", { x, y: y + h * s, z: d / 2 }, 40));
    }
  });
  return { object, laid, work };
}
const pipes: ShowScene = {
  id: "pipes", title: "Pipe router", text: "Slide the receiver along the wall. Every pipe finds a new way to its outlet, with few bends, clear of the vessels and of each other.",
  mood: "workshop", ground: "concrete", duration: 30, start: 2, camera: { position: [1.5, 1.7, 5.6], target: [0, 1.25, 0], fov: 34 },
  controls: [
    styleChoice,
    { key: "tank", label: "Receiver position", type: "range", min: 0, max: 1, step: 0.02, value: 0.42 },
    { key: "count", label: "Pipes", type: "range", min: 1, max: 14, value: 9 },
    { key: "seed", label: "Seed", type: "seed", value: 3 },
  ],
  async build(stage, v) {
    const shop = await shopOf(stage, String(v.style)), { object, laid, work } = boilerHouse(shop, Number(v.seed), Number(v.count), Number(v.tank));
    const cloud = steam(work.jets, { color: shop.style.steam, wind: { x: 0.1, y: 0.1, z: 0.1 } });
    work.object.add(cloud.object);
    return { object, sample: (t) => cloud.sample(t), facts: () => ({ Laid: `${laid.routed.length} of ${laid.routed.length + laid.failed.length}`, Bends: laid.routed.reduce((n, r) => n + r.bends, 0), Pipe: `${work.metres.toFixed(1)} m` }) };
  },
};

const walker: ShowScene = {
  id: "walker", title: "Walking engine", text: "Twelve linkage legs on one crankshaft. The standing feet set the speed, so nothing slides, and the rolling road turns only because the machine walks on it.",
  mood: "day", ground: "cobbles", duration: 60, start: 1.1, camera: { position: [5.2, 3.0, 8.4], target: [0, 2.35, 0], fov: 38 },
  controls: [styleChoice, { key: "rpm", label: "Crank speed", type: "range", min: 2, max: 30, value: 12, unit: "rpm" }],
  async build(stage, v) {
    const shop = await shopOf(stage, String(v.style)), made = buildWalker(shop, { turnsPerMinute: Number(v.rpm), inPlace: true }), road = rollingRoad(shop), object = new THREE.Group();
    const carried = new THREE.Group().add(made.object);
    carried.position.y = road.top;
    object.add(road.object, carried);
    return { object, clips: made.clips(), sample(t) { road.roll(made.sample(t)); }, facts: () => ({ "Step per turn": `${made.stride.toFixed(2)} m`, Speed: `${((made.stride * Number(v.rpm) * 60) / 1000).toFixed(2)} km/h`, "Engine gear": `${made.ratio} : 1` }) };
  },
};

const clock: ShowScene = {
  id: "clock", title: "Tower clock", text: "Change the pendulum and the clock gains or loses, because the hands are geared to it: 60 : 1 to the minute hand and 12 : 1 to the hour.",
  mood: "workshop", ground: "planks", duration: 60, start: 0.4, camera: { position: [1.35, 1.5, 3.6], target: [0, 0.98, 0], fov: 36 },
  controls: [
    styleChoice,
    { key: "hour", label: "Time", type: "range", min: 0, max: 12, step: 0.05, value: 10.15, unit: "h", live: true },
    { key: "length", label: "Pendulum", type: "range", min: 0.7, max: 1.2, step: 0.002, value: 0.994, unit: "m" },
    { key: "fast", label: "Run fast", type: "toggle", value: false, live: true },
  ],
  async build(stage, v) {
    const length = Number(v.length), made = buildClock(await shopOf(stage, String(v.style)), { length });
    let hour = Number(v.hour), fast = v.fast === true, now = 0;
    const pose = () => made.show(hour * 3600 + (fast ? now * 240 : 0), now);
    const drift = (2 / swing(length) - 1) * 86400;
    return { object: made.object, clips: made.clips(), sample(t) { now = t; pose(); }, set(next) { hour = Number(next.hour); fast = next.fast === true; pose(); }, facts: () => ({ "One swing": `${(swing(length) / 2).toFixed(3)} s`, "In a day": Math.abs(drift) < 20 ? "Right to the second" : `${drift > 0 ? "Gains" : "Loses"} ${Math.abs(drift / 60).toFixed(0)} min` }) };
  },
};
export const scenes = [quayScene, wall, engine, pipes, walker, clock, planetary];
