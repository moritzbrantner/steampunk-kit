import { expect, test } from "bun:test";
import { measure } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { buildClock, clockRates, movement, secondsPendulum, swing, tick } from "../src/clock.ts";
import { ballAngle, buildEngine, crosshead, machine, running } from "../src/engine.ts";
import { gearOutline, meshAngle, outerRadius, pitchRadius, ringAngle, ringOutline } from "../src/gears.ts";
import { type Cell, corners, plan, type Run, type Site, ways } from "../src/pipes.ts";
import { buildPlanetary } from "../src/planetary.ts";
import { plainShop } from "../src/shop.ts";
import { alive, drift } from "../src/steam.ts";
import { styles } from "../src/styles.ts";
import { epicyclic, planetsFit, ratio, show, solve, value } from "../src/train.ts";
import { buildWalker, feet, gait, holy, leg } from "../src/walker.ts";
import { buildWall, clash, closeLoop, growWall } from "../src/wall.ts";

const shop = plainShop(styles[0]);
const turned = (points: THREE.Vector2[], angle: number, x = 0, y = 0) => points.map((p) => p.clone().rotateAround(new THREE.Vector2(), angle).add(new THREE.Vector2(x, y)));
function inside(p: THREE.Vector2, shape: THREE.Vector2[]) {
  let hit = false;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) if (shape[i].y > p.y !== shape[j].y > p.y && p.x < ((shape[j].x - shape[i].x) * (p.y - shape[i].y)) / (shape[j].y - shape[i].y) + shape[i].x) hit = !hit;
  return hit;
}
const distance = (p: THREE.Vector2, shape: THREE.Vector2[]) => {
  let least = Infinity;
  for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
    const a = shape[j], ab = shape[i].clone().sub(a), t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
    least = Math.min(least, p.distanceTo(a.clone().addScaledVector(ab, t)));
  }
  return least;
};
/** How deep a point of one outline goes into the other, and how close they come. */
function touch(a: THREE.Vector2[], b: THREE.Vector2[]) {
  let depth = 0, gap = Infinity;
  for (const [points, shape] of [[a, b], [b, a]]) {
    const box = new THREE.Box2().setFromPoints(shape).expandByScalar(0.1);
    for (const p of points) if (box.containsPoint(p)) {
      const d = distance(p, shape);
      if (inside(p, shape)) depth = Math.max(depth, d);
      else gap = Math.min(gap, d);
    }
  }
  return { depth, gap };
}

test("teeth touch and never cut into each other, through a whole tooth and for unequal wheels", () => {
  const module = 1;
  for (const [ta, tb] of [[24, 24], [17, 40], [12, 56], [30, 13]]) {
    const a = gearOutline(ta, module, 12), b = gearOutline(tb, module, 12), towards = 0.7, reach = pitchRadius(ta + tb, module);
    for (let k = 0; k < 8; k++) {
      const angle = (k / 8) * ((Math.PI * 2) / ta) + 0.3;
      const { depth, gap } = touch(turned(a, angle), turned(b, meshAngle(angle, ta, tb, towards), Math.cos(towards) * reach, Math.sin(towards) * reach));
      expect(depth).toBeLessThan(0.035);
      expect(gap).toBeLessThan(0.12);
    }
  }
});

test("a planet runs in its ring without cutting into it", () => {
  const planet = 18, ring = 60, module = 1, reach = pitchRadius(ring - planet, module), hole = ringOutline(ring, module, 12);
  for (let k = 0; k < 8; k++) {
    const angle = k * 0.05, at = 0.9, p = turned(gearOutline(planet, module, 12), angle, Math.cos(at) * reach, Math.sin(at) * reach), h = turned(hole, ringAngle(angle, planet, ring, at));
    // Every point of the planet has to lie in the opening.
    for (const point of p) if (!inside(point, h)) expect(distance(point, h)).toBeLessThan(0.05);
  }
});

test("speeds are exact, and a loop that asks one shaft for two speeds stops", () => {
  const wall = growWall({ seed: 7, width: 4.2, height: 2.4, wheels: 22 });
  const { rates, jams } = solve(wall, "s0");
  expect(jams).toEqual([]);
  expect(rates.size).toBe(new Set(wall.wheels.map((w) => w.shaft)).size);
  for (const { a, b } of wall.links) {
    const [p, q] = [a, b].map((id) => wall.wheels.find((w) => w.id === id)!), [r, s] = [rates.get(p.shaft)!, rates.get(q.shaft)!];
    expect(r.over * BigInt(p.teeth) * s.under).toBe(-s.over * BigInt(q.teeth) * r.under);
  }
  const closed = closeLoop(wall);
  expect(closed.wheels).toHaveLength(wall.wheels.length + 1);
  const stuck = solve(closed, "s0");
  expect(stuck.jams.length).toBeGreaterThan(0);
  expect([...stuck.rates.values()].every((r) => r.over === 0n)).toBe(true);
  expect(show(ratio(-36, 10))).toBe("-18/5");
});

test("no wheel of a grown wall runs into another, and no axle goes through a wheel", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const wall = growWall({ seed, width: 4.2, height: 2.4, wheels: 24, layers: 1 + (seed % 3) });
    expect(wall.wheels.length).toBeGreaterThan(8);
    for (const w of wall.wheels) {
      const partners = wall.links.flatMap((l) => (l.a === w.id ? [l.b] : l.b === w.id ? [l.a] : []));
      const others = wall.wheels.filter((o) => !partners.includes(o.id));
      expect(clash({ ...wall, wheels: others }, w)).toBeNull();
      expect(Math.abs(w.x) + outerRadius(w.teeth, wall.module)).toBeLessThan(wall.width / 2);
    }
    for (const { a, b } of wall.links) {
      const [p, q] = [a, b].map((id) => wall.wheels.find((w) => w.id === id)!);
      expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeCloseTo(pitchRadius(p.teeth + q.teeth, wall.module), 9);
    }
  }
});

test("wheels in the model keep their teeth in each other's gaps whichever wheel drives", () => {
  const wall = growWall({ seed: 3, width: 3, height: 2, wheels: 8 }), model = buildWall(shop, wall);
  for (const driver of ["s0", wall.wheels.at(-1)!.shaft]) {
    model.drive(driver);
    model.turn(1.234);
    for (const { a, b } of wall.links) {
      const [p, q] = [a, b].map((id) => wall.wheels.find((w) => w.id === id)!), [ra, rb] = [p, q].map((w) => model.object.getObjectByName(w.id)!.rotation.z);
      const { depth } = touch(turned(gearOutline(p.teeth, 1), ra, p.x / wall.module, p.y / wall.module), turned(gearOutline(q.teeth, 1), rb, q.x / wall.module, q.y / wall.module));
      expect(depth).toBeLessThan(0.05);
    }
  }
});

test("a planetary gear follows Willis's equation for every held member", () => {
  expect(show(epicyclic(24, 18, "ring").rate)).toBe("2/7");
  expect(show(epicyclic(24, 18, "carrier").rate)).toBe("-2/5");
  expect(show(epicyclic(24, 18, "sun").rate)).toBe("5/7");
  expect([3, 4, 5].map((n) => planetsFit(24, 18, n))).toEqual([true, true, false]);
  const gear = buildPlanetary(shop, { held: "ring" });
  gear.turn(7);
  expect(gear.object.getObjectByName("carrier")!.rotation.z).toBeCloseTo(2);
});

test("the engine's rod keeps its length and each dead centre lets out one puff", () => {
  const engine = buildEngine(shop, { pressure: 6, load: 0.5, setSpeed: 60 });
  const crankshaft = engine.object.getObjectByName("crankshaft")!, rod = engine.object.getObjectByName("connecting-rod")!, piston = engine.object.getObjectByName("piston-rod")!;
  for (let i = 0; i < 50; i++) {
    engine.sample(i * 0.037);
    expect(rod.position.distanceTo(new THREE.Vector3(piston.position.x, piston.position.y, 0))).toBeCloseTo(machine.rod, 6);
    expect(piston.position.x - crankshaft.position.x).toBeCloseTo(crosshead(crankshaft.rotation.z), 6);
  }
  expect(engine.jets).toHaveLength(2);
  expect(engine.jets[0].period).toBeCloseTo(1);
  expect(engine.jets[1].offset! - engine.jets[0].offset!).toBeCloseTo(engine.period / 2);
});

test("the governor holds its speed, opens for load, and the balls rise with speed", () => {
  const idle = running(6, 0.1, 60), loaded = running(6, 0.7, 60);
  expect(idle.rpm).toBeCloseTo(60, 3);
  expect(loaded.rpm).toBeCloseTo(60, 3);
  expect(loaded.admission).toBeGreaterThan(idle.admission);
  expect(running(0.4, 0.5).rpm).toBe(0);
  expect(running(10, 0.5).venting).toBe(true);
  expect(ballAngle(9)).toBeGreaterThan(ballAngle(5));
});

test("steam depends on the moment alone", () => {
  const jet = { at: { x: 0, y: 1, z: 0 }, velocity: { x: 0, y: 2, z: 0 }, period: 0.5, life: 2 };
  expect(alive(jet, 1.2).map((n) => Number(n.toFixed(3)))).toEqual([0.2, 0.7, 1.2]);
  expect(alive(jet, -0.1)).toEqual([]);
  expect(drift(jet, 0).toArray()).toEqual([0, 1, 0]);
  expect(drift(jet, 1).y).toBeGreaterThan(drift(jet, 0.5).y);
});

test("no link of a leg changes its length, and only the standing foot decides the travel", () => {
  const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (let i = 0; i < 90; i++) {
    const p = leg((i / 90) * Math.PI * 2);
    for (const [a, b, long] of [[p.pivot, p.top, holy.b], [p.crank, p.top, holy.j], [p.pivot, p.back, holy.d], [p.top, p.back, holy.e], [p.pivot, p.under, holy.c], [p.crank, p.under, holy.k], [p.back, p.knee, holy.f], [p.under, p.knee, holy.g], [p.under, p.foot, holy.i], [p.knee, p.foot, holy.h]] as const) expect(far([...a], [...b])).toBeCloseTo(long, 9);
  }
  const walk = gait();
  // The body rises and falls by less than a thousandth of its height.
  expect(Math.max(...walk.height) - Math.min(...walk.height)).toBeLessThan(0.1);
  const machine = buildWalker(shop, { scale: 0.0245 }), before = machine.pose(-0.5), low = feet(-0.5).reduce((l, f) => (f[1] < l[1] ? f : l));
  const index = feet(-0.5).findIndex((f) => f === low || (f[0] === low[0] && f[1] === low[1])), after = machine.pose(-0.51), now = feet(-0.51)[index];
  expect(after).toBeGreaterThan(before);
  expect(after - before).toBeCloseTo((low[0] - now[0]) * 0.0245, 4);
});

test("pipes leave and arrive as their ports ask, never share a cell and never enter a machine", () => {
  const site: Site = { size: [24, 16, 5], cell: 0.12, solid: [{ min: [8, 4, 0], max: [14, 10, 4] }] };
  const runs: Run[] = [
    { id: "a", from: { cell: [0, 7, 1], way: 0 }, to: { cell: [23, 7, 1], way: 1 }, radius: 0.04 },
    { id: "b", from: { cell: [11, 11, 1], way: 2 }, to: { cell: [11, 3, 1], way: 3 }, radius: 0.03 },
    { id: "c", from: { cell: [2, 0, 0], way: 2 }, to: { cell: [20, 0, 0], way: 2 }, radius: 0.03 },
    { id: "d", from: { cell: [0, 12, 0], way: 0 }, to: { cell: [23, 2, 0], way: 1 }, radius: 0.03 },
  ];
  const { routed, failed } = plan(site, runs), used = new Set<string>();
  expect(failed).toEqual([]);
  for (const { run, cells } of routed) {
    expect(cells[0]).toEqual(run.from.cell);
    expect(cells.at(-1)!).toEqual(run.to.cell);
    cells.forEach((c, i) => {
      expect(used.has(c.join())).toBe(false);
      used.add(c.join());
      expect(site.solid.some((b) => c.every((n, k) => n >= b.min[k] && n <= b.max[k]))).toBe(false);
      if (i) expect(ways.some((w) => w.every((n, k) => n === c[k] - cells[i - 1][k]))).toBe(true);
    });
  }
  const straight: Cell[] = [[0, 0, 0], [1, 0, 0], [2, 0, 0]];
  expect(corners(straight, { id: "s", from: { cell: straight[0], way: 0 }, to: { cell: straight[2], way: 1 }, radius: 1 })).toEqual([]);
  const walled = plan({ size: [5, 3, 1], cell: 1, solid: [{ min: [2, 0, 0], max: [2, 2, 0] }] }, [{ id: "x", from: { cell: [0, 1, 0], way: 0 }, to: { cell: [4, 1, 0], way: 1 }, radius: 0.1 }]);
  expect(walled.failed).toHaveLength(1);
});

test("the clock keeps time by its own gears", () => {
  const rates = clockRates();
  expect(show(rates.get("minute")!)).toBe("1/60");
  expect(value(rates.get("hour")!) * 12).toBe(value(rates.get("minute")!));
  expect(swing(secondsPendulum)).toBeCloseTo(2, 9);
  // Thirty teeth pass in sixty beats.
  expect(tick(60.5).escape - tick(0.5).escape).toBeCloseTo(Math.PI * 2, 9);
  for (const [a, b] of movement.links.map((l) => [l.a, l.b])) {
    const [p, q] = [a, b].map((id) => movement.wheels.find((w) => w.id === id)!);
    expect(p.layer).toBe(q.layer);
    expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeCloseTo(pitchRadius(p.teeth + q.teeth, movement.module), 9);
  }
  const clock = buildClock(shop);
  clock.show(3 * 3600, 0.5);
  expect(clock.object.getObjectByName("hour-hand")!.rotation.z).toBeCloseTo(-Math.PI / 2, 2);
  expect(clock.object.getObjectByName("arbor-hour")!.rotation.z % (Math.PI * 2)).toBeCloseTo(-Math.PI / 2, 2);
});

test("a machine costs a game few draw calls", () => {
  expect(measure(buildEngine(shop).object).draws).toBeLessThan(30);
  expect(measure(buildClock(shop).object).draws).toBeLessThan(35);
});
