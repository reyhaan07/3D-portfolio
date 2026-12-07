import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loft, liftingSurface, clean, tag, rake, sectionAt, topAt } from './geometry.js';
import { createSkinMaterial, PART } from './panelMaterial.js';
import { createLivery, createHudTexture, createMfdTexture } from './livery.js';
import { AIRCRAFT, BRAND } from '../../config.js';

// A fifth-generation-style fighter built entirely from code: blended lofted
// fuselage with a knife-edge chine, raked caret intakes, trapezoidal wings with
// LERX and control surfaces, canted twin tails, all-moving stabilators, heat-tinted
// twin nozzles, a gold-coated glass canopy over a lit cockpit, and stores.
// Aircraft space: nose → -Z, up → +Y, right → +X. Length ≈ 16.5 units.

function tailMarkingTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);
  g.fillStyle = 'rgba(210,215,222,0.55)';
  g.font = '600 92px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(BRAND.callsign, 256, 110);
  g.fillStyle = 'rgba(210,215,222,0.35)';
  g.font = '500 30px "JetBrains Mono", monospace';
  g.fillText('AEROSPACE · DEV', 256, 186);
  g.fillRect(96, 214, 320, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function turbineTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 4, 128, 128, 128);
  grd.addColorStop(0, '#fff4e0');
  grd.addColorStop(0.18, '#ffb36b');
  grd.addColorStop(0.45, '#6b2c12');
  grd.addColorStop(1, '#0b0706');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
  g.translate(128, 128);
  g.strokeStyle = 'rgba(0,0,0,0.55)';
  g.lineWidth = 3;
  for (let i = 0; i < 28; i++) {
    g.rotate((Math.PI * 2) / 28);
    g.beginPath();
    g.moveTo(22, 0);
    g.quadraticCurveTo(70, 22, 124, 8);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildProceduralJet() {
  const group = new THREE.Group();
  group.name = 'ProceduralJet';
  const disposables = [];
  const track = (x) => (disposables.push(x), x);

  const livery = createLivery();
  track(livery.map);
  const skin = track(createSkinMaterial({ livery }));
  const darkSkin = track(createSkinMaterial({ color: 0x353b43, roughness: 0.45, lineStrength: 0.4, camo: 0.4 }));
  const edgeMat = track(new THREE.MeshStandardMaterial({ color: 0x2a2f35, metalness: 0.45, roughness: 0.5, envMapIntensity: 1.1 }));
  const titanium = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x6f6a66,
      metalness: 1,
      roughness: 0.32,
      envMapIntensity: 1.4,
      iridescence: 0.35,
      iridescenceIOR: 1.8,
      iridescenceThicknessRange: [200, 600],
    }),
  );
  const cavity = track(new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.9, metalness: 0.2, side: THREE.BackSide }));

  // ── Fuselage ────────────────────────────────────────────────────────────
  const fuselageStations = [
      { z: -8.6, w: 0.015, ht: 0.015, hb: 0.015, y: -0.02, n: 2.0, chine: 0 },
      { z: -7.6, w: 0.28, ht: 0.24, hb: 0.19, y: -0.02, n: 2.0, chine: 0.14 },
      { z: -6.3, w: 0.56, ht: 0.4, hb: 0.34, y: 0.0, n: 2.1, chine: 0.16 },
      { z: -4.8, w: 0.78, ht: 0.52, hb: 0.45, y: 0.04, n: 2.3, chine: 0.13 },
      { z: -3.2, w: 1.06, ht: 0.58, hb: 0.52, y: 0.02, n: 2.6, chine: 0.07 },
      { z: -1.4, w: 1.55, ht: 0.6, hb: 0.56, y: 0.0, n: 2.9, chine: 0 },
      { z: 0.8, w: 1.72, ht: 0.56, hb: 0.6, y: 0.0, n: 3.1 },
      { z: 3.4, w: 1.74, ht: 0.5, hb: 0.56, y: 0.0, n: 3.1 },
      { z: 5.6, w: 1.62, ht: 0.44, hb: 0.5, y: 0.0, n: 3.0 },
      { z: 7.3, w: 1.42, ht: 0.38, hb: 0.44, y: 0.0, n: 2.9 },
  ];
  const fuselage = loft(fuselageStations, { radial: 72, rings: 120, capEnd: true });

  // Dorsal spine hump behind the canopy.
  const spineStations = [
    { z: -3.6, w: 0.05, ht: 0.02, hb: 0.02, y: 0.55, n: 2 },
    { z: -2.4, w: 0.48, ht: 0.24, hb: 0.05, y: 0.56, n: 2.4 },
    { z: 1.5, w: 0.62, ht: 0.2, hb: 0.05, y: 0.52, n: 2.6 },
    { z: 5.5, w: 0.45, ht: 0.1, hb: 0.05, y: 0.42, n: 2.4 },
    { z: 7.0, w: 0.3, ht: 0.02, hb: 0.02, y: 0.36, n: 2 },
  ];
  const spine = loft(spineStations, { radial: 40, rings: 50 });
  // Height of the upper skin (fuselage or spine) at (x, z), used to seat the canopy.
  const skinTop = (x, z) => {
    let y = topAt(fuselageStations, x, z);
    if (z > -3.6 && z < 7.0 && Math.abs(x) < sectionAt(spineStations, z).w) y = Math.max(y, topAt(spineStations, x, z));
    return y;
  };

  // Caret intakes, raked in plan and side view, with a sharp lip and dark duct.
  const intakeStations = [
    { z: -3.3, w: 0.36, ht: 0.34, hb: 0.36, y: -0.14, n: 3.4 },
    { z: -1.2, w: 0.42, ht: 0.38, hb: 0.4, y: -0.14, n: 3.4 },
    { z: 1.8, w: 0.3, ht: 0.3, hb: 0.36, y: -0.12, n: 3.2 },
  ];
  const intakeRake = { zFront: -3.3, x0: 0, y0: -0.14, kx: 0.6, ky: -0.38, depth: 1.8 };
  const intakeXf = new THREE.Matrix4().makeTranslation(1.2, 0, 0).multiply(new THREE.Matrix4().makeRotationZ(-0.12));
  const mirrorX = new THREE.Matrix4().makeScale(-1, 1, 1);
  const intakeR = rake(loft(intakeStations, { radial: 36, rings: 24 }), intakeRake).applyMatrix4(intakeXf);
  const intakeL = intakeR.clone().applyMatrix4(mirrorX);
  flipWinding(intakeL);

  // Lip: a thin tube around the raked mouth.
  const ringSize = intakeR.userData.ringSize;
  const ip = intakeR.attributes.position;
  const lipPts = [];
  for (let k = 0; k < ringSize; k++) {
    if (k === ringSize / 2 - 1 || k === ringSize - 1) continue; // skip the duplicated seam points
    lipPts.push(new THREE.Vector3(ip.getX(k), ip.getY(k), ip.getZ(k)));
  }
  const lipGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(lipPts, true), 72, 0.018, 6, true);
  track(lipGeo);
  // Duct: the same section, slightly inset and seen from inside, ending in a dark wall.
  const ductStations = intakeStations.slice(0, 2).map((st) => ({ ...st, w: st.w * 0.93, ht: st.ht * 0.92, hb: st.hb * 0.92 }));
  ductStations[1] = { ...ductStations[0], ...ductStations[1], z: -2.1 };
  const ductGeo = rake(loft(ductStations, { radial: 36, rings: 10, capEnd: true }), intakeRake).applyMatrix4(intakeXf);
  track(ductGeo);
  for (const side of [-1, 1]) {
    const lip = new THREE.Mesh(lipGeo, edgeMat);
    const duct = new THREE.Mesh(ductGeo, cavity);
    if (side < 0) {
      lip.scale.x = -1;
      duct.scale.x = -1;
    }
    group.add(lip, duct);
  }

  // Wings.
  const wingDef = {
    rootLE: [1.2, 0.02, -1.6],
    rootChord: 7.2,
    tipLE: [7.05, 0.05, 3.55],
    tipChord: 1.35,
    rootThickness: 0.05,
    tipThickness: 0.035,
  };
  const wingR = liftingSurface(wingDef);
  const wingL = liftingSurface({ ...wingDef, mirror: true });

  // Leading-edge root extensions blending the chine into the wing.
  const lerxDef = {
    rootLE: [0.62, 0.0, -5.4],
    rootChord: 5.0,
    tipLE: [1.35, 0.02, -1.55],
    tipChord: 1.6,
    rootThickness: 0.03,
    tipThickness: 0.04,
    spanSegments: 6,
  };
  const lerxR = liftingSurface(lerxDef);
  const lerxL = liftingSurface({ ...lerxDef, mirror: true });

  // All-moving stabilators.
  const stabDef = {
    rootLE: [1.35, -0.02, 5.7],
    rootChord: 3.0,
    tipLE: [4.7, -0.02, 7.55],
    tipChord: 1.1,
    rootThickness: 0.045,
    tipThickness: 0.035,
    spanSegments: 8,
  };
  const stabR = liftingSurface(stabDef);
  const stabL = liftingSurface({ ...stabDef, mirror: true });

  // Canted twin vertical tails: built flat, then stood up and canted outwards.
  const tailDef = {
    rootLE: [0, 0, 3.4],
    rootChord: 3.9,
    tipLE: [3.4, 0, 6.05],
    tipChord: 1.35,
    rootThickness: 0.05,
    tipThickness: 0.035,
    spanSegments: 10,
  };
  const cant = THREE.MathUtils.degToRad(26);
  const tailMatrix = (side) =>
    new THREE.Matrix4()
      .makeTranslation(side * 1.28, 0.34, 0)
      .multiply(new THREE.Matrix4().makeRotationZ(side * -cant))
      .multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2));
  const tailR = liftingSurface(tailDef).applyMatrix4(tailMatrix(1));
  const tailL = liftingSurface({ ...tailDef, mirror: true });
  // Mirrored geometry points span along -X; rotate it the other way.
  tailL.applyMatrix4(
    new THREE.Matrix4()
      .makeTranslation(-1.28, 0.34, 0)
      .multiply(new THREE.Matrix4().makeRotationZ(cant))
      .multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2)),
  );

  // Ventral strakes.
  const ventralDef = {
    rootLE: [0, 0, 4.8],
    rootChord: 2.0,
    tipLE: [0.7, 0, 5.9],
    tipChord: 0.9,
    rootThickness: 0.05,
    tipThickness: 0.04,
    spanSegments: 3,
    chordSegments: 10,
  };
  const ventralR = liftingSurface(ventralDef).applyMatrix4(
    new THREE.Matrix4().makeTranslation(0.95, -0.5, 0).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2 - 0.35)),
  );
  const ventralL = liftingSurface({ ...ventralDef, mirror: true }).applyMatrix4(
    new THREE.Matrix4().makeTranslation(-0.95, -0.5, 0).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2 + 0.35)),
  );

  const bodyGeo = mergeGeometries(
    [
      tag(fuselage, PART.fuselage),
      tag(spine, PART.spine),
      tag(intakeR, PART.intake),
      tag(intakeL, PART.intake),
      tag(wingR, PART.wing),
      tag(wingL, PART.wing),
      tag(lerxR, PART.lerx),
      tag(lerxL, PART.lerx),
      tag(stabR, PART.stabilator),
      tag(stabL, PART.stabilator),
      tag(tailR, PART.fin),
      tag(tailL, PART.fin),
    ].map(clean),
  );
  const body = new THREE.Mesh(bodyGeo, skin);
  body.name = 'body';
  group.add(body);

  const trimGeo = mergeGeometries([tag(ventralR, PART.ventral), tag(ventralL, PART.ventral)].map(clean));
  group.add(new THREE.Mesh(trimGeo, darkSkin));

  // Nose probe.
  const probeGeo = new THREE.CylinderGeometry(0.012, 0.02, 0.9, 8);
  probeGeo.rotateX(Math.PI / 2);
  const probe = new THREE.Mesh(probeGeo, titanium);
  probe.position.set(0, -0.02, -9.0);
  group.add(probe);
  track(probeGeo);

  // ── Canopy + cockpit ───────────────────────────────────────────────────
  buildCockpit(group, track, { skinTop });

  // ── Engines ─────────────────────────────────────────────────────────────
  const nozzleOuterGeo = new THREE.CylinderGeometry(0.47, 0.6, 1.25, 48, 6, true);
  nozzleOuterGeo.rotateX(Math.PI / 2);
  const heatMetal = track(createHeatTintMetal());
  const petalMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x4a4440,
      metalness: 1,
      roughness: 0.38,
      envMapIntensity: 1.3,
      iridescence: 0.6,
      iridescenceIOR: 2.0,
      iridescenceThicknessRange: [250, 520],
    }),
  );
  const petalGeo = new THREE.BoxGeometry(0.17, 0.028, 0.62);
  const sealGeo = new THREE.BoxGeometry(0.07, 0.02, 0.58);
  const ringGeo = new THREE.TorusGeometry(0.3, 0.02, 6, 40);
  const ringGeo2 = new THREE.TorusGeometry(0.16, 0.018, 6, 32);
  const turbineGeo = new THREE.CircleGeometry(0.46, 40);
  const turbineMat = track(
    new THREE.MeshBasicMaterial({ map: track(turbineTexture()), color: new THREE.Color(1, 1, 1), toneMapped: true }),
  );
  const nozzleInnerMat = track(
    new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.6, metalness: 0.7, side: THREE.BackSide, emissive: 0xff7a2a, emissiveIntensity: 0.4 }),
  );
  const nozzles = [];
  for (const side of [-1, 1]) {
    const n = new THREE.Group();
    n.position.set(side * 0.62, -0.02, 7.75);
    const outer = new THREE.Mesh(nozzleOuterGeo, heatMetal);
    const inner = new THREE.Mesh(nozzleOuterGeo, nozzleInnerMat);
    inner.scale.setScalar(0.97);
    n.add(outer, inner);
    const petals = 18;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.position.set(Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.55);
      petal.rotation.z = a + Math.PI / 2;
      petal.rotateX(-0.12);
      const b = a + Math.PI / petals;
      const seal = new THREE.Mesh(sealGeo, nozzleInnerMat);
      seal.position.set(Math.cos(b) * 0.44, Math.sin(b) * 0.44, 0.55);
      seal.rotation.z = b + Math.PI / 2;
      seal.rotateX(-0.12);
      n.add(petal, seal);
    }
    const turbine = new THREE.Mesh(turbineGeo, turbineMat);
    turbine.position.z = -0.2;
    // Afterburner flame holders silhouetted against the glowing turbine face.
    const holder = new THREE.Mesh(ringGeo, nozzleInnerMat);
    holder.position.z = -0.08;
    const holder2 = new THREE.Mesh(ringGeo2, nozzleInnerMat);
    holder2.position.z = -0.12;
    n.add(turbine, holder, holder2);
    group.add(n);
    nozzles.push(n);
  }
  [nozzleOuterGeo, petalGeo, sealGeo, ringGeo, ringGeo2, turbineGeo].forEach(track);

  // ── Stores: pylons + missiles ──────────────────────────────────────────
  const storeMat = track(new THREE.MeshStandardMaterial({ color: 0x9ea3a8, metalness: 0.5, roughness: 0.45, envMapIntensity: 1.1 }));
  const bandMat = track(new THREE.MeshStandardMaterial({ color: 0x8a6a2a, metalness: 0.3, roughness: 0.5 }));
  const missileBody = new THREE.CylinderGeometry(0.085, 0.085, 2.6, 16);
  missileBody.rotateX(Math.PI / 2);
  const missileNose = new THREE.ConeGeometry(0.085, 0.45, 16);
  missileNose.rotateX(-Math.PI / 2);
  const finGeo = new THREE.BoxGeometry(0.34, 0.012, 0.3);
  const bandGeo = new THREE.CylinderGeometry(0.088, 0.088, 0.12, 16);
  bandGeo.rotateX(Math.PI / 2);
  const pylonGeo = new THREE.BoxGeometry(0.06, 0.26, 1.4);
  for (const side of [-1, 1]) {
    const store = new THREE.Group();
    store.position.set(side * 3.7, -0.38, 2.4);
    const pylon = new THREE.Mesh(pylonGeo, darkSkin);
    pylon.position.y = 0.18;
    const bodyM = new THREE.Mesh(missileBody, storeMat);
    const nose = new THREE.Mesh(missileNose, storeMat);
    nose.position.z = -1.52;
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.z = -0.95;
    store.add(pylon, bodyM, nose, band);
    for (let i = 0; i < 4; i++) {
      const fin = new THREE.Mesh(finGeo, storeMat);
      fin.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
      fin.position.z = 1.1;
      const fin2 = fin.clone();
      fin2.scale.setScalar(0.6);
      fin2.position.z = -0.5;
      store.add(fin, fin2);
    }
    group.add(store);
  }
  [missileBody, missileNose, finGeo, bandGeo, pylonGeo].forEach(track);

  // ── Formation "slime" light strips ─────────────────────────────────────
  const stripMat = track(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.1, 0.6) }));
  const stripGeo = new THREE.BoxGeometry(0.02, 0.05, 0.9);
  for (const side of [-1, 1]) {
    const s1 = new THREE.Mesh(stripGeo, stripMat);
    s1.position.set(side * 1.02, 0.28, -3.2);
    s1.rotation.y = side * 0.16;
    const s2 = new THREE.Mesh(stripGeo, stripMat);
    s2.position.set(side * 1.72, 0.08, 4.0);
    group.add(s1, s2);
  }
  track(stripGeo);

  // ── Wingtip navigation light lenses + blade antennas ─────────────────
  const lensGeo = track(new THREE.SphereGeometry(0.06, 12, 8));
  AIRCRAFT.wingtips.forEach(([x, y, z]) => {
    const color = x < 0 ? new THREE.Color(3, 0.25, 0.15) : new THREE.Color(0.25, 3, 0.7);
    const lens = new THREE.Mesh(lensGeo, track(new THREE.MeshBasicMaterial({ color })));
    lens.scale.set(0.7, 0.6, 1.8);
    lens.position.set(x + Math.sign(x) * 0.02, y, z);
    group.add(lens);
  });
  const bladeGeo = track(new THREE.BoxGeometry(0.014, 0.14, 0.24));
  for (const [x, y, z, flip] of [
    [0, 0.8, 0.4, 1],
    [0, -0.6, -3.0, -1],
    [0, -0.6, 4.2, -1],
  ]) {
    const blade = new THREE.Mesh(bladeGeo, edgeMat);
    blade.position.set(x, y, z);
    blade.rotation.x = 0.45 * flip;
    group.add(blade);
  }

  // ── Tail markings ───────────────────────────────────────────────────────
  const markTex = track(tailMarkingTexture());
  const markMat = track(
    new THREE.MeshStandardMaterial({ map: markTex, transparent: true, roughness: 0.5, metalness: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  const markGeo = new THREE.PlaneGeometry(1.7, 0.85);
  track(markGeo);
  for (const side of [-1, 1]) {
    // Place on the outer face of each canted tail, readable (never mirrored).
    const spanDir = new THREE.Vector3(side * Math.sin(cant), Math.cos(cant), 0);
    const normal = new THREE.Vector3(side * Math.cos(cant), -Math.sin(cant), 0);
    const xAxis = new THREE.Vector3().crossVectors(spanDir, normal);
    const m = new THREE.Mesh(markGeo, markMat);
    m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, spanDir, normal));
    m.position.set(side * 1.28, 0.34, 0).addScaledVector(spanDir, 1.3).addScaledVector(normal, 0.09);
    m.position.z = 5.85;
    group.add(m);
  }

  // Enable shadows on everything opaque.
  group.traverse((o) => {
    if (o.isMesh && !o.material.transparent) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });

  disposables.push(bodyGeo, trimGeo);

  return {
    group,
    nozzleInnerMat,
    turbineMat,
    dispose() {
      disposables.forEach((d) => d.dispose?.());
    },
  };
}

function flipWinding(geometry) {
  const idx = geometry.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    const t = idx[i + 1];
    idx[i + 1] = idx[i + 2];
    idx[i + 2] = t;
  }
  geometry.index.needsUpdate = true;
  geometry.computeVertexNormals();
}

/** Titanium nozzle shroud with the straw → bronze → blue heat bands of a hot exhaust. */
function createHeatTintMetal() {
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x6f6a66,
    metalness: 1,
    roughness: 0.34,
    envMapIntensity: 1.4,
    iridescence: 0.3,
    iridescenceIOR: 1.8,
    iridescenceThicknessRange: [200, 600],
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHeatPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeatPos = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vHeatPos;\n${NOISE_LITE}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          // 0 at the engine face, 1 at the nozzle exit.
          float t = smoothstep(-0.62, 0.62, vHeatPos.z);
          t += (hashLite(floor(atan(vHeatPos.y, vHeatPos.x) * 9.0)) - 0.5) * 0.06;
          vec3 base = diffuseColor.rgb;
          vec3 straw = vec3(0.66, 0.52, 0.3);
          vec3 bronze = vec3(0.52, 0.3, 0.26);
          vec3 violet = vec3(0.34, 0.26, 0.48);
          vec3 blue = vec3(0.24, 0.34, 0.56);
          vec3 burnt = vec3(0.17, 0.16, 0.17);
          vec3 c = mix(base, straw, smoothstep(0.25, 0.42, t));
          c = mix(c, bronze, smoothstep(0.42, 0.56, t));
          c = mix(c, violet, smoothstep(0.56, 0.68, t));
          c = mix(c, blue, smoothstep(0.68, 0.8, t));
          c = mix(c, burnt, smoothstep(0.84, 0.98, t));
          diffuseColor.rgb = c;
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'heat-tint-v1';
  return mat;
}

const NOISE_LITE = /* glsl */ `
float hashLite(float p) { p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
`;

/**
 * Teardrop canopy with a gold (indium-tin-oxide style) coating, seated on the skin,
 * with a sill, a canopy bow and a lit cockpit inside: deck, ejection seat, pilot,
 * glare shield, multi-function displays and a HUD combiner.
 */
function buildCockpit(group, track, { skinTop }) {
  const canopyStations = [
    { z: -6.95, w: 0.04, ht: 0.03, hb: 0.3, y: 0.3, n: 2.2 },
    { z: -6.2, w: 0.34, ht: 0.22, hb: 0.3, y: 0.32, n: 2.2 },
    { z: -5.2, w: 0.46, ht: 0.44, hb: 0.3, y: 0.34, n: 2.2 },
    { z: -4.2, w: 0.5, ht: 0.54, hb: 0.3, y: 0.34, n: 2.2 },
    { z: -3.2, w: 0.48, ht: 0.5, hb: 0.3, y: 0.34, n: 2.2 },
    { z: -2.2, w: 0.38, ht: 0.4, hb: 0.3, y: 0.36, n: 2.2 },
    { z: -1.5, w: 0.2, ht: 0.22, hb: 0.3, y: 0.4, n: 2.2 },
  ];
  const canopyTop = (x, z) => topAt(canopyStations, x, z);

  // Where the canopy meets the skin: for each z, the |x| at which they intersect.
  const sillX = (z) => {
    const w = sectionAt(canopyStations, z).w;
    if (canopyTop(0, z) <= skinTop(0, z)) return 0;
    let lo = 0;
    let hi = w;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (canopyTop(mid, z) > skinTop(mid, z)) lo = mid;
      else hi = mid;
    }
    return lo;
  };

  // Glass.
  const glass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x120e08,
      metalness: 0,
      roughness: 0.04,
      transparent: true,
      opacity: 0.42,
      premultipliedAlpha: true,
      depthWrite: false,
      envMapIntensity: 2.4,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      ior: 1.7,
      specularIntensity: 1,
      specularColor: new THREE.Color(1.0, 0.76, 0.4),
      iridescence: 0.55,
      iridescenceIOR: 1.45,
      iridescenceThicknessRange: [180, 420],
    }),
  );
  glass.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <opaque_fragment>',
        `{
          // Reflections stay at full strength; only the glass's own tint is see-through,
          // and the glass turns mirror-like at grazing angles.
          float fres = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), 3.0);
          float a = mix(diffuseColor.a, 0.94, fres);
          gl_FragColor = vec4(outgoingLight - totalDiffuse * (1.0 - a), a);
        }`,
      )
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  glass.customProgramCacheKey = () => 'canopy-glass-v1';
  const canopyGeo = track(loft(canopyStations, { radial: 56, rings: 64 }));
  const canopy = new THREE.Mesh(canopyGeo, glass);
  canopy.name = 'canopy';
  canopy.renderOrder = 2;
  group.add(canopy);

  const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x23272c, metalness: 0.6, roughness: 0.45, envMapIntensity: 1.2 }));

  // Sill: follows the canopy / skin intersection on both sides.
  const sillPts = [];
  for (let i = 0; i <= 60; i++) {
    const z = THREE.MathUtils.lerp(-6.85, -2.0, i / 60);
    const x = sillX(z);
    if (x > 0.01) sillPts.push(new THREE.Vector3(x, skinTop(x, z) + 0.006, z));
  }
  if (sillPts.length > 3) {
    const sillGeo = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(sillPts), 80, 0.014, 6, false));
    for (const side of [-1, 1]) {
      const sill = new THREE.Mesh(sillGeo, frameMat);
      sill.scale.x = side;
      group.add(sill);
    }
  }

  // Canopy bow between windscreen and canopy.
  {
    const z = -5.6;
    const { w, ht, y, n } = sectionAt(canopyStations, z);
    const e = 2 / n;
    const pts = [];
    for (let i = 0; i <= 40; i++) {
      const th = (i / 40) * Math.PI;
      const px = 1.003 * w * Math.sign(Math.cos(th)) * Math.abs(Math.cos(th)) ** e;
      const py = y + 1.003 * ht * Math.sin(th) ** e;
      if (py > skinTop(px, z) - 0.01) pts.push(new THREE.Vector3(px, py, z));
    }
    if (pts.length > 3) {
      const bowGeo = track(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.016, 6, false));
      group.add(new THREE.Mesh(bowGeo, frameMat));
    }
  }

  // Cockpit deck: a dark surface hugging the skin inside the canopy footprint.
  {
    const zs = -6.55;
    const ze = -2.7;
    const nz = 28;
    const nx = 10;
    const pos = [];
    const idx = [];
    for (let i = 0; i <= nz; i++) {
      const z = THREE.MathUtils.lerp(zs, ze, i / nz);
      const hw = sillX(z) * 0.97;
      for (let j = 0; j <= nx; j++) {
        const x = THREE.MathUtils.lerp(-hw, hw, j / nx);
        pos.push(x, skinTop(x, z) + 0.008, z);
      }
    }
    for (let i = 0; i < nz; i++) {
      for (let j = 0; j < nx; j++) {
        const a = i * (nx + 1) + j;
        const b = a + 1;
        const c = a + nx + 1;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    deckGeo.setIndex(idx);
    deckGeo.computeVertexNormals();
    track(deckGeo);
    const deckMat = track(new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.85, metalness: 0.2 }));
    group.add(new THREE.Mesh(deckGeo, deckMat));
  }

  const interior = track(new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.7, metalness: 0.3 }));
  const suit = track(new THREE.MeshStandardMaterial({ color: 0x3b4034, roughness: 0.85, metalness: 0.0 }));
  const helmetMat = track(new THREE.MeshPhysicalMaterial({ color: 0x8b9097, roughness: 0.35, metalness: 0.1, clearcoat: 0.8, clearcoatRoughness: 0.2 }));
  const visorMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x2a1c08, metalness: 1, roughness: 0.08, iridescence: 0.6, iridescenceIOR: 1.6, envMapIntensity: 2 }),
  );

  const seatZ = -3.95;
  const deckY = skinTop(0, seatZ);

  // Ejection seat: headrest and back.
  const headrestGeo = track(new THREE.BoxGeometry(0.2, 0.16, 0.07));
  const headrest = new THREE.Mesh(headrestGeo, interior);
  headrest.position.set(0, deckY + 0.16, seatZ + 0.06);
  headrest.rotation.x = -0.25;
  group.add(headrest);

  // Pilot: shoulders, helmet and gold visor.
  const shouldersGeo = track(new THREE.CapsuleGeometry(0.06, 0.2, 4, 10));
  const shoulders = new THREE.Mesh(shouldersGeo, suit);
  shoulders.rotation.z = Math.PI / 2;
  shoulders.position.set(0, deckY + 0.04, seatZ - 0.08);
  group.add(shoulders);
  const helmetGeo = track(new THREE.SphereGeometry(0.075, 20, 14));
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.scale.set(0.95, 1.05, 1.08);
  helmet.position.set(0, deckY + 0.17, seatZ - 0.1);
  group.add(helmet);
  const visorGeo = track(new THREE.SphereGeometry(0.078, 20, 10, Math.PI * 1.12, Math.PI * 0.76, Math.PI * 0.32, Math.PI * 0.3));
  const visor = new THREE.Mesh(visorGeo, visorMat);
  visor.scale.copy(helmet.scale);
  visor.position.copy(helmet.position);
  group.add(visor);

  // Glare shield with the HUD on top and the displays below.
  const shieldZ = -5.42;
  const shieldY = skinTop(0, shieldZ);
  const shieldGeo = track(new THREE.BoxGeometry(0.42, 0.1, 0.36));
  const shield = new THREE.Mesh(shieldGeo, interior);
  shield.position.set(0, shieldY + 0.04, shieldZ);
  group.add(shield);

  const mfdTex = track(createMfdTexture());
  const mfdMat = track(new THREE.MeshBasicMaterial({ map: mfdTex, color: new THREE.Color(1.6, 1.6, 1.6) }));
  const mfdGeo = track(new THREE.PlaneGeometry(0.4, 0.1));
  const mfd = new THREE.Mesh(mfdGeo, mfdMat);
  mfd.position.set(0, shieldY + 0.035, shieldZ + 0.185);
  mfd.rotation.x = -0.35;
  group.add(mfd);

  const hudTex = track(createHudTexture());
  const hudMat = track(
    new THREE.MeshBasicMaterial({
      map: hudTex,
      color: new THREE.Color(0.5, 1.8, 0.9),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const hudGeo = track(new THREE.PlaneGeometry(0.13, 0.13));
  const hud = new THREE.Mesh(hudGeo, hudMat);
  hud.position.set(0, shieldY + 0.15, shieldZ + 0.12);
  hud.rotation.x = -0.3;
  hud.renderOrder = 1;
  group.add(hud);

  return { canopy, hud };
}
