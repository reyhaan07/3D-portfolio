// Interaction layer: fly the jet (pointer, WASD, manoeuvre keys and the control
// dock), the HUD cursor, radar pings, and page micro-interactions (card tilt,
// spotlight panels, magnetic buttons, typed text, staggered lists).

const INTERACTIVE = 'a, button, input, textarea, select, label, [role="button"]';
// Anything that is content rather than open sky.
const CONTENT = `${INTERACTIVE}, .panel, .mission, .missions-head, .hero__status, .hero__title, .hero__role, .hero__tagline, .hero__actions, .topbar, .dock, .footer`;

export function createInteractions({ getExperience, hud, audio, reduced, rescramble }) {
  const body = document.body;
  const finePointer = matchMedia('(pointer: fine)').matches;
  const exp = () => getExperience();

  // ── Steering ──────────────────────────────────────────────────────────
  const keys = new Set();
  const pointer = { x: 0, y: 0, nx: 0, ny: 0, inside: false };
  let dragging = false;
  let down = null;

  function applySteer() {
    const e = exp();
    if (!e) return;
    if (keys.size) {
      const x = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0);
      const y = (keys.has('s') ? 1 : 0) - (keys.has('w') ? 1 : 0);
      e.setSteer(x, y);
    } else if (dragging) {
      e.setSteer(pointer.nx * 1.15, pointer.ny * 1.15);
    } else if (finePointer && pointer.inside && !reduced) {
      e.setSteer(pointer.nx * 0.3, pointer.ny * 0.3);
    } else {
      e.setSteer(0, 0);
    }
  }

  // ── Manoeuvres ────────────────────────────────────────────────────────
  const dock = document.querySelector('.dock');
  const dockButtons = new Map([...document.querySelectorAll('[data-action]')].map((b) => [b.dataset.action, b]));

  function maneuver(name) {
    const e = exp();
    if (!e) return false;
    const ok = e.maneuver(name);
    const btn = dockButtons.get(name);
    if (btn) {
      btn.classList.remove('is-firing');
      void btn.offsetWidth; // restart the animation
      if (ok) btn.classList.add('is-firing');
    }
    return ok;
  }

  async function toggleAudio() {
    const on = await audio.toggle();
    const btn = dockButtons.get('audio');
    btn?.setAttribute('aria-pressed', String(on));
    btn?.classList.toggle('is-on', on);
  }

  dock?.addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'audio') toggleAudio();
    else maneuver(btn.dataset.action);
  });

  const typing = (el) => el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  addEventListener('keydown', (ev) => {
    if (ev.ctrlKey || ev.metaKey || ev.altKey || typing(ev.target)) return;
    const k = ev.key.toLowerCase();
    if ('wasd'.includes(k) && k.length === 1) {
      keys.add(k);
      applySteer();
      return;
    }
    if (ev.repeat) return;
    if (k === 'r') maneuver('roll');
    else if (k === 'b') maneuver('boost');
    else if (k === 'f') maneuver('flares');
    else if (k === 'm') toggleAudio();
  });
  addEventListener('keyup', (ev) => {
    keys.delete(ev.key.toLowerCase());
    applySteer();
  });
  addEventListener('blur', () => {
    keys.clear();
    dragging = false;
    applySteer();
  });

  // ── Pointer: hover steering, drag to steer, click the sky ─────────────
  const isSky = (el) => el instanceof Element && !el.closest(CONTENT);
  let lockOn = false;

  function jetUnderPointer() {
    const j = hud.jet;
    if (!j || !j.visible) return false;
    const r = Math.max(46, j.size * 0.5);
    return Math.hypot(pointer.x - j.x, pointer.y - j.y) < r;
  }

  addEventListener(
    'pointermove',
    (ev) => {
      pointer.x = ev.clientX;
      pointer.y = ev.clientY;
      pointer.nx = (ev.clientX / innerWidth) * 2 - 1;
      pointer.ny = (ev.clientY / innerHeight) * 2 - 1;
      pointer.inside = true;
      if (ev.pointerType !== 'touch') {
        exp()?.setPointer(pointer.nx, pointer.ny);
        applySteer();
      }
    },
    { passive: true },
  );
  document.addEventListener('pointerleave', () => {
    pointer.inside = false;
    applySteer();
  });

  addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 || !exp() || !isSky(ev.target)) return;
    down = { x: ev.clientX, y: ev.clientY, t: performance.now(), type: ev.pointerType };
    if (ev.pointerType === 'mouse') {
      dragging = true;
      body.classList.add('is-steering');
      applySteer();
    }
  });
  const release = (ev) => {
    if (dragging) {
      dragging = false;
      body.classList.remove('is-steering');
      applySteer();
    }
    if (!down || ev.type === 'pointercancel') {
      down = null;
      return;
    }
    const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
    const quick = performance.now() - down.t < 320;
    down = null;
    if (moved > 8 || !quick) return;
    // A tap on the jet fires flares; a tap on open sky rolls.
    const onJet = jetUnderPointer();
    const name = onJet ? 'flares' : 'roll';
    if (maneuver(name)) ping(ev.clientX, ev.clientY, onJet ? 'FLARES' : 'ROLL');
    else ping(ev.clientX, ev.clientY, 'STANDBY', true);
  };
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);

  // ── Radar ping at the click point ─────────────────────────────────────
  function ping(x, y, label, dim = false) {
    if (reduced) return;
    const el = document.createElement('div');
    el.className = `ping${dim ? ' ping--dim' : ''}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.innerHTML = `<i></i><i></i><i></i><span>${label}</span>`;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1100);
  }

  // ── HUD cursor ────────────────────────────────────────────────────────
  const cursor = document.querySelector('.cursor');
  if (cursor && finePointer && !reduced) {
    const ring = cursor.querySelector('.cursor__ring');
    const dot = cursor.querySelector('.cursor__dot');
    const label = cursor.querySelector('.cursor__label');
    body.classList.add('has-cursor');
    const pos = { x: innerWidth / 2, y: innerHeight / 2 };
    let state = '';
    let shown = false;
    const tick = () => {
      requestAnimationFrame(tick);
      if (!pointer.inside) {
        if (shown) cursor.classList.remove('is-visible');
        shown = false;
        return;
      }
      if (!shown) {
        cursor.classList.add('is-visible');
        pos.x = pointer.x;
        pos.y = pointer.y;
        shown = true;
      }
      pos.x += (pointer.x - pos.x) * 0.22;
      pos.y += (pointer.y - pos.y) * 0.22;
      dot.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;
      ring.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
      label.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
      cursor.classList.toggle('is-flip', pos.x > innerWidth - 240);

      const target = document.elementFromPoint(pointer.x, pointer.y);
      let next = 'text';
      if (target?.closest(INTERACTIVE)) next = 'link';
      else if (exp() && isSky(target)) next = jetUnderPointer() ? 'lock' : 'sky';
      if (dragging) next = 'steer';
      if (next !== state) {
        state = next;
        cursor.dataset.state = state;
        label.textContent =
          state === 'lock' ? 'LOCKED · CLICK FOR FLARES' : state === 'sky' ? 'CLICK · ROLL   DRAG · STEER' : state === 'steer' ? 'STEERING' : '';
      }
      const locked = state === 'lock';
      if (locked !== lockOn) {
        lockOn = locked;
        hud.setHoverLock(locked);
      }
    };
    tick();
  }

  // ── Card tilt + glare, panel spotlight, magnetic buttons ──────────────
  if (finePointer && !reduced) {
    document.querySelectorAll('[data-tilt]').forEach((el) => {
      el.addEventListener('pointermove', (ev) => {
        const r = el.getBoundingClientRect();
        const px = (ev.clientX - r.left) / r.width;
        const py = (ev.clientY - r.top) / r.height;
        el.style.setProperty('--mx', `${px * 100}%`);
        el.style.setProperty('--my', `${py * 100}%`);
        el.style.setProperty('--rx', `${(0.5 - py) * 9}deg`);
        el.style.setProperty('--ry', `${(px - 0.5) * 11}deg`);
        el.classList.add('is-tilting');
      });
      el.addEventListener('pointerleave', () => {
        el.classList.remove('is-tilting');
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');
      });
    });
    document.querySelectorAll('.panel').forEach((el) => {
      el.addEventListener('pointermove', (ev) => {
        const r = el.getBoundingClientRect();
        el.style.setProperty('--mx', `${ev.clientX - r.left}px`);
        el.style.setProperty('--my', `${ev.clientY - r.top}px`);
      });
    });
    document.querySelectorAll('.btn, .dock__btn').forEach((el) => {
      el.addEventListener('pointermove', (ev) => {
        const r = el.getBoundingClientRect();
        const dx = ev.clientX - (r.left + r.width / 2);
        const dy = ev.clientY - (r.top + r.height / 2);
        el.style.translate = `${dx * 0.18}px ${dy * 0.28}px`;
      });
      el.addEventListener('pointerleave', () => {
        el.style.translate = '';
      });
    });
    document.querySelectorAll('[data-scramble]').forEach((el) => el.addEventListener('pointerenter', () => rescramble(el)));
  }

  // Stagger indices for list entrance animations.
  document.querySelectorAll('.chips, .timeline, .specs, .comms').forEach((list) => {
    [...list.children].forEach((li, i) => li.style.setProperty('--i', i));
  });

  // ── Typed text ────────────────────────────────────────────────────────
  function typeText(el) {
    if (el.dataset.typed) return;
    el.dataset.typed = '1';
    const text = el.textContent;
    if (reduced) return;
    el.setAttribute('aria-label', text);
    el.textContent = '';
    const out = document.createElement('span');
    out.setAttribute('aria-hidden', 'true');
    const caret = document.createElement('i');
    caret.className = 'caret';
    el.append(out, caret);
    let i = 0;
    const step = () => {
      out.textContent = text.slice(0, ++i);
      if (i < text.length) setTimeout(step, text[i - 1] === '.' ? 260 : 42);
      else setTimeout(() => caret.classList.add('caret--done'), 1600);
    };
    setTimeout(step, 450);
  }

  return {
    onReveal(el) {
      const typed = el.matches('[data-type]') ? [el] : el.querySelectorAll('[data-type]');
      typed.forEach(typeText);
    },
  };
}
