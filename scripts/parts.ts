// Packs the kit's raw material into one archive that `kit.config.ts` pins: the finishes, and the parts that
// procgen-studio's Brasswater library builds with Blender. It only has to run when one of the two changes.
//   bun scripts/parts.ts <folder with the Brasswater models> <out.tar>
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { defineKit, type MadePiece } from "@moritzbrantner/asset-kit-core";
import { buildKit } from "@moritzbrantner/asset-kit-core/build";
import { readGlb } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { styles } from "../src/styles.ts";

const [models, out] = process.argv.slice(2);
if (!models || !out) throw new Error("Usage: bun scripts/parts.ts <models> <out.tar>");
const finishes = resolve(".kit/finishes"), index = await Bun.file(join(finishes, "finishes.json")).json() as { name: string; slug: string; photograph: string }[];

async function texture(slug: string, kind: string) {
  const map = new THREE.Texture();
  map.name = `${slug}-${kind}`;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  if (kind === "color") map.colorSpace = THREE.SRGBColorSpace;
  map.userData.image = { bytes: new Uint8Array(await Bun.file(join(finishes, `${slug}-${kind}.jpg`)).arrayBuffer()), mimeType: "image/jpeg" };
  return map;
}
// One piece per style, so that a page or a game loads only the pictures it shows. Styles share files by content.
const plain: Record<string, THREE.MeshStandardMaterialParameters> = {
  Glass: { color: "#1b2a30", roughness: 0.08, metalness: 0.4 },
  Lamp: { color: "#ffe2b0", roughness: 0.35, metalness: 0 },
  Amber: { color: "#c98a3c", roughness: 0.25, metalness: 0 },
};
const pieces: MadePiece[] = [];
for (const style of styles) {
  const book = new THREE.Group(), names = [...new Set(Object.values(style.use))];
  book.name = `finishes-${style.id}`;
  for (const [i, name] of names.entries()) {
    let material: THREE.MeshStandardMaterial;
    if (plain[name]) material = new THREE.MeshStandardMaterial({ name, ...plain[name] });
    else {
      const found = index.find((f) => f.name === name);
      if (!found) throw new Error(`No finish ${name}`);
      const [map, normalMap, orm] = await Promise.all(["color", "normal", "orm"].map((k) => texture(found.slug, k)));
      material = new THREE.MeshStandardMaterial({ name, map, normalMap, roughnessMap: orm, metalnessMap: orm, aoMap: orm, metalness: 1, roughness: 1 });
    }
    const swatch = new THREE.Mesh(new THREE.SphereGeometry(0.4, 40, 24), material);
    swatch.name = name;
    swatch.position.set((i % 4) - 1.5, 0.45 + Math.floor(i / 4), 0);
    book.add(swatch);
  }
  const photographs = Object.fromEntries(index.filter((f) => names.includes(f.name)).map((f) => [f.name, f.photograph]));
  pieces.push({ key: book.name, title: `${style.title} finishes`, family: "Finishes", model: book, collision: "none", license: "CC0-1.0", credit: "Photographs by ambientCG", data: { use: style.use, photographs } });
}

// Doors open at their real floor height, so the enterable houses come along with the closed ones.
const families: [RegExp, string][] = [[/inside$/, "Houses, enterable"], [/^(townhouse|emporium|beacon|clocktower|works)$/, "Houses"], [/^(cog|bolt|nut|washer|rivet|dial|valve|flange|gears)/, "Hardware"], [/^(pipe|elbow|tee)/, "Pipes, classic"], [/^(boiler|flywheel|dynamo|receiver|compressor|hammer|clock|stack)$/, "Machinery"], [/^(streetlight|railing|bench|bollard|bridge|crate|lantern)$/, "Street"]];
for (const key of (await readdir(models)).sort()) {
  const { scene } = await readGlb(new Uint8Array(await Bun.file(join(models, key, "display.glb")).arrayBuffer()));
  // The kit dresses the parts itself, so their own small pictures stay behind.
  const plain = new Map<string, THREE.MeshStandardMaterial>();
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const { name, color } = mesh.material as THREE.MeshStandardMaterial;
    if (!plain.has(name)) plain.set(name, new THREE.MeshStandardMaterial({ name, color }));
    mesh.material = plain.get(name)!;
  });
  const { files } = await Bun.file(join(models, key, "parts.json")).json() as { files: { role: string; min: number[]; max: number[] }[] };
  const boxes = files.filter((f) => f.role === "collision").map(({ min, max }) => ({ min, max }));
  pieces.push({ key, title: key.replaceAll("-", " ").replace(/^./, (c) => c.toUpperCase()), family: families.find(([test]) => test.test(key))?.[1] ?? "Façade", model: scene, collision: boxes.length ? { boxes } : "none", license: "MIT", credit: "procgen-studio Brasswater library" });
}
const root = resolve(".kit/parts");
await rm(root, { recursive: true, force: true });
await mkdir(root, { recursive: true });
await buildKit(defineKit({ name: "steampunk-parts", title: "Steampunk parts", budget: { triangles: 500_000, materials: 60, megabytes: 80 }, pieces: async () => pieces }), root);
await writeFile(resolve(out), Bun.spawnSync(["tar", "--sort=name", "--mtime=2026-01-01", "--owner=0", "--group=0", "-cf", "-", "-C", join(root, "dist/kit"), "."]).stdout);
console.log(`${pieces.length} pieces`, new Bun.CryptoHasher("sha256").update(await Bun.file(resolve(out)).arrayBuffer()).digest("hex"));
