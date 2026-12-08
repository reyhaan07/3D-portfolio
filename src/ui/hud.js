// HUD overlay: clock, compass, tapes, target reticle tracking the jet, readouts.

const SECTORS = ['HOME', 'ABOUT', 'SKILLS', 'PROJECTS', 'TRAINING', 'CONTACT'];
const MODES = ['CRUISE', 'FORMATION', 'HANGAR', 'MISSION', 'TRAINING', 'HOMING'];

export function createHud() {
  const q = (k) => document.querySelector(`[data-hud="${k}"]`);
  const el = {
    root: document.querySelector('.hud'),
    clock: q('clock'),
    compass: q('compass'),
    heading: q('heading'),
    altScale: q('alt-scale'),
    alt: q('alt'),
    spdScale: q('spd-scale'),
    spd: q('spd'),
    reticle: q('reticle'),
    range: q('range'),
    thr: q('thr'),
    g: q('g'),
    bank: q('bank'),
    mode: q('mode'),
    horizon: q('horizon'),
    rail: q('rail'),
    sector: q('sector'),
    alert: q('alert'),
    sweep: q('sweep'),
  };
  const cooldownEls = [...document.querySelectorAll('.dock [data-action]')];
  let lastManeuver = null;
  let alertTimer = 0;
  let hoverLock = false;
  // Latest on-screen position of the jet, for pointer lock-on.
  const jet = { x: 0, y: 0, size: 0, visible: false };

  function flashAlert(text) {
    if (!el.alert) return;
    el.alert.textContent = text;
    el.alert.classList.remove('is-on');
    void el.alert.offsetWidth;
    el.alert.classList.add('is-on');
    clearTimeout(alertTimer);
    alertTimer = setTimeout(() => el.alert.classList.remove('is-on'), 1600);
  }
  const navLinks = [...document.querySelectorAll('[data-nav]')];

  const tickClock = () => {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    el.clock.textContent = `UTC ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
  };
  tickClock();
  setInterval(tickClock, 1000);

  let lastSection = -1;
  let frame = 0;
  const reticle = { x: innerWidth / 2, y: innerHeight / 2, s: 120, drawn: 0, visible: null };
  // Writes text only when it changed: each write re-lays-out that element.
  const shown = new Map();
  const text = (node, value) => {
    const v = String(value);
    if (shown.get(node) === v) return;
    shown.set(node, v);
    node.textContent = v;
  };

  function setSection(scroll) {
    const idx = Math.round(scroll);
    el.rail.style.transform = `scaleX(${Math.min(1, scroll / (SECTORS.length - 1))})`;
    if (idx === lastSection) return;
    const first = lastSection < 0;
    lastSection = idx;
    if (!first && el.sweep) {
      el.sweep.dataset.label = `SECTOR ${String(idx + 1).padStart(2, '0')} · ${SECTORS[idx] ?? ''}`;
      el.sweep.classList.remove('is-on');
      void el.sweep.offsetWidth;
      el.sweep.classList.add('is-on');
    }
    el.sector.textContent = `SECTOR ${String(idx + 1).padStart(2, '0')} · ${SECTORS[idx] ?? ''}`;
    if (!lastManeuver) el.mode.textContent = MODES[idx] ?? 'CRUISE';
    navLinks.forEach((a) => a.classList.toggle('is-active', Number(a.dataset.nav) === idx));
    el.root.classList.toggle('is-locked', idx === 3 || hoverLock);
    el.root.classList.toggle('is-hidden-reticle', idx === 1);
  }

  function update(t) {
    setSection(t.scroll);
    jet.x = t.x;
    jet.y = t.y;
    jet.size = t.size;
    jet.visible = t.visible;
    if (t.maneuver !== lastManeuver) {
      lastManeuver = t.maneuver;
      if (t.maneuver) {
        flashAlert(t.maneuver);
        el.mode.textContent = t.maneuver;
      } else {
        el.mode.textContent = MODES[lastSection] ?? 'CRUISE';
      }
    }
    el.root.classList.toggle('is-burner', t.boost > 0.2);
    // Reticle follows every frame (smoothed); text readouts every 4th frame.
    reticle.x += (t.x - reticle.x) * 0.25;
    reticle.y += (t.y - reticle.y) * 0.25;
    reticle.s += (t.size - reticle.s) * 0.1;
    // Position moves every frame on the compositor (transform only); the box is
    // resized, which costs a layout, only when it changes by a few pixels.
    const size = Math.round(reticle.s / 4) * 4;
    if (size !== reticle.drawn) {
      reticle.drawn = size;
      el.reticle.style.width = el.reticle.style.height = `${size}px`;
      el.reticle.style.margin = '0';
    }
    el.reticle.style.transform = `translate3d(${reticle.x - size / 2}px, ${reticle.y - size / 2}px, 0)`;
    if (t.visible !== reticle.visible) {
      reticle.visible = t.visible;
      el.reticle.style.visibility = t.visible ? 'visible' : 'hidden';
    }

    el.compass.style.transform = `translateX(${-t.heading * 5}px)`;
    el.altScale.style.backgroundPositionY = `${t.altitude * 0.12}px`;
    el.spdScale.style.backgroundPositionY = `${t.speed * 0.6}px`;
    el.horizon.style.transform = `translateY(${t.pitch * 4}px) rotate(${-t.roll}deg)`;

    if (frame++ % 4) return;
    text(el.heading, String(Math.round(t.heading)).padStart(3, '0'));
    text(el.alt, (Math.max(0, Math.round(t.altitude / 10)) * 10).toLocaleString('en-US'));
    text(el.spd, Math.round(t.speed));
    text(el.range, t.scroll > 2.5 && t.scroll < 3.5 ? `LOCK ${(t.range * 0.03).toFixed(2)}NM` : `TRK ${(t.range * 0.03).toFixed(2)}NM`);
    text(el.thr, `${Math.round(t.throttle * 100)}%`);
    text(el.g, t.g.toFixed(1));
    text(el.bank, `${Math.round(t.roll)}°`);
    for (const b of cooldownEls) {
      const cd = t.cooldowns?.[b.dataset.action];
      if (cd !== undefined) b.style.setProperty('--cd', cd.toFixed(3));
    }
  }

  function setHoverLock(on) {
    hoverLock = on;
    el.root.classList.toggle('is-locked', lastSection === 3 || on);
    el.root.classList.toggle('is-hover-lock', on);
  }

  return { update, setSection, setHoverLock, flashAlert, jet };
}
