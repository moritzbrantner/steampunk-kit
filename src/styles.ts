// A style decides three things: which finish each role is made of, how its wheels are cut, and what burns in its lamps.
// The same table dresses the machines the kit makes and the parts that came from Blender.
import * as THREE from "three";

/** Every role with the plain colour a caller without textures sees. */
export const roles = {
  brass: "#b8862f", copper: "#9a5a35", iron: "#3a3f44", steel: "#a8b0b5", paint: "#1f5a58", trim: "#5c1f18", wood: "#5b3a22",
  stone: "#8c867a", brick: "#7a4536", plaster: "#a3968a", slate: "#39404a", ivory: "#dccba0", leather: "#4a2a1b", glass: "#2a3940", lamp: "#ffbf62", window: "#d99a4a",
} as const;
export type Role = keyof typeof roles;
export type Cut = "arms" | "curved" | "drilled" | "fine";
export type Finish = {
  id: string;
  title: string;
  about: string;
  /** Role to finish, as named in the `finishes` piece. */
  use: Record<Role, string>;
  cut: Cut;
  /** `strength` is how bright a lamp looks, `light` how much it throws on what stands near it. */
  lamp: { color: string; strength: number; light: number };
  steam: string;
  ground: string;
};

export const styles: Finish[] = [
  { id: "brasswater", title: "Brasswater", about: "Oiled brass, copper and teal paint in daily use on a canal.", cut: "arms", lamp: { color: "#ffb757", strength: 5, light: 24 }, steam: "#f3efe6", ground: "#d8d2c8",
    use: { brass: "Brass aged", copper: "Copper", iron: "Gunmetal", steel: "Steel", paint: "Teal", trim: "Wine", wood: "Walnut", stone: "Ashlar", brick: "Brick", plaster: "Plaster", slate: "Slate", ivory: "Ivory", leather: "Leather", glass: "Glass", lamp: "Lamp", window: "Amber" } },
  { id: "foundry", title: "Foundry", about: "Cast iron, soot and red lead. Heavy drilled wheels and embers in the lamps.", cut: "drilled", lamp: { color: "#ff6a24", strength: 7, light: 20 }, steam: "#b9b2aa", ground: "#7d756e",
    use: { brass: "Steel worn", copper: "Iron rusting", iron: "Cast iron", steel: "Gunmetal", paint: "Red lead", trim: "Oxide", wood: "Oak black", stone: "Ashlar sooted", brick: "Brick sooted", plaster: "Concrete dark", slate: "Slate", ivory: "Plaster", leather: "Leather", glass: "Glass", lamp: "Lamp", window: "Amber" } },
  { id: "drowned", title: "Drowned", about: "Left in the rain for a century. Green copper, bare rust and a cold lamp.", cut: "fine", lamp: { color: "#7fe0c4", strength: 4, light: 22 }, steam: "#dfeae6", ground: "#8b9a88",
    use: { brass: "Copper green", copper: "Verdigris", iron: "Iron rusted", steel: "Iron rusting", paint: "Drowned paint", trim: "Oxide", wood: "Oak wet", stone: "Ashlar mossed", brick: "Brick mossed", plaster: "Plaster green", slate: "Slate", ivory: "Plaster", leather: "Leather", glass: "Glass", lamp: "Lamp", window: "Amber" } },
  { id: "exposition", title: "Exposition", about: "Polished for the world's fair. White enamel, gold, crimson and curved arms.", cut: "curved", lamp: { color: "#ffe3b0", strength: 6, light: 7 }, steam: "#ffffff", ground: "#f0e8dc",
    use: { brass: "Gold", copper: "Copper bright", iron: "Steel blued", steel: "Steel", paint: "Enamel white", trim: "Crimson", wood: "Mahogany", stone: "Marble", brick: "Brick white", plaster: "Plaster white", slate: "Verdigris", ivory: "Ivory", leather: "Leather", glass: "Glass", lamp: "Lamp", window: "Amber" } },
];
/** Metres that one repeat of a finish covers. Bricks and planks are photographs of whole walls. */
export const span: Record<Role, number> = {
  brass: 0.7, copper: 0.7, iron: 0.8, steel: 0.6, paint: 0.75, trim: 0.75, wood: 0.9, stone: 2.4, brick: 1.5, plaster: 2.4, slate: 1.6, ivory: 0.6, leather: 0.6, glass: 1, lamp: 1, window: 1,
};
export const style = (id: string) => styles.find((s) => s.id === id) ?? styles[0];

/** What each material of the Blender parts stands for. */
const stock: Record<string, Role> = {
  Tarnish: "brass", Brass: "brass", Copper: "copper", Gunmetal: "iron", Iron: "iron", Pewter: "steel", Steel: "steel", Teal: "paint", Oxide: "slate", Pitch: "iron",
  Wine: "trim", Enamel: "trim", Walnut: "wood", Oak: "wood", Granite: "stone", Stone: "stone", Brick: "brick", Smut: "brick", Plaster: "plaster", Slate: "slate",
  Porcelain: "ivory", Ivory: "ivory", Leather: "leather", Glass: "glass", Lamp: "lamp", Amber: "window", Warning: "trim",
};

export type FinishBook = Map<string, THREE.MeshStandardMaterial>;

/** Read the `finishes` piece: one mesh per finish, named by its material. */
export function readFinishes(scene: THREE.Object3D): FinishBook {
  const book: FinishBook = new Map();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) for (const m of [mesh.material].flat()) book.set(m.name, m as THREE.MeshStandardMaterial);
  });
  return book;
}

/** The finishes of one style. Lamps are lit, so that they are the same object everywhere and can be dimmed together. */
export function dress(book: FinishBook, finish: Finish) {
  const made = new Map<Role, THREE.MeshStandardMaterial>();
  return (role: Role) => {
    let material = made.get(role);
    if (!material) {
      const source = book.get(finish.use[role]);
      if (!source) throw new Error(`The finishes piece has no ${finish.use[role]}`);
      material = source.clone();
      material.name = `${finish.id} ${role}`;
      if (role === "lamp" || role === "window") {
        material.emissive = new THREE.Color(finish.lamp.color);
        material.emissiveMap = material.map;
        material.emissiveIntensity = role === "lamp" ? finish.lamp.strength : finish.lamp.strength * 0.22;
      }
      made.set(role, material);
    }
    return material;
  };
}

/** Give a part from Blender the finishes of a style. */
export function restyle<T extends THREE.Object3D>(part: T, finish: (role: Role) => THREE.MeshStandardMaterial): T {
  const swap = (m: THREE.Material) => {
    const role = stock[m.name.replace(/^Stock /, "").replace(/\.\d+$/, "")];
    return role ? finish(role) : m;
  };
  part.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
  });
  return part;
}
