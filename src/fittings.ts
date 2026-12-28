// Pipe fittings on a 0.12 m grid with one bore, so that they can also be put together by hand.
import * as THREE from "three";
import { gauge } from "./gauge.ts";
import { buildPipes, type Plan, plan, type Run } from "./pipes.ts";
import type { Shop } from "./shop.ts";

export const RADIUS = 0.036, CELL = 0.12;
export const fittings = [
  { id: "straight-1", title: "one metre" }, { id: "straight-2", title: "two metres" }, { id: "elbow", title: "elbow" }, { id: "swan-neck", title: "swan neck" },
  { id: "tee", title: "tee" }, { id: "valve", title: "stop valve" }, { id: "gauge", title: "gauge" }, { id: "outlet", title: "open outlet" },
] as const;
export type Fitting = typeof fittings[number]["id"];
type Socket = { at: number[]; way: number[] };

export function fitting(shop: Shop, id: Fitting): { object: THREE.Group; radius: number; sockets: Socket[] } {
  const object = new THREE.Group();
  object.name = id;
  const collar = (at: THREE.Vector3, way: THREE.Vector3, size = 1) => {
    const mesh = shop.turned([[RADIUS * 0.9, 0], [RADIUS * 1.7 * size, 0], [RADIUS * 1.7 * size, RADIUS * 0.36], [RADIUS * 1.2, RADIUS * 0.5], [RADIUS * 0.9, RADIUS * 0.5]], "brass", 22);
    mesh.position.copy(at);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way);
    return mesh;
  };
  const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const run = (long: number, to?: Partial<Run["to"]>) => {
    // The router builds these too, so a fitting set by hand looks like the pipes laid by themselves.
    const size: [number, number, number] = [long, 12, 3], laid: Plan = plan({ size, cell: CELL, solid: [] }, [{ id: "pipe", from: { cell: [0, 0, 1], way: 0 }, to: { cell: [long - 1, 0, 1], way: 1, ...to }, radius: RADIUS, role: "copper" }]);
    const made = buildPipes(shop, laid, { leaks: 0 });
    made.object.position.set(0, -CELL / 2, -CELL * 1.5);
    made.object.traverse((o) => { if (o.name.startsWith("valve-")) o.name = "valve"; });
    object.add(made.object);
  };
  const ends = (...sockets: [THREE.Vector3, THREE.Vector3][]) => ({ object, radius: RADIUS, sockets: sockets.map(([at, way]) => ({ at: at.toArray().map((n) => Math.round(n * 1e4) / 1e4), way: way.toArray() })) });
  switch (id) {
    case "straight-1": case "straight-2": {
      const long = id === "straight-1" ? 0.96 : 1.92;
      object.add(shop.rod(V(0, 0), V(long, 0), RADIUS, "copper", 20), collar(V(0, 0), V(1, 0)), collar(V(long, 0), V(-1, 0)));
      return ends([V(0, 0), V(-1, 0)], [V(long, 0), V(1, 0)]);
    }
    case "elbow": run(2, { cell: [1, 1, 1], way: 3 }); return ends([V(0, 0), V(-1, 0)], [V(CELL * 1.5, CELL * 1.5), V(0, 1)]);
    case "swan-neck": run(5, { cell: [4, 3, 1], way: 1 }); return ends([V(0, 0), V(-1, 0)], [V(CELL * 5, CELL * 3), V(1, 0)]);
    case "valve": run(5); return ends([V(0, 0), V(-1, 0)], [V(CELL * 5, 0), V(1, 0)]);
    case "tee": {
      object.add(shop.rod(V(0, 0), V(CELL * 3, 0), RADIUS, "copper", 20), shop.rod(V(CELL * 1.5, 0), V(CELL * 1.5, CELL * 1.5), RADIUS, "copper", 20), collar(V(0, 0), V(1, 0)), collar(V(CELL * 3, 0), V(-1, 0)), collar(V(CELL * 1.5, CELL * 1.5), V(0, -1)));
      const body = shop.turned([[RADIUS, -RADIUS * 1.7], [RADIUS * 1.25, -RADIUS * 1.6], [RADIUS * 1.35, 0], [RADIUS * 1.25, RADIUS * 1.6], [RADIUS, RADIUS * 1.7]], "brass", 22);
      body.rotation.z = Math.PI / 2;
      body.position.set(CELL * 1.5, 0, 0);
      object.add(body, collar(V(CELL * 1.5, RADIUS * 1.2), V(0, 1), 0.8));
      return ends([V(0, 0), V(-1, 0)], [V(CELL * 3, 0), V(1, 0)], [V(CELL * 1.5, CELL * 1.5), V(0, 1)]);
    }
    case "gauge": {
      const dial = gauge(shop, 0.085, 0.55);
      dial.object.position.set(CELL * 1.5, 0.21, -0.015);
      object.add(shop.rod(V(0, 0), V(CELL * 3, 0), RADIUS, "copper", 20), collar(V(0, 0), V(1, 0)), collar(V(CELL * 3, 0), V(-1, 0)), collar(V(CELL * 1.5, RADIUS * 0.8), V(0, 1), 0.62), shop.rod(V(CELL * 1.5, RADIUS), V(CELL * 1.5, 0.135), 0.013, "brass", 12), dial.object);
      return ends([V(0, 0), V(-1, 0)], [V(CELL * 3, 0), V(1, 0)]);
    }
    case "outlet": {
      object.add(shop.rod(V(0, 0), V(CELL * 1.2, 0), RADIUS, "copper", 20), collar(V(0, 0), V(1, 0)));
      const bell = shop.turned([[RADIUS, 0], [RADIUS * 1.15, 0.01], [RADIUS * 1.9, 0.075], [RADIUS * 1.95, 0.085], [RADIUS * 1.75, 0.085], [RADIUS * 0.9, 0.01], [0, 0.008]], "brass", 26);
      bell.rotation.z = -Math.PI / 2;
      bell.position.set(CELL * 1.2, 0, 0);
      object.add(bell);
      return ends([V(0, 0), V(-1, 0)]);
    }
  }
}
