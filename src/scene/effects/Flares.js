import * as THREE from 'three';

// Countermeasure flares: burning magnesium pellets ejected from the belly that
// arc away on drag-decelerated ballistic paths, each leaving a smoke trail. Their
// flickering glow (glow, glowCentre) is applied to one of the scene's existing
// lights by the caller. Everything lives in flight-frame space, where still air
// streams toward +Z at the current airspeed.

const vertex = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute float aHeat;
uniform float uPixelRatio;
uniform float uScale;
varying float vAlpha;
varying float vHeat;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float near = smoothstep(1.5, 6.0, -mv.z);
  gl_PointSize = min(aSize * uScale * uPixelRatio / max(0.5, -mv.z), 160.0 * uPixelRatio);
  vAlpha = aAlpha * near;
  vHeat = aHeat;
}
`;

const flareFragment = /* glsl */ `
varying float vAlpha;
varying float vHeat;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0 || vAlpha <= 0.0) discard;
  float core = exp(-r * 18.0);
  float halo = exp(-r * 3.5) * 0.35;
  vec3 col = mix(vec3(2.2, 0.9, 0.35), vec3(5.0, 4.6, 4.0), core) * (core * 2.2 + halo);
  gl_FragColor = vec4(col * vAlpha * vHeat, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

const smokeFragment = /* glsl */ `
varying float vAlpha;
varying float vHeat;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = dot(p, p);
  if (r > 1.0 || vAlpha <= 0.0) discard;
  float a = (1.0 - r) * (1.0 - r) * vAlpha;
  // Lit from inside by the flare while it is young.
  vec3 col = mix(vec3(0.16, 0.17, 0.19), vec3(1.0, 0.55, 0.25), vHeat);
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

class Pool {
  constructor(count, fragmentShader, blending) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.vel = new Float32Array(count * 3);
    this.age = new Float32Array(count).fill(1e9);
    this.life = new Float32Array(count).fill(1);
    this.size = new Float32Array(count);
    this.size0 = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.heat = new Float32Array(count);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    this.attrs = {
      position: new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage),
      aSize: new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage),
      aAlpha: new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage),
      aHeat: new THREE.BufferAttribute(this.heat, 1).setUsage(THREE.DynamicDrawUsage),
    };
    for (const [k, a] of Object.entries(this.attrs)) geo.setAttribute(k, a);
    this.material = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: 1 }, uScale: { value: 800 } },
      vertexShader: vertex,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(geo, this.material);
    this.points.frustumCulled = false;
  }

  spawn(p, v, life, size) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.count;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.age[i] = 0;
    this.life[i] = life;
    this.size0[i] = size;
    return i;
  }

  flush() {
    for (const a of Object.values(this.attrs)) a.needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    this.material.dispose();
  }
}

export class Flares {
  constructor() {
    this.group = new THREE.Group();
    this.flares = new Pool(48, flareFragment, THREE.AdditiveBlending);
    this.smoke = new Pool(900, smokeFragment, THREE.NormalBlending);
    this.flares.points.renderOrder = 12;
    this.smoke.points.renderOrder = 7;
    this.group.add(this.smoke.points, this.flares.points);
    this.glow = 0; // 0 → ~1 while flares burn
    this.glowCentre = new THREE.Vector3();
    this.queue = [];
    this.puffClock = new Float32Array(48);
    this._p = new THREE.Vector3();
    this._v = new THREE.Vector3();
    this._c = new THREE.Vector3();
  }

  /** Queues a salvo of flare pairs, ejected over ~0.7 s. */
  salvo(pairs = 6) {
    for (let i = 0; i < pairs; i++) this.queue.push(i * 0.11);
  }

  get active() {
    return this.queue.length > 0 || this.flares.age.some((a, i) => a < this.flares.life[i]);
  }

  /**
   * @param rig     the aircraft rig (world matrix gives ejection points and axes)
   * @param jetVel  the aircraft's velocity in the flight frame
   */
  update(dt, time, rig, jetVel, airSpeed, camera, height, pixelRatio) {
    const scale = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    for (const pool of [this.flares, this.smoke]) {
      pool.material.uniforms.uScale.value = scale;
      pool.material.uniforms.uPixelRatio.value = pixelRatio;
    }

    // Eject queued pairs from either side of the belly.
    if (this.queue.length) {
      const m = rig.matrixWorld;
      const right = this._c.setFromMatrixColumn(m, 0).normalize();
      const up = new THREE.Vector3().setFromMatrixColumn(m, 1).normalize();
      const back = new THREE.Vector3().setFromMatrixColumn(m, 2).normalize();
      for (let q = this.queue.length - 1; q >= 0; q--) {
        this.queue[q] -= dt;
        if (this.queue[q] > 0) continue;
        this.queue.splice(q, 1);
        for (const side of [-1, 1]) {
          this._p.set(side * 0.9, -0.55, 3.2).applyMatrix4(m);
          this._v
            .copy(jetVel)
            .addScaledVector(right, side * (5 + Math.random() * 4))
            .addScaledVector(up, -(3 + Math.random() * 3))
            .addScaledVector(back, 2 + Math.random() * 4);
          const i = this.flares.spawn(this._p, this._v, 2.2 + Math.random() * 0.8, 1.3 + Math.random() * 0.5);
          this.puffClock[i] = 0;
        }
      }
    }

    // Flares: drag toward still air, gravity, flicker; trail smoke puffs.
    const F = this.flares;
    const k = 1 - Math.exp(-0.85 * dt);
    let lit = 0;
    const centre = this._c.set(0, 0, 0);
    for (let i = 0; i < F.count; i++) {
      if (F.age[i] >= F.life[i]) {
        F.alpha[i] = 0;
        continue;
      }
      F.age[i] += dt;
      const t = F.age[i] / F.life[i];
      const o = i * 3;
      F.vel[o] += -F.vel[o] * k;
      F.vel[o + 1] += -F.vel[o + 1] * k - 6 * dt;
      F.vel[o + 2] += (airSpeed - F.vel[o + 2]) * k;
      F.pos[o] += F.vel[o] * dt;
      F.pos[o + 1] += F.vel[o + 1] * dt;
      F.pos[o + 2] += F.vel[o + 2] * dt;
      const flicker = 0.75 + 0.25 * Math.sin(time * 47 + i * 3.1) + 0.15 * Math.sin(time * 83 + i);
      F.alpha[i] = Math.min(1, F.age[i] * 12) * (1 - t * t) * flicker;
      F.heat[i] = 1 - t * 0.6;
      F.size[i] = F.size0[i] * (1 - t * 0.5);
      if (F.alpha[i] > 0.05) {
        centre.x += F.pos[o];
        centre.y += F.pos[o + 1];
        centre.z += F.pos[o + 2];
        lit++;
      }
      this.puffClock[i] -= dt;
      if (this.puffClock[i] <= 0 && t < 0.9) {
        this.puffClock[i] = 0.018;
        this._p.set(F.pos[o], F.pos[o + 1], F.pos[o + 2]);
        this._v.set(F.vel[o] * 0.3, F.vel[o + 1] * 0.3 + 0.4, F.vel[o + 2]);
        const s = this.smoke.spawn(this._p, this._v, 2.4 + Math.random(), 0.5 + Math.random() * 0.3);
        this.smoke.heat[s] = 1 - t;
      }
    }
    F.flush();

    // Smoke: advects with the air, grows and fades.
    const S = this.smoke;
    const ks = 1 - Math.exp(-2.5 * dt);
    for (let i = 0; i < S.count; i++) {
      if (S.age[i] >= S.life[i]) {
        S.alpha[i] = 0;
        continue;
      }
      S.age[i] += dt;
      const t = S.age[i] / S.life[i];
      const o = i * 3;
      S.vel[o] += -S.vel[o] * ks;
      S.vel[o + 1] += -S.vel[o + 1] * ks;
      S.vel[o + 2] += (airSpeed - S.vel[o + 2]) * ks;
      S.pos[o] += S.vel[o] * dt;
      S.pos[o + 1] += S.vel[o + 1] * dt;
      S.pos[o + 2] += S.vel[o + 2] * dt;
      S.size[i] = S.size0[i] * (1 + t * 5);
      S.alpha[i] = Math.min(1, S.age[i] * 10) * (1 - t) * 0.42;
      S.heat[i] = Math.max(0, S.heat[i] - dt * 3);
    }
    S.flush();

    // Flickering glow centred on the burning flares.
    if (lit) {
      this.glowCentre.copy(centre.multiplyScalar(1 / lit));
      this.glow = (Math.min(lit, 6) / 6) * (0.8 + 0.2 * Math.sin(time * 61));
    } else {
      this.glow = 0;
    }
  }

  dispose() {
    this.flares.dispose();
    this.smoke.dispose();
  }
}
