// Pipes that find their own way. A run takes the route a fitter would: short, few bends, along the wall,
// never through a machine or another pipe. Move an obstacle and the run goes round it.
import { settle } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import type { Shop } from "./shop.ts";
import type { Jet } from "./steam.ts";
import type { Role } from "./styles.ts";

export type Cell = [number, number, number];
/** The six directions: +X -X +Y -Y +Z -Z. */
export const ways: Cell[] = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
/** An open end: the first free cell, and the direction in which the pipe leaves the machine. */
export type Port = { cell: Cell; way: number };
export type Run = { id: string; from: Port; to: Port; radius: number; role?: Role };
export type Site = {
  /** Cells along X, Y and Z. The wall stands behind Z = 0. */
  size: Cell;
  /** Metres per cell. */
  cell: number;
  /** Boxes in cells that no pipe may enter, from the first to the last cell. */
  solid: { min: Cell; max: Cell }[];
};
export type Routed = { run: Run; cells: Cell[]; bends: number };
export type Plan = { site: Site; routed: Routed[]; failed: Run[] };

const BEND = 4, OFF_WALL = 0.35, HIGH = 0.02;
const add = (a: Cell, b: Cell): Cell => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const back = (way: number) => way ^ 1;

/** The best route by A*. The state is a cell and the direction of arrival, so a bend can cost something. */
function find(site: Site, taken: Uint8Array, run: Run): Cell[] | undefined {
  const [w, h, d] = site.size, at = (c: Cell) => c[0] + w * (c[1] + h * c[2]);
  const inside = (c: Cell) => c.every((v, i) => v >= 0 && v < site.size[i]);
  const start = run.from.cell, goal = run.to.cell, arrive = back(run.to.way);
  if (!inside(start) || !inside(goal) || taken[at(start)] || taken[at(goal)]) return;
  const states = w * h * d * 6, cost = new Float64Array(states).fill(Infinity), came = new Int32Array(states).fill(-1);
  // A binary heap of [estimate, state].
  const heap: [number, number][] = [];
  const push = (item: [number, number]) => {
    let i = heap.push(item) - 1;
    while (i) {
      const up = (i - 1) >> 1;
      if (heap[up][0] <= heap[i][0]) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        let least = i;
        for (const child of [i * 2 + 1, i * 2 + 2]) if (child < heap.length && heap[child][0] < heap[least][0]) least = child;
        if (least === i) break;
        [heap[least], heap[i]] = [heap[i], heap[least]];
        i = least;
      }
    }
    return top;
  };
  const cellOf = (state: number): Cell => { const i = Math.floor(state / 6); return [i % w, Math.floor(i / w) % h, Math.floor(i / (w * h))]; };
  const guess = (c: Cell) => Math.abs(c[0] - goal[0]) + Math.abs(c[1] - goal[1]) + Math.abs(c[2] - goal[2]);
  const first = at(start) * 6 + run.from.way;
  cost[first] = 0;
  push([guess(start), first]);
  while (heap.length) {
    const [estimate, state] = pop(), here = cellOf(state), way = state % 6;
    if (estimate > cost[state] + guess(here) + 1e-9) continue;
    if (here[0] === goal[0] && here[1] === goal[1] && here[2] === goal[2] && way === arrive) {
      const cells: Cell[] = [];
      for (let s = state; s >= 0; s = came[s]) cells.push(cellOf(s));
      return cells.reverse().filter((c, i, all) => !i || c.some((v, k) => v !== all[i - 1][k]));
    }
    // Turn on the spot, or go one cell ahead.
    const options: [number, number][] = [];
    for (let next = 0; next < 6; next++) if (next >> 1 !== way >> 1) options.push([at(here) * 6 + next, BEND]);
    const ahead = add(here, ways[way]);
    if (inside(ahead) && !taken[at(ahead)]) options.push([at(ahead) * 6 + way, 1 + ahead[2] * OFF_WALL + (h - ahead[1]) * HIGH]);
    for (const [next, price] of options) {
      const total = cost[state] + price;
      if (total >= cost[next] - 1e-12) continue;
      cost[next] = total;
      came[next] = state;
      push([total + guess(cellOf(next)), next]);
    }
  }
}

/** Lay every run, thick pipes first. A run that finds no way tries again before the ones that blocked it. */
export function plan(site: Site, runs: Run[]): Plan {
  const [w, h, d] = site.size;
  const blank = new Uint8Array(w * h * d);
  for (const { min, max } of site.solid)
    for (let z = Math.max(0, min[2]); z <= Math.min(d - 1, max[2]); z++) for (let y = Math.max(0, min[1]); y <= Math.min(h - 1, max[1]); y++) for (let x = Math.max(0, min[0]); x <= Math.min(w - 1, max[0]); x++) blank[x + w * (y + h * z)] = 1;
  let order = [...runs].sort((a, b) => b.radius - a.radius), best: Plan | undefined;
  for (let attempt = 0; attempt <= runs.length; attempt++) {
    const taken = blank.slice(), routed: Routed[] = [], failed: Run[] = [];
    // Another run's open end is not a place to pass through.
    const ends = new Map(order.flatMap((r) => [r.from.cell, r.to.cell].map((c) => [c[0] + w * (c[1] + h * c[2]), r.id] as const)));
    for (const run of order) {
      const guarded = taken.slice();
      for (const [cell, id] of ends) if (id !== run.id) guarded[cell] = 1;
      const cells = find(site, guarded, run);
      if (!cells) {
        failed.push(run);
        continue;
      }
      for (const c of cells) taken[c[0] + w * (c[1] + h * c[2])] = 1;
      routed.push({ run, cells, bends: corners(cells, run).length });
    }
    if (!best || failed.length < best.failed.length) best = { site, routed, failed };
    if (!failed.length) break;
    order = [...failed, ...order.filter((r) => !failed.includes(r))];
  }
  return best!;
}

/** Where a run changes direction, its ends included: a port may ask for a bend in its first cell. */
export function corners(cells: Cell[], run: Run): number[] {
  const found: number[] = [];
  let way = run.from.way;
  const wayTo = (a: Cell, b: Cell) => ways.findIndex((v) => v[0] === b[0] - a[0] && v[1] === b[1] - a[1] && v[2] === b[2] - a[2]);
  for (let i = 0; i < cells.length; i++) {
    const next = i + 1 < cells.length ? wayTo(cells[i], cells[i + 1]) : back(run.to.way);
    if (next !== way) found.push(i);
    way = next;
  }
  return found;
}

/** Metres from the site's lower left corner at the wall. */
export const place = (site: Site, c: Cell) => new THREE.Vector3((c[0] + 0.5) * site.cell, (c[1] + 0.5) * site.cell, (c[2] + 0.5) * site.cell);

export type Pipework = { object: THREE.Group; jets: Jet[]; metres: number; wheels: THREE.Object3D[] };

/** Model a plan: pipes, swept elbows with collars, flanges with bolts, brackets, valves and the odd leak. */
export function buildPipes(shop: Shop, { site, routed }: Plan, { leaks = 1, flangeEvery = 7 } = {}): Pipework {
  const object = new THREE.Group(), jets: Jet[] = [], wheels: THREE.Object3D[] = [];
  object.name = "pipework";
  let metres = 0;
  const flat: Role[] = ["copper", "brass", "iron", "copper", "paint"];
  const up = new THREE.Vector3(0, 1, 0);
  const lay = (mesh: THREE.Object3D, at: THREE.Vector3, way: THREE.Vector3) => {
    mesh.position.copy(at);
    mesh.quaternion.setFromUnitVectors(up, way);
    object.add(mesh);
    return mesh;
  };
  routed.forEach(({ run, cells }, index) => {
    const role = run.role ?? flat[index % flat.length], r = run.radius, sweep = Math.min(site.cell * 0.5, r * 2.4);
    const accent: Role = role === "brass" ? "copper" : "brass";
    const points = cells.map((c) => place(site, c)), turns = new Set(corners(cells, run));
    const v = (way: number) => new THREE.Vector3(...ways[way]);
    const first = points[0].clone().addScaledVector(v(run.from.way), -site.cell / 2), last = points.at(-1)!.clone().addScaledVector(v(run.to.way), -site.cell / 2);
    const path = [first, ...points.filter((_, i) => turns.has(i)), last];
    const flange = (at: THREE.Vector3, way: THREE.Vector3) => {
      lay(shop.turned([[r * 0.9, -r * 0.34], [r * 1.62, -r * 0.34], [r * 1.7, -r * 0.24], [r * 1.7, -r * 0.05], [r * 1.5, -r * 0.03], [r * 1.5, r * 0.03], [r * 1.7, r * 0.05], [r * 1.7, r * 0.24], [r * 1.62, r * 0.34], [r * 0.9, r * 0.34]], accent, 22), at, way);
      const side = new THREE.Vector3(way.y, way.z, way.x), other = new THREE.Vector3().crossVectors(way, side);
      for (const s of [-1, 1]) object.add(shop.rivets(Array.from({ length: 6 }, (_, i) => at.clone().addScaledVector(way, s * r * 0.33).addScaledVector(side, Math.cos((i / 6) * Math.PI * 2) * r * 1.33).addScaledVector(other, Math.sin((i / 6) * Math.PI * 2) * r * 1.33)), r * 0.17, "steel", way.clone().multiplyScalar(s)));
    };
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1].clone(), b = path[i].clone(), way = b.clone().sub(a), full = way.length();
      if (full < 1e-6) continue;
      way.divideScalar(full);
      metres += full;
      if (i > 1) a.addScaledVector(way, sweep);
      if (i < path.length - 1) b.addScaledVector(way, -sweep);
      const long = a.distanceTo(b);
      if (long > 1e-4) object.add(shop.rod(a, b, r, role, 20));
      if (i < path.length - 1) {
        // The elbow turns in the plane of the two directions.
        const out = path[i + 1].clone().sub(path[i]).normalize(), centre = path[i].clone().addScaledVector(way, -sweep).addScaledVector(out, sweep);
        const geometry = new THREE.TorusGeometry(sweep, r * 1.02, 16, 12, Math.PI / 2);
        const { uv } = geometry.attributes;
        for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * sweep * 2.2, uv.getY(k));
        const elbow = shop.mesh(geometry, role, "elbow");
        // Torus arc from +X to +Y in its own plane: +X is away from the incoming end's side.
        elbow.matrix.makeBasis(out.clone().negate(), way, new THREE.Vector3().crossVectors(out.clone().negate(), way)).setPosition(centre);
        elbow.matrix.decompose(elbow.position, elbow.quaternion, elbow.scale);
        object.add(elbow);
        for (const [spot, facing] of [[path[i].clone().addScaledVector(way, -sweep), way], [path[i].clone().addScaledVector(out, sweep), out]] as const) lay(shop.turned([[r * 0.95, -r * 0.3], [r * 1.18, -r * 0.3], [r * 1.24, -r * 0.18], [r * 1.24, r * 0.18], [r * 1.18, r * 0.3], [r * 0.95, r * 0.3]], accent, 18), spot, facing);
      }
      // Flanges split a long run into lengths that a fitter could carry.
      const parts = Math.floor(long / (site.cell * flangeEvery));
      for (let k = 1; k <= parts; k++) flange(a.clone().lerp(b, k / (parts + 1)), way);
      // Brackets hold what runs along the wall, every four cells.
      if (a.z < site.cell * 1.6 && Math.abs(way.z) < 0.5) for (let k = 0.5; k < long / (site.cell * 4); k++) {
        const at = a.clone().addScaledVector(way, (k * site.cell * 4) % long);
        lay(shop.turned([[r * 0.95, -r * 0.22], [r * 1.2, -r * 0.22], [r * 1.2, r * 0.22], [r * 0.95, r * 0.22]], "iron", 18), at, way);
        object.add(shop.rod({ x: at.x, y: at.y, z: 0 }, { x: at.x, y: at.y, z: at.z - r }, r * 0.22, "iron", 8), lay(shop.turned([[r * 0.8, 0], [r * 0.8, r * 0.12], [0, r * 0.2]], "iron", 12), new THREE.Vector3(at.x, at.y, 0), new THREE.Vector3(0, 0, 1)));
      }
      // One valve on the longest level stretch that faces the room.
      if (i === longest(path) && long > site.cell * 3) {
        const at = a.clone().lerp(b, 0.5 + (parts % 2 ? 0.5 / (parts + 1) : 0)), out = Math.abs(way.z) > 0.5 ? up : new THREE.Vector3(0, 0, 1);
        lay(shop.turned([[r * 0.9, -r * 1.5], [r * 1.5, -r * 1.5], [r * 1.5, -r * 1.2], [r * 1.2, -r * 1.1], [r * 1.55, -r * 0.4], [r * 1.55, r * 0.4], [r * 1.2, r * 1.1], [r * 1.5, r * 1.2], [r * 1.5, r * 1.5], [r * 0.9, r * 1.5]], accent, 22), at, way);
        object.add(shop.rod(at, at.clone().addScaledVector(out, r * 3.3), r * 0.28, "steel", 10));
        lay(shop.turned([[0, r * 1.2], [r * 0.85, r * 1.2], [r * 0.85, r * 1.55], [r * 0.5, r * 1.8], [r * 0.5, r * 2.3], [0, r * 2.3]], accent, 16), at, out);
        const hand = new THREE.Group();
        hand.name = `valve-${run.id}`;
        const wheelSize = Math.max(r * 1.7, 0.055);
        hand.add(shop.mesh(new THREE.TorusGeometry(wheelSize, wheelSize * 0.12, 10, 28).rotateX(Math.PI / 2), "trim", "hand-wheel"));
        for (let k = 0; k < 5; k++) hand.add(shop.rod({ x: 0, y: 0, z: 0 }, { x: Math.cos((k / 5) * Math.PI * 2) * wheelSize, y: 0, z: Math.sin((k / 5) * Math.PI * 2) * wheelSize }, wheelSize * 0.075, "trim", 8));
        lay(hand, at.clone().addScaledVector(out, r * 3.2), out);
        wheels.push(hand);
      }
    }
    const start = v(run.from.way), end = v(run.to.way);
    flange(first.clone().addScaledVector(start, r * 0.5), start);
    flange(last.clone().addScaledVector(end, r * 0.5), end);
    if (index < leaks) {
      const at = path[Math.floor(path.length / 2)], away = new THREE.Vector3(0.5, 0.35, 1).normalize();
      jets.push({ at: at.clone().addScaledVector(away, r), velocity: away.multiplyScalar(1.9), period: 0.16, offset: -4, clouds: 2, life: 1.3, size: 0.018, strength: 0.65 });
    }
  });
  settle(object, wheels.map((w) => w.name));
  return { object, jets, metres, wheels };
}
const longest = (path: THREE.Vector3[]) => {
  let best = 1;
  for (let i = 1; i < path.length; i++) if (Math.abs(path[i].z - path[i - 1].z) < 1e-6 && path[i].distanceTo(path[i - 1]) > path[best].distanceTo(path[best - 1]) + 1e-6) best = i;
  return best;
};
