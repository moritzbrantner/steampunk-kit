// Steam as a closed function of time. Puff i leaves the pipe at a known moment, so any instant can be drawn
// directly: scrubbed, reversed, paused or photographed. Nothing is simulated from frame to frame.
import * as THREE from "three";

export type Jet = {
  at: THREE.Vector3Like;
  /** Direction and speed at the mouth, in metres per second. */
  velocity: THREE.Vector3Like;
  /** Seconds between puffs. Tie it to a stroke and the steam keeps time with the engine. */
  period: number;
  /** Moment of the first puff. */
  offset?: number;
  /** Small clouds that make up one puff. */
  clouds?: number;
  life?: number;
  /** Radius at the mouth in metres. A cloud grows to about seven times this. */
  size?: number;
  strength?: number;
};
/** How fast air stops a cloud, and how fast the warm cloud then rises. */
export const DRAG = 2.1, RISE = 0.55;

/** Centre of a cloud at an age. The shader below draws the same curve. */
export function drift(jet: Jet, age: number, wind: THREE.Vector3Like = { x: 0, y: 0, z: 0 }) {
  const slow = (1 - Math.exp(-DRAG * age)) / DRAG;
  const carried = age - slow;
  return new THREE.Vector3(
    jet.at.x + jet.velocity.x * slow + wind.x * carried,
    jet.at.y + jet.velocity.y * slow + (wind.y + RISE) * carried,
    jet.at.z + jet.velocity.z * slow + wind.z * carried,
  );
}
/** Puffs that are still visible at a moment, with their ages. */
export function alive(jet: Jet, time: number) {
  const life = jet.life ?? 3, first = jet.offset ?? 0, last = Math.floor((time - first) / jet.period);
  const ages: number[] = [];
  for (let i = last; i >= 0 && time - first - i * jet.period < life; i--) ages.push(time - first - i * jet.period);
  return ages;
}

const vertex = /* glsl */ `
  uniform float time; uniform vec3 wind;
  attribute vec3 at, velocity; attribute vec4 beat; attribute vec4 look;
  varying vec2 spot; varying float fade, seed, heat;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  void main() {
    // beat: first moment, cycle length, spread within the puff, own number. look: life, size, strength, unused.
    float since = time - beat.x - beat.z;
    float turn = floor(since / beat.y);
    float age = since - turn * beat.y;
    float n = beat.w * 17. + mod(turn, 512.) * 3.1;
    seed = hash(n);
    float share = age / look.x;
    float slow = (1. - exp(-${DRAG.toFixed(3)} * age)) / ${DRAG.toFixed(3)};
    vec3 jitter = vec3(hash(n + 1.), hash(n + 2.), hash(n + 3.)) - .5;
    float speed = length(velocity);
    vec3 p = at + (velocity + jitter * speed * .42) * slow + (wind + vec3(0., ${RISE.toFixed(3)}, 0.)) * (age - slow);
    p += jitter * look.y * (1. + 5. * share);
    p.xz += vec2(sin(age * 1.7 + seed * 40.), cos(age * 1.4 + seed * 30.)) * share * look.y * 1.6;
    float radius = look.y * (.9 + 6. * pow(share, .62)) * (.75 + .5 * hash(n + 4.));
    fade = look.z * smoothstep(0., .05, share) * pow(max(1. - share, 0.), 1.6);
    heat = exp(-age * 5.);
    // Before the first beat, and once a cloud is spent, it takes no space.
    if (since < 0. || share >= 1.) { radius = 0.; fade = 0.; }
    float a = seed * 6.283 + age * (seed - .5) * .8;
    spot = position.xy * 2.;
    vec2 corner = mat2(cos(a), -sin(a), sin(a), cos(a)) * position.xy * 2. * radius;
    vec4 view = modelViewMatrix * vec4(p, 1.);
    view.xy += corner;
    gl_Position = projectionMatrix * view;
  }`;
const fragment = /* glsl */ `
  uniform vec3 color, glow; uniform float light;
  varying vec2 spot; varying float fade, seed, heat;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
  void main() {
    float r = length(spot);
    vec2 q = spot * 2.1 + seed * 91.;
    float cloud = noise(q) * .6 + noise(q * 2.3) * .28 + noise(q * 5.1) * .12;
    float body = smoothstep(1., .25, r + (cloud - .5) * .9);
    float alpha = body * fade * (.55 + .45 * cloud);
    if (alpha < .003) discard;
    // The upper left of each cloud is lighter, which is enough to read as volume.
    float lit = .55 + .7 * clamp(.5 + .5 * spot.y - .25 * spot.x + (cloud - .5), 0., 1.);
    gl_FragColor = vec4(color * lit * light + glow * heat * .6, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export type Steam = { object: THREE.Object3D; sample(time: number): void; light(level: number): void };

export function steam(jets: Jet[], options: { color?: string; glow?: string; wind?: THREE.Vector3Like; light?: number } = {}): Steam {
  const rows: number[][] = [];
  jets.forEach((jet, index) => {
    const life = jet.life ?? 3, clouds = jet.clouds ?? 5;
    const together = Math.max(1, Math.ceil(life / jet.period) + 1), cycle = together * jet.period;
    for (let puff = 0; puff < together; puff++) for (let i = 0; i < clouds; i++) {
      const spread = (i / clouds) * Math.min(jet.period * 0.5, 0.22);
      rows.push([jet.at.x, jet.at.y, jet.at.z, jet.velocity.x, jet.velocity.y, jet.velocity.z, (jet.offset ?? 0) + puff * jet.period, cycle, spread, index * 131 + puff * 19 + i, life, jet.size ?? 0.05, (jet.strength ?? 1) * 0.5, 0]);
    }
  });
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geometry.index = quad.index;
  geometry.setAttribute("position", quad.attributes.position);
  geometry.instanceCount = rows.length;
  let from = 0;
  for (const [name, size] of [["at", 3], ["velocity", 3], ["beat", 4], ["look", 4]] as const) {
    geometry.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(rows.flatMap((r) => r.slice(from, from + size))), size));
    from += size;
  }
  const uniforms = { time: { value: 0 }, wind: { value: new THREE.Vector3().copy(options.wind ?? { x: 0.12, y: 0, z: 0.04 }) }, color: { value: new THREE.Color(options.color ?? "#f3efe6") }, glow: { value: new THREE.Color(options.glow ?? "#000000") }, light: { value: options.light ?? 1 } };
  const object = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false }));
  object.name = "steam";
  object.frustumCulled = false;
  object.renderOrder = 10;
  // Steam is drawn by the game's own particles. The jets travel as data beside the model.
  object.userData.guide = true;
  return { object, sample(time) { uniforms.time.value = time; }, light(level) { uniforms.light.value = level; } };
}
/** The numbers a game needs to emit the same steam. */
export const jetData = (jets: Jet[]) => jets.map((j) => ({ at: [j.at.x, j.at.y, j.at.z], velocity: [j.velocity.x, j.velocity.y, j.velocity.z], period: j.period, offset: j.offset ?? 0, life: j.life ?? 3, size: j.size ?? 0.05, strength: j.strength ?? 1 }));
