// The landing scene: the kit's systems at work together on one quay.
import type { ShowScene, Stage } from "@moritzbrantner/asset-kit-core/stage";
import { settle } from "@moritzbrantner/asset-kit-core";
import * as THREE from "three";
import { buildClock } from "../src/clock.ts";
import { buildEngine } from "../src/engine.ts";
import { buildPipes, plan } from "../src/pipes.ts";
import type { Shop } from "../src/shop.ts";
import { type Jet, steam } from "../src/steam.ts";
import { restyle } from "../src/styles.ts";
import { buildWalker } from "../src/walker.ts";
import { canal } from "../src/water.ts";
import { buildWall, growWall } from "../src/wall.ts";
import { shopOf, styleChoice } from "./shop.ts";

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

async function quay(stage: Stage, shop: Shop) {
  const root = new THREE.Group(), still = new THREE.Group(), jets: Jet[] = [], lamps: THREE.Vector3[] = [];
  still.name = "still";
  root.add(still);
  const put = async (key: string, x: number, y: number, z: number, turn = 0) => {
    const { scene } = await stage.load(key);
    restyle(scene, shop.finish);
    scene.position.set(x, y, z);
    scene.rotation.y = turn;
    still.add(scene);
    return scene;
  };
  // Ground: paved quay with a coping, a wall down to the water, and the far bank.
  still.add(shop.box(56, 0.3, 26, "stone", [0, -0.15, -7.9]), shop.box(56, 1.6, 0.5, "stone", [0, -0.82, 5.15]), shop.box(56, 0.16, 0.8, "stone", [0, 0.02, 5.1]));

  const row: [string, number][] = [["townhouse", -11.9], ["emporium", -7.1], ["townhouse", 9.6], ["beacon", 14.4]];
  await Promise.all(row.map(([key, x]) => put(key, x, 0, -4.4)));
  await put("clocktower", -16.8, 0, -4.4);
  for (const x of [-13.6, -4.2, 5.2, 12.6]) {
    await put("streetlight", x, 0, 4.0, Math.PI / 2);
    lamps.push(V(x, 3.6, 4));
  }
  for (const x of [-15, -9.4, -1.2, 2.2, 8.2, 15]) await put("bollard", x, 0.1, 4.85);
  await put("bench", -9.6, 0, 1.2);
  await put("crate", 7.1, 0, -0.9, 0.3);
  await put("crate", 7.9, 0, 0.2, -0.5);

  // The engine hall between the houses: brick piers, an iron beam, and its front left open.
  const hall = 9.4, back = -4.6, high = 5.6;
  still.add(shop.box(hall, high, 0.4, "brick", [2.35, high / 2, back]), shop.box(hall + 0.5, 0.35, 0.7, "stone", [2.35, high + 0.17, back]));
  for (const x of [-2.2, 6.9]) still.add(shop.box(0.6, high, 0.7, "brick", [x, high / 2, back + 0.25]), shop.box(0.75, 0.3, 0.85, "stone", [x, 0.15, back + 0.25]));
  for (const x of [-2.2, 6.9]) still.add(shop.box(0.34, high - 0.6, 0.34, "iron", [x, (high - 0.6) / 2, back + 3.4]), shop.box(0.5, 0.2, 0.5, "iron", [x, 0.1, back + 3.4]), shop.box(0.5, 0.16, 0.5, "brass", [x, high - 0.75, back + 3.4]));
  still.add(shop.box(hall + 0.4, 0.34, 0.26, "paint", [2.35, high - 0.48, back + 3.4]), shop.rivets(Array.from({ length: 40 }, (_, i) => V(2.35 + (i / 39 - 0.5) * hall, high - 0.48, back + 3.535)), 0.03, "brass"));
  // Side walls with a stepped top, and a glazed lean-to roof between them.
  const deep = 3.5, rise = 1.15;
  for (const x of [-2.4, 7.1]) still.add(shop.box(0.42, high - 0.6, deep, "brick", [x, (high - 0.6) / 2, back + deep / 2]), shop.box(0.42, 0.62, deep * 0.66, "brick", [x, high - 0.3, back + deep * 0.33]), shop.box(0.42, 0.6, deep * 0.33, "brick", [x, high + 0.3, back + deep * 0.165]), shop.box(0.56, 0.12, deep * 0.36, "stone", [x, high + 0.65, back + deep * 0.17]), shop.box(0.56, 0.12, deep * 0.32, "stone", [x, high + 0.06, back + deep * 0.5]), shop.box(0.56, 0.12, deep * 0.36, "stone", [x, high - 0.56, back + deep * 0.84]));
  const front = V(0, high - 0.32, back + 3.5), top = V(0, high - 0.32 + rise, back + 0.1), slope = Math.atan2(rise, front.z - top.z);
  for (let i = 0; i <= 12; i++) still.add(shop.rod(V(-2.2 + i * 0.7583, front.y, front.z), V(-2.2 + i * 0.7583, top.y, top.z), 0.032, "iron", 8));
  for (const share of [0, 0.34, 0.67, 1]) still.add(shop.rod(V(-2.3, front.y + rise * share, front.z + (top.z - front.z) * share), V(7, front.y + rise * share, front.z + (top.z - front.z) * share), 0.028, "iron", 8));
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(9.1, front.distanceTo(top)), new THREE.MeshPhysicalMaterial({ name: "roof glass", color: "#9fb7ae", roughness: 0.12, metalness: 0, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false }));
  pane.position.copy(front).lerp(top, 0.5).setX(2.35);
  pane.rotation.x = -Math.PI / 2 + slope;
  root.add(pane);
  // The town behind.
  await Promise.all(([["works", 2.6, -13.5], ["clocktower", -4.3, -12], ["townhouse", -14, -15], ["beacon", 11.5, -14.5], ["emporium", -9.2, -16], ["townhouse", 17.5, -13], ["stack", 7.6, -11.5]] as const).map(([key, x, z]) => put(key, x, -0.02, z)));

  const wall = growWall({ seed: 7, width: 4.2, height: 2.4, wheels: 22 }), gears = buildWall(shop, wall);
  gears.object.position.set(4.3, 2.05, back + 0.42);
  root.add(gears.object);
  const engine = buildEngine(shop, { pressure: 6.4, load: 0.4, setSpeed: 48 });
  engine.object.position.set(0.5, 0, back + 1.9);
  root.add(engine.object);
  const laid = plan({ size: [22, 36, 4], cell: 0.14, solid: [] }, [
    { id: "live", from: { cell: [21, 24, 0], way: 1 }, to: { cell: [2, 0, 0], way: 2 }, radius: 0.055 },
    { id: "feed", from: { cell: [7, 0, 0], way: 2 }, to: { cell: [21, 33, 0], way: 1 }, radius: 0.042 },
    { id: "drain", from: { cell: [12, 0, 1], way: 2 }, to: { cell: [0, 30, 0], way: 0 }, radius: 0.036 },
    { id: "return", from: { cell: [17, 0, 0], way: 2 }, to: { cell: [17, 35, 0], way: 3 }, radius: 0.05 },
  ]), pipes = buildPipes(shop, laid, { leaks: 1 });
  pipes.object.position.set(-1.85, 0, back + 0.2);
  root.add(pipes.object);
  for (const j of pipes.jets) jets.push({ ...j, at: V(j.at.x - 1.85, j.at.y, j.at.z + back + 0.2) });
  await put("boiler", 8.05, 0, -3.1);
  jets.push({ at: V(8.05, 3.4, -3.1), velocity: V(0.1, 1.5, 0), period: 0.5, offset: -8, clouds: 4, life: 5, size: 0.14, strength: 0.6 });

  const clock = buildClock(shop);
  clock.object.position.set(-5.6, 0, -0.6);
  clock.object.rotation.y = 0.35;
  root.add(clock.object);

  const walker = buildWalker(shop, { turnsPerMinute: 11 }), track = new THREE.Group().add(walker.object);
  track.position.set(-12, 0, 2.0);
  root.add(track);
  settle(still);

  const water = canal(80, 40);
  // High water: the lower the wall, the more of the quay stands in the mirror.
  water.object.position.set(0, -0.38, 25);
  root.add(water.object);
  // The lamps throw real light. Four are enough to read as a lit quay.
  for (const at of [...lamps, V(2.2, 3.9, -2.6)]) {
    const light = new THREE.PointLight(shop.style.lamp.color, shop.style.lamp.light, 13, 1.8);
    light.position.copy(at);
    light.userData.guide = true;
    root.add(light);
  }
  for (const x of [-11.9, 9.6]) jets.push({ at: V(x + 1.1, 9.9, -4.9), velocity: V(0.05, 0.8, 0), period: 0.55, offset: -12, clouds: 3, life: 7, size: 0.2, strength: 0.45 });
  const cloud = steam(jets, { color: shop.style.steam, wind: V(0.35, 0.05, 0.05), light: 0.8 });
  root.add(cloud.object);
  const lap = 24 / walker.stride;
  return {
    object: root,
    sample(time: number) {
      gears.turn(time * 0.8);
      engine.sample(time);
      clock.show(18.4 * 3600, time);
      // It walks up and down the quay: there one lap, back the next.
      const turns = (time * 11) / 60, there = turns % (lap * 2);
      track.scale.x = 1;
      walker.sample(((there < lap ? there : lap * 2 - there) * 60) / 11);
      water.sample(time);
      cloud.sample(time);
    },
    facts: () => ({ "Engine": `${engine.state.rpm.toFixed(0)} rpm`, "Wheels turning": wall.wheels.length, "Walker": `${((walker.stride * 11 * 60) / 1000).toFixed(1)} km/h` }),
  };
}

export const quayScene: ShowScene = {
  id: "quay", title: "The quay at dusk", text: "Everything runs: the engine and its governor, the wheels in the hall, the clock and the walking engine. Change the style, and the whole quay is made of something else.",
  mood: "dusk", ground: "none", duration: 90, start: 8, bloom: 0.22, camera: { position: [-3.6, 3.1, 20.5], target: [-1.7, 2.35, -2], fov: 43 },
  controls: [styleChoice],
  async build(stage, v) { return await quay(stage, await shopOf(stage, String(v.style))); },
};
