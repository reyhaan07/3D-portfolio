import * as THREE from 'three';
import { BRAND } from '../../config.js';

// Canvas-drawn livery: low-visibility stencils and insignia projected onto the
// skin by the skin shader, plus the cockpit HUD and display textures.
// Everything is generated at runtime; nothing is downloaded.

const LOW_VIS = 'rgba(34,38,44,0.92)';
const LOW_VIS_LIGHT = 'rgba(128,136,146,0.78)';
const W = 1024;
const H = 512;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function texture(c, { mipmaps = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (!mipmaps) {
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
  }
  return t;
}

const FONT_COND = '"Barlow Condensed", "Arial Narrow", sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, monospace';

// Atlas slots, in pixels: [x, y, w, h].
const SLOTS = {
  number: [0, 0, 256, 128],
  emblem: [256, 0, 256, 256],
  rescue: [512, 0, 512, 128],
  warning: [0, 128, 128, 128],
  serial: [512, 128, 512, 128],
  intake: [0, 256, 512, 128],
};

function drawAtlas() {
  const c = canvas(W, H);
  const g = c.getContext('2d');
  g.clearRect(0, 0, W, H);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  // Nose number.
  {
    const [x, y, w, h] = SLOTS.number;
    g.font = `600 112px ${FONT_COND}`;
    g.fillStyle = LOW_VIS;
    g.fillText(BRAND.callsign.replace(/\D/g, '').padStart(2, '0') || '01', x + w / 2, y + h / 2 + 6);
  }

  // Insignia: a winged chevron inside a ring (an original design, symmetric so it
  // reads the same from above and below).
  {
    const [x, y, w] = SLOTS.emblem;
    const cx = x + w / 2;
    const cy = y + w / 2;
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = LOW_VIS;
    g.fillStyle = LOW_VIS;
    g.lineWidth = 10;
    g.beginPath();
    g.arc(0, 0, 104, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = 3;
    g.beginPath();
    g.arc(0, 0, 88, 0, Math.PI * 2);
    g.stroke();
    // Wings.
    g.beginPath();
    g.moveTo(-122, 14);
    g.lineTo(-24, -6);
    g.lineTo(-24, 14);
    g.lineTo(-96, 30);
    g.closePath();
    g.moveTo(122, 14);
    g.lineTo(24, -6);
    g.lineTo(24, 14);
    g.lineTo(96, 30);
    g.closePath();
    g.fill();
    // Chevron.
    g.beginPath();
    g.moveTo(0, -72);
    g.lineTo(44, 40);
    g.lineTo(0, 16);
    g.lineTo(-44, 40);
    g.closePath();
    g.fill();
    g.restore();
  }

  // Canopy rescue arrow.
  {
    const [x, y, w, h] = SLOTS.rescue;
    const mid = y + h / 2;
    g.strokeStyle = 'rgba(176,132,58,0.85)';
    g.fillStyle = 'rgba(176,132,58,0.85)';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(x + 24, mid);
    g.lineTo(x + w - 70, mid);
    g.stroke();
    g.beginPath();
    g.moveTo(x + w - 24, mid);
    g.lineTo(x + w - 74, mid - 26);
    g.lineTo(x + w - 74, mid + 26);
    g.closePath();
    g.fill();
    g.font = `600 44px ${FONT_COND}`;
    g.fillText('RESCUE', x + w / 2 - 30, mid - 32);
    g.font = `500 22px ${FONT_MONO}`;
    g.fillText('PULL HANDLE · CANOPY JETTISON', x + w / 2 - 20, mid + 34);
  }

  // Ejection seat warning triangle.
  {
    const [x, y, w] = SLOTS.warning;
    const cx = x + w / 2;
    g.fillStyle = 'rgba(150,46,36,0.9)';
    g.beginPath();
    g.moveTo(cx, y + 10);
    g.lineTo(x + w - 8, y + w - 14);
    g.lineTo(x + 8, y + w - 14);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(214,206,190,0.9)';
    g.beginPath();
    g.moveTo(cx, y + 34);
    g.lineTo(x + w - 30, y + w - 26);
    g.lineTo(x + 30, y + w - 26);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(40,30,28,0.95)';
    g.font = `700 54px ${FONT_COND}`;
    g.fillText('!', cx, y + w * 0.62);
  }

  // Serial / data block.
  {
    const [x, y, w, h] = SLOTS.serial;
    g.fillStyle = LOW_VIS;
    g.font = `600 58px ${FONT_COND}`;
    g.fillText(`${BRAND.callsign} · 26-0001`, x + w / 2, y + h / 2 - 12);
    g.font = `500 22px ${FONT_MONO}`;
    g.fillText('AEROSPACE · DEV · FLIGHT TEST', x + w / 2, y + h / 2 + 34);
  }

  // Intake danger chevron.
  {
    const [x, y, w, h] = SLOTS.intake;
    const mid = y + h / 2;
    g.fillStyle = LOW_VIS_LIGHT;
    for (let i = 0; i < 3; i++) {
      const ox = x + 26 + i * 40;
      g.beginPath();
      g.moveTo(ox, mid - 34);
      g.lineTo(ox + 22, mid - 34);
      g.lineTo(ox + 48, mid);
      g.lineTo(ox + 22, mid + 34);
      g.lineTo(ox, mid + 34);
      g.lineTo(ox + 26, mid);
      g.closePath();
      g.fill();
    }
    g.font = `600 50px ${FONT_COND}`;
    g.textAlign = 'left';
    g.fillText('DANGER · INTAKE', x + 168, mid + 4);
    g.textAlign = 'center';
  }
  return c;
}

const rectUV = ([x, y, w, h]) => new THREE.Vector4(x / W, 1 - (y + h) / H, w / W, h / H);

/**
 * Builds the decal atlas and placements for the skin shader.
 * place: (centre a, centre b, half width, half height) in aircraft space.
 * meta:  (part id, projection: 0 = side along X, 1 = plan view for insignia).
 */
export function createLivery() {
  const map = texture(drawAtlas());
  const decals = [
    // Fuselage (part 1), side projection: centre z, centre y, half width (z), half height (y).
    { slot: 'number', place: [-6.65, 0.12, 0.26, 0.13], part: 1, axis: 0 },
    { slot: 'rescue', place: [-5.05, 0.3, 0.44, 0.11], part: 1, axis: 0 },
    { slot: 'warning', place: [-3.55, 0.12, 0.085, 0.085], part: 1, axis: 0 },
    { slot: 'serial', place: [5.15, -0.24, 0.42, 0.105], part: 1, axis: 0 },
    // Intake trunks (part 6).
    { slot: 'emblem', place: [-0.35, -0.13, 0.27, 0.27], part: 6, axis: 0 },
    { slot: 'intake', place: [-2.45, -0.1, 0.32, 0.08], part: 6, axis: 0 },
    // Wings (part 2), plan view: centre |x|, centre z, half width, half height.
    { slot: 'emblem', place: [4.35, 2.55, 0.62, 0.62], part: 2, axis: 1 },
  ];
  return {
    map,
    count: decals.length,
    place: decals.map((d) => new THREE.Vector4(...d.place)),
    rect: decals.map((d) => rectUV(SLOTS[d.slot])),
    meta: decals.map((d) => new THREE.Vector2(d.part, d.axis)),
  };
}

/** Green HUD symbology for the combiner glass. */
export function createHudTexture() {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  g.strokeStyle = 'rgba(160,255,190,1)';
  g.fillStyle = 'rgba(160,255,190,1)';
  g.lineWidth = 3;
  g.beginPath();
  g.arc(128, 128, 34, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(128, 128, 4, 0, Math.PI * 2);
  g.fill();
  // Flight path marker wings.
  g.beginPath();
  g.moveTo(80, 128);
  g.lineTo(100, 128);
  g.moveTo(156, 128);
  g.lineTo(176, 128);
  g.moveTo(128, 104);
  g.lineTo(128, 94);
  g.stroke();
  // Pitch ladder.
  g.lineWidth = 2;
  for (const dy of [-70, -40, 40, 70]) {
    g.setLineDash(dy > 0 ? [8, 6] : []);
    g.beginPath();
    g.moveTo(46, 128 + dy);
    g.lineTo(98, 128 + dy);
    g.moveTo(158, 128 + dy);
    g.lineTo(210, 128 + dy);
    g.stroke();
  }
  g.setLineDash([]);
  g.font = `500 18px ${FONT_MONO}`;
  g.fillText('474', 20, 40);
  g.fillText('31100', 190, 40);
  g.strokeRect(14, 26, 46, 24);
  g.strokeRect(184, 26, 64, 24);
  return texture(c);
}

/** Three multi-function displays for the instrument panel. */
export function createMfdTexture() {
  const c = canvas(512, 128);
  const g = c.getContext('2d');
  g.fillStyle = '#05070a';
  g.fillRect(0, 0, 512, 128);
  const screens = [
    [16, 14, 150, 100],
    [181, 10, 150, 108],
    [346, 14, 150, 100],
  ];
  screens.forEach(([x, y, w, h], i) => {
    g.fillStyle = '#0a1410';
    g.fillRect(x, y, w, h);
    g.strokeStyle = i === 1 ? 'rgba(255,190,90,0.9)' : 'rgba(120,255,170,0.9)';
    g.lineWidth = 2;
    if (i === 1) {
      // Radar sweep.
      g.beginPath();
      g.arc(x + w / 2, y + h - 6, h - 16, Math.PI * 1.15, Math.PI * 1.85);
      g.stroke();
      g.beginPath();
      g.moveTo(x + w / 2, y + h - 6);
      g.lineTo(x + w / 2 + 40, y + 20);
      g.stroke();
      g.fillStyle = 'rgba(255,190,90,0.9)';
      g.fillRect(x + 40, y + 40, 6, 6);
      g.fillRect(x + 96, y + 30, 6, 6);
    } else {
      // Horizon / engine bars.
      for (let k = 0; k < 4; k++) {
        const bh = 20 + ((k * 37 + i * 23) % 60);
        g.strokeRect(x + 18 + k * 32, y + h - 12 - bh, 18, bh);
      }
      g.beginPath();
      g.moveTo(x + 10, y + 20);
      g.lineTo(x + w - 10, y + 26);
      g.stroke();
    }
  });
  return texture(c);
}
