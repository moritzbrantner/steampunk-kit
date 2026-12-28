// The workshop: finishes by role, and the few shapes that machines are cut from.
// Texture coordinates are in metres, so a finish has the same grain on a bolt and on a bridge.
import * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { type Finish, type Role, roles, span } from "./styles.ts";

export class Shop {
  constructor(readonly finish: (role: Role) => THREE.MeshStandardMaterial, readonly style: Finish) {}

  mesh(geometry: THREE.BufferGeometry, role: Role, name = role as string) {
    const mesh = new THREE.Mesh(geometry, this.finish(role));
    mesh.name = name;
    return mesh;
  }

  /** A block with its edges taken off, because no real edge is sharp and the bevel is what catches the light. */
  box(width: number, height: number, depth: number, role: Role, at: [number, number, number] = [0, 0, 0], bevel = Math.min(Math.min(width, height, depth) * 0.12, 0.014)) {
    const half = [width / 2, height / 2, depth / 2], tile = span[role];
    const position: number[] = [], normal: number[] = [], uv: number[] = [];
    // The corner point on the face of one axis, for a corner given by its three signs.
    const point = (axis: number, sign: number[]) => half.map((h, i) => sign[i] * (i === axis ? h : h - bevel));
    const face = (points: number[][], way: number[]) => {
      const long = Math.hypot(...way), n = way.map((v) => v / long), a = points[0], ab = points[1].map((v, i) => v - a[i]), ac = points[2].map((v, i) => v - a[i]);
      const turn = (ab[1] * ac[2] - ab[2] * ac[1]) * n[0] + (ab[2] * ac[0] - ab[0] * ac[2]) * n[1] + (ab[0] * ac[1] - ab[1] * ac[0]) * n[2];
      const loop = turn > 0 ? points : [...points].reverse();
      const flat = n.map(Math.abs), major = flat.indexOf(Math.max(...flat));
      for (let i = 1; i + 1 < loop.length; i++) for (const p of [loop[0], loop[i], loop[i + 1]]) {
        position.push(...p);
        normal.push(...n);
        uv.push((major === 0 ? p[2] : p[0]) / tile, (major === 1 ? p[2] : p[1]) / tile);
      }
    };
    for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) {
      const [b, c] = [(axis + 1) % 3, (axis + 2) % 3], corner = (x: number, y: number) => { const sign = [0, 0, 0]; sign[axis] = s; sign[b] = x; sign[c] = y; return sign; };
      const way = [0, 0, 0];
      way[axis] = s;
      face([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)].map((k) => point(axis, k)), way);
      // One bevel runs along each pair of faces. Take each pair once.
      for (const t of [-1, 1]) {
        const lean = [0, 0, 0];
        lean[axis] = s;
        lean[b] = t;
        face([point(axis, corner(t, -1)), point(axis, corner(t, 1)), point(b, corner(t, 1)), point(b, corner(t, -1))], lean);
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) face([0, 1, 2].map((axis) => point(axis, [x, y, z])), [x, y, z]);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    const mesh = this.mesh(geometry, role);
    mesh.position.fromArray(at);
    return mesh;
  }

  /** A round bar between two points. */
  rod(from: THREE.Vector3Like, to: THREE.Vector3Like, radius: number, role: Role, sides = 12, end = radius) {
    const a = new THREE.Vector3().copy(from), way = new THREE.Vector3().copy(to).sub(a), length = way.length();
    const geometry = new THREE.CylinderGeometry(end, radius, length, sides).translate(0, length / 2, 0);
    const { uv } = geometry.attributes, tile = span[role], round = Math.max(1, Math.round((Math.PI * 2 * radius) / tile * 2));
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * round, (uv.getY(i) * length) / tile);
    const mesh = this.mesh(geometry, role);
    mesh.position.copy(a);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
    return mesh;
  }

  /** Turned stock: a profile of [radius, height] pairs round the vertical axis, with crisp corners. */
  turned(profile: [number, number][], role: Role, sides = 20) {
    const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = [];
    const tile = span[role];
    let along = 0;
    for (let i = 1; i < profile.length; i++) {
      const [r0, y0] = profile[i - 1], [r1, y1] = profile[i], length = Math.hypot(r1 - r0, y1 - y0);
      if (!length) continue;
      const nr = (y1 - y0) / length, ny = -(r1 - r0) / length, first = position.length / 3;
      const round = Math.max(1, Math.round((Math.PI * 2 * Math.max(r0, r1)) / tile));
      for (const [r, y, v] of [[r0, y0, along], [r1, y1, along + length]]) for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
        position.push(r * s, y, r * c);
        normal.push(nr * s, ny, nr * c);
        uv.push((j / sides) * round, v / tile);
      }
      for (let j = 0; j < sides; j++) {
        const a = first + j, b = a + sides + 1;
        if (r0 > 1e-6) index.push(a, a + 1, b + 1);
        if (r1 > 1e-6) index.push(a, b + 1, b);
      }
      along += length;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    return this.mesh(geometry, role);
  }

  turnedAt(profile: [number, number][], role: Role, at: THREE.Vector3Like, sides = 20) {
    const mesh = this.turned(profile, role, sides);
    mesh.position.copy(at);
    return mesh;
  }

  /** A flat plate cut along a shape in the XY plane, centred on Z, with a small bevel that catches light. */
  plate(shape: THREE.Shape, thickness: number, role: Role, bevel = Math.min(thickness * 0.12, 0.012), curveSegments = 10) {
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: Math.max(thickness - bevel * 2, 1e-4), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1, curveSegments });
    geometry.translate(0, 0, -thickness / 2 + bevel);
    const { uv } = geometry.attributes, tile = span[role];
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / tile, uv.getY(i) / tile);
    geometry.clearGroups();
    // Round what is round, and leave corners sharp.
    return this.mesh(toCreasedNormals(geometry, 0.6), role);
  }

  /** Domed heads on a circle or a list of points, in one instanced draw. */
  rivets(points: THREE.Vector3Like[], radius: number, role: Role, facing = new THREE.Vector3(0, 0, 1)) {
    const mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(radius, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2), this.finish(role), points.length);
    mesh.name = "rivets";
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), facing), size = new THREE.Vector3(1, 0.62, 1);
    points.forEach((p, i) => mesh.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3().copy(p), turn, size)));
    return mesh;
  }
}

/** Finishes made of plain colours. The tests and any headless caller use them. The kit's own come from its pieces. */
export function plainShop(style: Finish) {
  const made = new Map<Role, THREE.MeshStandardMaterial>();
  return new Shop((role) => {
    let material = made.get(role);
    if (!material) made.set(role, material = new THREE.MeshStandardMaterial({ name: role, color: roles[role], metalness: 0.5, roughness: 0.5 }));
    return material;
  }, style);
}
