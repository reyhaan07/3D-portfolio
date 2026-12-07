import * as THREE from 'three';
import { NOISE } from '../glsl.js';

// Part ids written by `tag()` in geometry.js. Meshes without the attribute read 0.
export const PART = {
  generic: 0,
  fuselage: 1,
  wing: 2,
  lerx: 3,
  stabilator: 4,
  fin: 5,
  intake: 6,
  spine: 7,
  ventral: 8,
};

const MAX_DECALS = 8;

/**
 * Metallic stealth-coating skin, computed in aircraft space with no downloaded textures:
 *  - engineered panel layout per part: control-surface hinge lines, spars, ribs,
 *    fuselage frames, sawtooth weapons-bay and gear doors, access panels, rivets
 *  - seams are bump-mapped (they catch the light) and fade out with distance
 *  - two-tone disruptive grey camouflage, per-panel tone variation
 *  - projected low-visibility stencils and insignia (see livery.js)
 *  - soot, grime streaks, root contact shadowing and roughness variation
 */
export function createSkinMaterial({
  color = 0x4c535c,
  metalness = 0.55,
  roughness = 0.42,
  panelScale = 0.85,
  lineStrength = 0.36,
  soot = 1,
  camo = 1,
  bump = 1,
  livery = null,
} = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    metalness,
    roughness,
    clearcoat: 0.3,
    clearcoatRoughness: 0.45,
    envMapIntensity: 1.3,
  });

  const decalCount = livery ? Math.min(livery.count, MAX_DECALS) : 0;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uPanelScale = { value: panelScale };
    shader.uniforms.uLine = { value: lineStrength };
    shader.uniforms.uSoot = { value: soot };
    shader.uniforms.uCamo = { value: camo };
    shader.uniforms.uBump = { value: bump };
    if (decalCount) {
      shader.uniforms.uDecalMap = { value: livery.map };
      shader.uniforms.uDecalPlace = { value: livery.place.slice(0, decalCount) };
      shader.uniforms.uDecalRect = { value: livery.rect.slice(0, decalCount) };
      shader.uniforms.uDecalMeta = { value: livery.meta.slice(0, decalCount) };
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 surf;
        attribute float part;
        varying vec3 vObjPos;
        varying vec3 vObjNormal;
        varying vec2 vSurf;
        varying float vPart;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vObjPos = position;
        vObjNormal = normal;
        vSurf = surf;
        vPart = part;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        #define DECALS ${decalCount}
        varying vec3 vObjPos;
        varying vec3 vObjNormal;
        varying vec2 vSurf;
        varying float vPart;
        uniform float uPanelScale;
        uniform float uLine;
        uniform float uSoot;
        uniform float uCamo;
        uniform float uBump;
        #if DECALS > 0
          uniform sampler2D uDecalMap;
          uniform vec4 uDecalPlace[DECALS];
          uniform vec4 uDecalRect[DECALS];
          uniform vec2 uDecalMeta[DECALS];
        #endif
        ${NOISE}

        bool isPart(float id) { return abs(vPart - id) < 0.5; }

        // Anti-aliased seam at signed distance d (any unit). Roughly one pixel wide,
        // and it fades out before the pattern gets denser than the pixel grid.
        float seam(float d, float halfWidth, float fadeAt) {
          float aa = fwidth(d);
          float m = 1.0 - smoothstep(halfWidth, halfWidth + aa * 1.25, abs(d));
          return m * (1.0 - smoothstep(fadeAt * 0.35, fadeAt, aa));
        }
        // Restricts a seam to the [a, b] range of another coordinate.
        float span(float t, float a, float b) {
          float aa = fwidth(t) + 1e-5;
          return smoothstep(a - aa, a + aa, t) * (1.0 - smoothstep(b - aa, b + aa, t));
        }
        float tri(float x) { return abs(fract(x) - 0.5) * 2.0; }

        // Rounded rectangle signed distance.
        float rrect(vec2 p, vec2 c, vec2 h, float r) {
          vec2 q = abs(p - c) - h + r;
          return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
        }
        // Door with stealth sawtooth edges (in a plan or side projection).
        float sawDoor(vec2 p, vec2 c, vec2 h, float teeth, float depth) {
          p.y -= depth * tri((p.x - c.x) * teeth);
          return rrect(p, c, h, 0.03);
        }
        // Row of rivets running along a seam, offset to one side.
        float rivets(float d, float along, float spacing, float offset, float radius) {
          vec2 q = vec2((fract(along / spacing) - 0.5) * spacing, abs(d) - offset);
          float r = length(q);
          float aa = fwidth(r);
          float m = 1.0 - smoothstep(radius, radius + aa, r);
          return m * (1.0 - smoothstep(radius * 0.45, radius * 1.3, aa));
        }

        // Staggered generic panel grid: returns (line mask, panel id).
        vec2 panels(vec2 p) {
          p *= uPanelScale;
          p.y *= 0.55;
          float row = floor(p.y);
          float stretch = 0.6 + hash11(row * 7.31) * 0.9;
          p.x = p.x * stretch + hash11(row * 3.17) * 0.9;
          vec2 cell = floor(p);
          vec2 f = fract(p);
          vec2 d = min(f, 1.0 - f);
          vec2 w = fwidth(p);
          float lw = 0.006 * uPanelScale;
          float lx = 1.0 - smoothstep(lw, lw + w.x, d.x);
          float ly = 1.0 - smoothstep(lw, lw + w.y, d.y);
          lx *= step(0.3, hash12(cell + 0.5));
          float line = max(lx, ly);
          line *= 1.0 - smoothstep(0.06, 0.3, max(w.x, w.y));
          return vec2(line, hash12(cell));
        }

        vec3 skinPerturb(vec3 surfPos, vec3 surfNorm, vec2 dHdxy, float faceDir) {
          vec3 sx = normalize(dFdx(surfPos));
          vec3 sy = normalize(dFdy(surfPos));
          vec3 r1 = cross(sy, surfNorm);
          vec3 r2 = cross(surfNorm, sx);
          float det = dot(sx, r1) * faceDir;
          vec3 grad = sign(det) * (dHdxy.x * r1 + dHdxy.y * r2);
          return normalize(abs(det) * surfNorm - grad);
        }

        float gPanelLine;
        float gPanelId;
        float gWear;
        float gRivet;
        float gDecal;
        float gDielectric;
        `,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 P = vObjPos;
          vec3 nObj = normalize(vObjNormal);
          vec3 an = abs(nObj);
          vec3 tw = pow(an, vec3(4.0));
          tw /= (tw.x + tw.y + tw.z);
          vec2 px = panels(P.zy);
          vec2 py = panels(P.zx);
          vec2 pz = panels(P.xy);
          float grid = px.x * tw.x + py.x * tw.y + pz.x * tw.z;
          gPanelId = px.y * tw.x + py.y * tw.y + pz.y * tw.z;

          float major = 0.0;   // structural seams: hinge lines, doors, frames
          float minor = grid;  // small skin panels
          float rv = 0.0;
          float ao = 1.0;
          gDielectric = 0.0;
          float ax = abs(P.x);
          bool bottom = nObj.y < -0.35;
          bool top = nObj.y > 0.45;
          bool sideFace = an.x > 0.45;
          vec2 S = vSurf; // lifting surfaces: (span fraction, chord fraction)

          if (isPart(1.0)) {
            // Fuselage frames.
            float frames[7] = float[7](-7.05, -5.95, -1.55, 0.55, 2.45, 4.35, 6.25);
            for (int i = 0; i < 7; i++) {
              float d = P.z - frames[i];
              major = max(major, seam(d, 0.004, 0.12));
              rv = max(rv, rivets(d, atan(P.y, P.x) * 1.1, 0.055, 0.035, 0.0085));
            }
            // Radome: a slightly different dielectric material ahead of the first frame.
            gDielectric = 1.0 - smoothstep(-7.08, -7.02, P.z);
            // Longerons along the sides.
            if (sideFace) {
              major = max(major, seam(P.y - 0.2, 0.004, 0.12) * span(P.z, -5.95, 6.25));
              major = max(major, seam(P.y + 0.24, 0.004, 0.12) * span(P.z, -7.05, 6.25));
              // Access panels.
              major = max(major, seam(rrect(P.zy, vec2(-2.25, -0.28), vec2(0.34, 0.11), 0.04), 0.004, 0.12));
              major = max(major, seam(rrect(P.zy, vec2(3.55, 0.27), vec2(0.5, 0.09), 0.04), 0.004, 0.12));
              major = max(major, seam(rrect(P.zy, vec2(-0.7, 0.3), vec2(0.22, 0.08), 0.03), 0.004, 0.12));
            }
            if (bottom) {
              vec2 plan = vec2(ax, P.z);
              // Weapons bay doors (sawtooth), split down the middle.
              major = max(major, seam(sawDoor(plan, vec2(0.55, 1.15), vec2(0.4, 2.15), 3.2, 0.09), 0.004, 0.12));
              major = max(major, seam(ax - 0.55, 0.004, 0.12) * span(P.z, -0.9, 3.25));
              // Nose and main landing-gear doors.
              major = max(major, seam(sawDoor(vec2(P.x, P.z), vec2(0.0, -5.1), vec2(0.17, 0.72), 5.0, 0.07), 0.004, 0.12));
              major = max(major, seam(P.x, 0.004, 0.12) * span(P.z, -5.8, -4.4));
              major = max(major, seam(sawDoor(plan, vec2(1.28, 2.05), vec2(0.28, 0.95), 4.0, 0.08), 0.004, 0.12));
              minor *= 0.6;
            }
            if (top) major = max(major, seam(P.x, 0.004, 0.12) * span(P.z, -7.05, -5.95));
            // Wing / tail roots sit in the shade of the junction.
            ao *= mix(1.0, mix(0.74, 1.0, smoothstep(0.02, 0.32, abs(P.y - 0.03))), smoothstep(1.15, 1.4, ax));
          } else if (isPart(2.0)) {
            // Wing: leading-edge flap, flaperon, aileron, spars and ribs.
            major = max(major, seam(S.y - 0.13, 0.0012, 0.03) * span(S.x, 0.06, 0.93));
            major = max(major, seam(S.y - 0.8, 0.0012, 0.03) * span(S.x, 0.035, 0.9));
            major = max(major, seam(S.x - 0.035, 0.0012, 0.03) * span(S.y, 0.8, 1.0));
            major = max(major, seam(S.x - 0.52, 0.0012, 0.03) * span(S.y, 0.8, 1.0));
            major = max(major, seam(S.x - 0.9, 0.0012, 0.03) * span(S.y, 0.8, 1.0));
            major = max(major, seam(S.x - 0.06, 0.0012, 0.03) * span(S.y, 0.0, 0.13));
            major = max(major, seam(S.x - 0.93, 0.0012, 0.03) * span(S.y, 0.0, 0.13));
            major = max(major, seam(S.x - 0.965, 0.0012, 0.03));
            float spar1 = S.y - 0.36;
            float spar2 = S.y - 0.6;
            minor = seam(spar1, 0.0012, 0.03) * span(S.x, 0.06, 0.95);
            minor = max(minor, seam(spar2, 0.0012, 0.03) * span(S.x, 0.06, 0.95));
            minor = max(minor, seam(S.x - 0.3, 0.0012, 0.03) * span(S.y, 0.13, 0.8));
            minor = max(minor, seam(S.x - 0.72, 0.0012, 0.03) * span(S.y, 0.13, 0.8));
            rv = max(rivets(spar1, S.x, 0.012, 0.006, 0.0016), rivets(spar2, S.x, 0.012, 0.006, 0.0016)) * span(S.x, 0.06, 0.95);
            // Control surfaces are a touch darker; the wingtip is a dielectric cap.
            ao *= mix(1.0, 0.93, smoothstep(0.79, 0.81, S.y) * span(S.x, 0.035, 0.9));
            ao *= mix(0.72, 1.0, smoothstep(0.0, 0.1, S.x));
            gDielectric = smoothstep(0.96, 0.97, S.x);
          } else if (isPart(3.0)) {
            minor = seam(S.y - 0.55, 0.0012, 0.03);
            ao *= mix(0.8, 1.0, smoothstep(0.0, 0.3, S.x));
          } else if (isPart(4.0)) {
            // All-moving stabilator.
            major = seam(S.y - 0.15, 0.0012, 0.03) * span(S.x, 0.05, 0.94);
            major = max(major, seam(S.x - 0.94, 0.0012, 0.03));
            minor = seam(S.x - 0.5, 0.0012, 0.03) * span(S.y, 0.15, 1.0);
            minor = max(minor, seam(S.y - 0.55, 0.0012, 0.03) * span(S.x, 0.05, 0.94));
            ao *= mix(0.75, 1.0, smoothstep(0.0, 0.12, S.x));
            gDielectric = smoothstep(0.94, 0.95, S.x);
          } else if (isPart(5.0)) {
            // Vertical tail: rudder, tip cap, ribs.
            major = seam(S.y - 0.74, 0.0012, 0.03) * span(S.x, 0.04, 0.6);
            major = max(major, seam(S.x - 0.04, 0.0012, 0.03) * span(S.y, 0.74, 1.0));
            major = max(major, seam(S.x - 0.6, 0.0012, 0.03) * span(S.y, 0.74, 1.0));
            major = max(major, seam(S.x - 0.88, 0.0012, 0.03));
            minor = seam(S.y - 0.32, 0.0012, 0.03) * span(S.x, 0.04, 0.88);
            minor = max(minor, seam(S.x - 0.36, 0.0012, 0.03) * span(S.y, 0.0, 0.74));
            rv = rivets(S.y - 0.32, S.x, 0.016, 0.007, 0.0022) * span(S.x, 0.04, 0.88);
            ao *= mix(0.7, 1.0, smoothstep(0.0, 0.14, S.x));
            gDielectric = smoothstep(0.88, 0.89, S.x);
          } else if (isPart(6.0)) {
            // Intake trunks.
            major = max(seam(P.z + 2.75, 0.004, 0.12), seam(P.z + 0.95, 0.004, 0.12));
            major = max(major, seam(P.z - 0.95, 0.004, 0.12));
            rv = rivets(P.z + 2.75, P.y * 1.6, 0.06, 0.035, 0.0085);
            ao *= mix(0.8, 1.0, smoothstep(1.2, 1.6, ax));
          } else if (isPart(7.0)) {
            // Dorsal spine with the refuelling receptacle door.
            major = seam(rrect(P.xz, vec2(0.0, -0.85), vec2(0.15, 0.34), 0.05), 0.004, 0.12);
            for (int i = 0; i < 3; i++) {
              float z0 = 1.05 + float(i) * 2.0;
              major = max(major, seam(P.z - z0, 0.004, 0.12));
            }
            major = max(major, seam(P.x, 0.004, 0.12) * span(P.z, 1.05, 6.9));
          } else if (isPart(8.0)) {
            minor = seam(S.y - 0.5, 0.0012, 0.03);
          }

          gPanelLine = max(major, minor * (isPart(1.0) || isPart(7.0) ? 0.38 : 0.55));
          gRivet = rv;

          float grime = fbm(P.xz * vec2(1.4, 0.35) + P.y);
          float streak = vnoise(vec2(P.x * 9.0, P.z * 0.45));
          float rear = smoothstep(3.5, 8.5, P.z);
          gWear = grime;

          // Base tone, two-tone disruptive camouflage and per-panel variation.
          vec3 col = diffuseColor.rgb;
          float camoMask = smoothstep(0.47, 0.53, fbm3(P * vec3(0.2, 0.45, 0.15) + vec3(3.1, 7.7, 1.3)));
          col *= mix(vec3(1.0), vec3(1.2, 1.23, 1.3), camoMask * uCamo);
          col *= 1.0 + (gPanelId - 0.5) * 0.07;
          col = mix(col, col * vec3(0.84, 0.86, 0.9), gDielectric);

          // Stencils and insignia.
          gDecal = 0.0;
          #if DECALS > 0
            for (int i = 0; i < DECALS; i++) {
              vec4 pl = uDecalPlace[i];
              vec4 rc = uDecalRect[i];
              vec2 meta = uDecalMeta[i];
              float side = P.x < 0.0 ? -1.0 : 1.0;
              vec2 l;
              float facing;
              if (meta.y < 0.5) {
                l = vec2(side * (pl.x - P.z) / pl.z, (P.y - pl.y) / pl.w);
                facing = smoothstep(0.3, 0.5, an.x);
              } else {
                // Insignia on the upper left wing and the lower right wing.
                l = vec2((P.x - side * pl.x) / pl.z, -(P.z - pl.y) / pl.w);
                facing = step(nObj.y * P.x, 0.0) * smoothstep(0.4, 0.6, an.y);
              }
              float inside = step(abs(l.x), 1.0) * step(abs(l.y), 1.0) * facing * step(abs(vPart - meta.x), 0.5);
              vec4 d = texture2D(uDecalMap, rc.xy + clamp(l * 0.5 + 0.5, 0.0, 1.0) * rc.zw);
              float a = d.a * inside;
              col = mix(col, d.rgb, a);
              gDecal = max(gDecal, a);
            }
          #endif

          // Seams, weathering.
          col *= 1.0 - gPanelLine * uLine;
          col *= 1.0 - gRivet * 0.08;
          col *= ao;
          col *= 1.0 - uSoot * rear * (0.22 + 0.36 * streak);
          col *= 0.9 + 0.2 * grime;
          diffuseColor.rgb = col;
        }`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (gWear - 0.5) * 0.2 + gPanelLine * 0.25 + (gPanelId - 0.5) * 0.08
          + gDielectric * 0.18 - gDecal * 0.08, 0.08, 1.0);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor *= 1.0 - gDielectric * 0.7;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          // Grooves: a gentle tilt on the camera-facing side only. At grazing angles
          // screen-space derivatives of a 1-pixel line turn into sparkle, so fade out.
          float h = -gPanelLine;
          float facingV = abs(dot(normal, normalize(vViewPosition)));
          vec2 dh = clamp(vec2(dFdx(h), dFdy(h)), -0.6, 0.6) * 0.28 * uBump * smoothstep(0.2, 0.55, facingV);
          normal = skinPerturb(-vViewPosition, normal, dh, faceDirection);
        }`,
      );
  };
  mat.customProgramCacheKey = () => `skin-v2-${decalCount}`;
  return mat;
}
