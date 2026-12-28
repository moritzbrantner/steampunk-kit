# Steampunk kit

Machines that really run. Every wheel is driven by another, every puff of steam has a stroke behind it, and a clock is right because its pendulum is.

![The quay at dusk](docs/quay.jpg)

**[Open the showcase](https://moritzbrantner.github.io/steampunk-kit/)**: turn, scrub and change everything below in the browser, and download any piece as GLB.

## What it does

| System | What you can rely on |
| --- | --- |
| **Gear trains** (`gears`, `train`, `wall`) | Involute teeth that touch and never cut into each other. Speeds are exact fractions. A wall of wheels grows from a seed, on up to three layers, and no axle passes through a wheel. Close a loop that asks a shaft for two speeds, and the train locks. |
| **Planetary gears** (`planetary`) | Hold the ring, the carrier or the sun: a low gear, a reverse or a step up from the same wheels. |
| **Steam engine** (`engine`) | Pressure and load give the speed. The governor's balls rise with it and close the valve. Each dead centre lets out one puff. |
| **Pipe router** (`pipes`) | Pipes find their own way: short, few bends, along the wall, clear of machines and of each other. It adds elbows, flanges, brackets, valves and leaks. |
| **Walking engine** (`walker`) | Twelve of Theo Jansen's legs on one crankshaft. The standing foot sets the speed, so it does not slide. |
| **Tower clock** (`clock`) | A 0.994 m pendulum, a 30-tooth escape wheel, 60 : 1 to the minute hand and 12 : 1 to the hour. Shorten the pendulum, and it gains. |
| **Steam** (`steam`) | A closed function of time. Any moment can be drawn directly, forwards or backwards. |

## Four styles

![One wall in four styles](docs/styles.jpg)

**Brasswater** is oiled brass and teal paint in daily use. **Foundry** is cast iron, soot and red lead. **Drowned** has stood in the rain for a century. **Exposition** was polished for the world's fair. A style is one table from role to finish, plus the way its wheels are cut, so the same table also dresses the houses and street furniture.

## Use the pieces

Download the archive of the [latest release](https://github.com/moritzbrantner/steampunk-kit/releases/latest). `kit.json` lists every piece with its levels of detail, cost, bounds, collision, clips, licence and origin. Files are glTF 2.0 in metres, Y up. They need no extension, and textures are shared by all pieces.

- **Machines** carry their clips (`run`, `walk`) and, in `data`, the steam jets with position, speed, period and phase.
- **Gear walls** have no clip, because most walls would take hours to repeat. `data.wheels` gives each node's exact `turnsPerDriverTurn`. Turn node `w5` by `restRadians + ratio × driver angle`.
- **Houses, façades and street furniture** come in every style, with the same finishes as the machines.
- **Pipe fittings** have `sockets` with a place and a direction. They fit on a 0.12 m grid.

## Use the code

```sh
bun add "git+https://github.com/moritzbrantner/steampunk-kit.git#<commit>" three
```

```ts
import { buildWall, growWall } from "steampunk-kit/wall";
import { plainShop } from "steampunk-kit/shop";
import { styles } from "steampunk-kit/styles";

const wall = buildWall(plainShop(styles[0]), growWall({ seed: 7, width: 4.2, height: 2.4, wheels: 22 }));
scene.add(wall.object);
wall.turn(driverAngle);
```

`plainShop` uses plain colours. For the photographed finishes, load a `finishes-<style>` piece and use `new Shop(dress(readFinishes(scene), style), style)`.

## Build it

```sh
bun install
bun run check          # types and mechanics
bunx asset-kit all     # kit, page, pictures and archive in dist/
bunx asset-kit serve
```

## Credits

Code and models are MIT. The shapes of the houses, façades and street furniture come from the Brasswater library of [procgen-studio](https://github.com/moritzbrantner/procgen-studio), built with Blender's geometry nodes. Finishes are made from [ambientCG](https://ambientcg.com) photographs (CC0), listed in the `finishes` pieces. The leg linkage is Theo Jansen's. The page, export and checks come from [asset-kit-core](https://github.com/moritzbrantner/asset-kit-core).
