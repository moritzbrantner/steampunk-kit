import { defineKit, type MadePiece } from "@moritzbrantner/asset-kit-core";
import type * as THREE from "three";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { buildClock, movement, secondsPendulum } from "./src/clock.ts";
import { buildEngine, engineData } from "./src/engine.ts";
import { outerRadius, pitchRadius, PRESSURE, wheel } from "./src/gears.ts";
import { buildPipes, plan } from "./src/pipes.ts";
import { buildPlanetary } from "./src/planetary.ts";
import { Shop } from "./src/shop.ts";
import { jetData } from "./src/steam.ts";
import { dress, readFinishes, restyle, styles } from "./src/styles.ts";
import { town } from "./src/town.ts";
import { show } from "./src/train.ts";
import { buildWalker } from "./src/walker.ts";
import { buildWall, growWall } from "./src/wall.ts";
import { fitting, fittings } from "./src/fittings.ts";

const MODULE = 0.035;
const box = (object: THREE.Object3D, measure: (o: THREE.Object3D) => { bounds: { min: number[]; max: number[] } }) => ({ boxes: [measure(object).bounds] });
const wheels = [12, 16, 20, 24, 32, 40, 56];


export default defineKit({
  name: "steampunk-kit",
  title: "Steampunk",
  sources: [{ name: "parts", url: "https://github.com/moritzbrantner/steampunk-kit/releases/download/parts-v1/steampunk-parts.tar", sha256: "d94186e49fc87929249ce2ea4e331afe79201686c7ffd705179f8d50460d6305", license: "MIT AND CC0-1.0", credit: "procgen-studio Brasswater library and ambientCG", publish: styles.map((s) => `finishes-${s.id}`), family: "Finishes" }],
  budget: { triangles: 130_000, materials: 16, megabytes: 300 },
  async *pieces(context) {
    const { measure } = await import("@moritzbrantner/asset-kit-core");
    for (const style of styles) {
      const { scene } = await context.load("parts", `finishes-${style.id}`), shop = new Shop(dress(readFinishes(scene), style), style);
      const piece = (key: string, title: string, family: string, rest: Omit<MadePiece, "key" | "title" | "family">): MadePiece => ({ key: `${style.id}-${key}`, title: `${style.title} ${title.toLowerCase()}`, family, tags: [style.id], ...rest });

      const engine = buildEngine(shop);
      yield piece("mill-engine", "Mill engine", "Machines", { model: engine.object, clips: engine.clips(), collision: { boxes: [{ min: [-1.75, 0, -0.75], max: [2.45, 0.6, 0.75] }, { min: [-2.2, 0.15, 0.8], max: [0, 2.35, 1.15] }, { min: [0.5, 0.6, -0.35], max: [1.75, 2, 0.35] }] }, reduce: [{ share: 0.35, distance: 25 }, { share: 0.08, distance: 70 }], data: engineData(engine) });

      const walker = buildWalker(shop, { inPlace: true });
      yield piece("walking-engine", "Walking engine", "Machines", { model: walker.object, clips: walker.clips(), collision: { boxes: [{ min: [-1.3, 1.9, -0.6], max: [1.3, 3.6, 0.6] }] }, reduce: [{ share: 0.3, distance: 40 }, { share: 0.08, distance: 110 }], data: { stepPerTurnMetres: walker.stride, secondsPerTurn: walker.clips()[0].duration, engineGear: walker.ratio, jets: jetData(walker.jets) } });

      const clock = buildClock(shop);
      yield piece("tower-clock", "Tower clock", "Machines", { model: clock.object, clips: clock.clips(), keep: ["movement", "minute-hand", "hour-hand", "arbor-third", "arbor-minute", "arbor-motion", "arbor-hour"], collision: { boxes: [{ min: [-0.5, 0, -0.45], max: [0.5, 2, 0.25] }] }, reduce: [{ share: 0.3, distance: 12 }, { share: 0.06, distance: 40 }], data: { pendulumMetres: secondsPendulum, train: movement.wheels.map(({ id, shaft, teeth }) => ({ id, node: `arbor-${shaft}`, teeth })), hands: { "minute-hand": "one turn an hour", "hour-hand": "one turn in twelve hours" } } });

      for (const held of ["ring", "carrier", "sun"] as const) {
        if (held !== "ring" && style.id !== "brasswater") continue;
        const gear = buildPlanetary(shop, { held });
        yield piece(`planetary-${held}-held`, `Planetary gear, ${held} held`, "Gears", { model: gear.object, clips: gear.clips(4), collision: box(gear.object, measure), reduce: [{ share: 0.3, distance: 10 }], data: { ...gear.facts } });
      }
      for (const [seed, width, height, count, module] of [[7, 4.2, 2.4, 22, 0.035], [11, 2.4, 2.4, 11, 0.035], [23, 6, 3, 26, 0.045]] as const) {
        if (seed !== 7 && style.id !== "brasswater") continue;
        const wall = growWall({ seed, width, height, wheels: count, layers: 2, module }), running = buildWall(shop, wall);
        yield piece(`gear-wall-${width}x${height}`.replaceAll(".", "-"), `Gear wall, ${width} by ${height} m`, "Gears", {
          model: running.object, keep: wall.wheels.map((w) => w.id), collision: { boxes: [{ min: [-width / 2 - 0.14, -0.14, -0.15], max: [width / 2 + 0.14, height + 0.14, 0.24] }] }, reduce: [{ share: 0.3, distance: 18 }, { share: 0.05, distance: 60 }],
          data: { module: wall.module, driver: "s0", wheels: wall.wheels.map((w) => ({ node: w.id, shaft: w.shaft, teeth: w.teeth, layer: w.layer, turnsPerDriverTurn: show(running.motion.rates.get(w.shaft)!), restRadians: running.motion.rest.get(w.id) ?? 0 })) },
        });
      }
      for (const teeth of wheels) {
        const model = wheel(shop, { teeth, module: MODULE, thickness: MODULE * 2.2, bore: MODULE * 0.95 });
        yield piece(`wheel-${teeth}`, `Wheel, ${teeth} teeth`, "Gears", { model, collision: box(model, measure), reduce: [{ share: 0.3, distance: 10 }], data: { teeth, module: MODULE, pressureAngleRadians: PRESSURE, pitchRadius: pitchRadius(teeth, MODULE), outerRadius: outerRadius(teeth, MODULE), firstTooth: "+X" } });
      }
      for (const { id, title } of fittings) {
        const made = fitting(shop, id);
        yield piece(`pipe-${id}`, `Pipe, ${title}`, "Pipes", { model: made.object, keep: ["valve", "needle"], collision: box(made.object, measure), reduce: [{ share: 0.3, distance: 10 }], data: { radius: made.radius, sockets: made.sockets } });
      }
      const works = buildPipes(shop, plan({ size: [24, 18, 4], cell: 0.12, solid: [{ min: [9, 5, 0], max: [14, 11, 3] }] }, [
        { id: "main", from: { cell: [0, 15, 0], way: 0 }, to: { cell: [23, 2, 0], way: 1 }, radius: 0.045 },
        { id: "feed", from: { cell: [3, 0, 1], way: 2 }, to: { cell: [20, 17, 1], way: 3 }, radius: 0.032 },
        { id: "drain", from: { cell: [0, 5, 1], way: 0 }, to: { cell: [23, 9, 1], way: 1 }, radius: 0.036 },
        { id: "bleed", from: { cell: [6, 0, 2], way: 2 }, to: { cell: [17, 0, 0], way: 2 }, radius: 0.022 },
      ]));
      yield piece("pipework", "Pipework panel", "Pipes", { model: works.object, keep: works.wheels.map((w) => w.name), collision: { boxes: [{ min: [0, 0, 0], max: [2.88, 2.16, 0.36] }] }, reduce: [{ share: 0.3, distance: 15 }, { share: 0.08, distance: 45 }], data: { jets: jetData(works.jets) } });

      for (const [key, title, family] of town) {
        const { scene } = await context.load("parts", key), model = restyle(scene, shop.finish), { bounds, triangles } = measure(model);
        // Boilers and lamps have few sides. Shade them round, and keep the edges of walls and frames.
        model.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) mesh.geometry = toCreasedNormals(mesh.geometry, 0.7); });
        yield piece(key, title, family, {
          model, collision: { boxes: [bounds] }, ...(triangles > 2000 ? { reduce: [{ share: 0.3, distance: 60 }] } : {}),
          license: "MIT AND CC0-1.0", credit: "Moritz Brantner, Brasswater library of procgen-studio, with photographs from ambientCG",
        });
      }
    }
  },
});
