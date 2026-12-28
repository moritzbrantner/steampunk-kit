import * as THREE from "three";
import type { Shop } from "./shop.ts";

/** A dial gauge that looks along +Z. `share` puts the needle between empty and full. The last part of the scale is red. */
export function gauge(shop: Shop, radius: number, share: number, name = "needle") {
  const group = new THREE.Group(), sweep = Math.PI * 1.5, at = (s: number) => Math.PI * 1.25 - s * sweep;
  group.name = "gauge";
  const flat = (mesh: THREE.Mesh, z = 0) => {
    mesh.rotation.x = Math.PI / 2;
    mesh.position.z = z;
    return mesh;
  };
  group.add(
    flat(shop.turned([[0, 0], [radius * 0.96, 0], [radius, radius * 0.05], [radius, radius * 0.4], [radius * 1.1, radius * 0.42], [radius * 1.1, radius * 0.52], [radius * 0.93, radius * 0.55], [radius * 0.9, radius * 0.44]], "brass", 32)),
    flat(shop.turned([[radius * 0.92, 0], [0, 0]], "ivory", 32), radius * 0.4),
  );
  // Face upwards: a disc turned from the rim inwards looks along the axis.
  const marks: THREE.Mesh[] = [];
  for (let i = 0; i <= 20; i++) {
    const a = at(i / 20), long = i % 5 ? 0.09 : 0.17, r = radius * (0.84 - long / 2);
    const mark = shop.box(radius * long, radius * (i % 5 ? 0.022 : 0.045), radius * 0.012, i >= 16 ? "trim" : "iron", [Math.cos(a) * r, Math.sin(a) * r, radius * 0.41]);
    mark.rotation.z = a;
    marks.push(mark);
  }
  const needle = new THREE.Group(), blade = new THREE.Shape([[-0.2, -0.045], [0.74, -0.008], [0.74, 0.008], [-0.2, 0.045]].map(([x, y]) => new THREE.Vector2(x * radius, y * radius)));
  needle.name = name;
  needle.add(shop.plate(blade, radius * 0.02, "iron", 0), flat(shop.turned([[0, -0.03 * radius], [radius * 0.08, -0.03 * radius], [radius * 0.06, radius * 0.05], [0, radius * 0.05]], "brass", 14)));
  needle.position.z = radius * 0.47;
  const set = (next: number) => { needle.rotation.z = at(Math.min(1, Math.max(0, next))); };
  set(share);
  group.add(...marks, needle);
  return { object: group, set };
}
