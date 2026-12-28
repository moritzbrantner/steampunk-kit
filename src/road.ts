// A rolling road: an endless chain of planks over two drums. A walker on it stays put and turns the drums.
import * as THREE from "three";
import type { Shop } from "./shop.ts";

export function rollingRoad(shop: Shop, { length = 6.4, width = 3.1, drum = 0.42 } = {}) {
  const object = new THREE.Group(), straight = length, bend = Math.PI * drum, around = 2 * (straight + bend), count = Math.round(around / 0.24), pitch = around / count;
  object.name = "rolling-road";
  const board = shop.box(pitch - 0.012, 0.055, width, "wood");
  const planks = new THREE.InstancedMesh(board.geometry, board.material, count), caps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 10), shop.finish("iron"), count * 2);
  planks.name = "planks";
  caps.name = "plank-bolts";
  object.add(planks, caps);
  /** Position and slope at a distance along the chain. The top runs to -X as the walker goes to +X. */
  const on = (s: number): [number, number, number] => {
    s = ((s % around) + around) % around;
    if (s < straight) return [straight / 2 - s, 0, Math.PI];
    s -= straight;
    if (s < bend) return [-straight / 2 - Math.sin(s / drum) * drum, -drum + Math.cos(s / drum) * drum, Math.PI + s / drum];
    s -= bend;
    if (s < straight) return [-straight / 2 + s, -2 * drum, 0];
    s -= straight;
    return [straight / 2 + Math.sin(s / drum) * drum, -drum - Math.cos(s / drum) * drum, s / drum];
  };
  const drums = [-1, 1].map((side) => {
    const g = new THREE.Group();
    g.name = side < 0 ? "drum-back" : "drum-front";
    g.position.set((side * straight) / 2, -drum, 0);
    const shell = shop.turned([[0, -width / 2 + 0.1], [drum - 0.045, -width / 2 + 0.1], [drum - 0.045, width / 2 - 0.1], [0, width / 2 - 0.1]], "iron", 40);
    shell.rotation.x = Math.PI / 2;
    g.add(shell, shop.rod({ x: 0, y: 0, z: -width / 2 - 0.24 }, { x: 0, y: 0, z: width / 2 + 0.24 }, 0.06, "steel", 16));
    for (const z of [-1, 1]) for (let i = 0; i < 6; i++) g.add(shop.rod({ x: 0, y: 0, z: z * (width / 2 - 0.08) }, { x: Math.cos((i / 6) * Math.PI * 2) * (drum - 0.06), y: Math.sin((i / 6) * Math.PI * 2) * (drum - 0.06), z: z * (width / 2 - 0.08) }, 0.03, "trim", 10));
    object.add(g);
    return g;
  });
  for (const z of [-1, 1]) {
    const at = z * (width / 2 + 0.13);
    object.add(shop.box(straight + drum * 1.4, 0.2, 0.09, "paint", [0, -drum, at]), shop.box(straight + drum * 1.4, 0.035, 0.17, "iron", [0, -drum + 0.11, at]), shop.box(straight + drum * 1.4, 0.035, 0.17, "iron", [0, -drum - 0.11, at]));
    object.add(shop.rivets(Array.from({ length: 34 }, (_, i) => new THREE.Vector3((i / 33 - 0.5) * (straight + drum), -drum, at + z * 0.045)), 0.016, "brass", new THREE.Vector3(0, 0, z)));
    for (const x of [-1, 0, 1]) object.add(shop.box(0.3, drum + 0.18, 0.26, "stone", [(x * straight) / 2.15, -drum * 1.5 - 0.09, at]));
    for (const x of [-1, 1]) {
      const bearing = shop.turned([[0.062, -0.07], [0.15, -0.07], [0.15, 0.07], [0.062, 0.07]], "brass", 24);
      bearing.rotation.x = Math.PI / 2;
      bearing.position.set((x * straight) / 2, -drum, at);
      object.add(bearing);
    }
  }
  object.position.y = drum * 2 + 0.24;
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), axis = new THREE.Vector3(0, 0, 1);
  return {
    object, top: object.position.y,
    roll(distance: number) {
      for (let i = 0; i < count; i++) {
        const [x, y, a] = on(i * pitch + distance), lean = a - Math.PI, up = new THREE.Vector3(-Math.sin(lean), Math.cos(lean), 0);
        q.setFromAxisAngle(axis, lean);
        planks.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, 0).addScaledVector(up, -0.0275), q, one));
        for (const [k, z] of [-1, 1].entries()) caps.setMatrixAt(i * 2 + k, m.compose(new THREE.Vector3(x, y, z * (width / 2 - 0.12)).addScaledVector(up, 0.003), q, one));
      }
      planks.instanceMatrix.needsUpdate = caps.instanceMatrix.needsUpdate = true;
      for (const d of drums) d.rotation.z = distance / drum;
    },
  };
}
