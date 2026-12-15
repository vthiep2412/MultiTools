const SVG_NS = 'http://www.w3.org/2000/svg';
const REQUIRED_CLICKS = 5;
const CLICK_WINDOW_MS = 650;
const AUTO_RETURN_MS = 30000;

const TOOL_SPECS = [
  {
    id: 'wrench',
    label: 'Return wrench',
    transform: 'rotate(-40 256 256)',
    shapes: [
      {
        tag: 'path',
        attrs: {
          d: 'M 238 162 L 238 156 C 216 149 206 132 209 109 C 211 96 218 87 227 84 C 232 82 238 86 238 92 L 238 122 C 238 131 245 137 256 137 C 267 137 274 131 274 122 L 274 92 C 274 86 280 82 285 84 C 294 87 301 96 303 109 C 306 132 296 149 274 156 L 274 162 Z'
        }
      },
      { tag: 'rect', attrs: { x: '238', y: '152', width: '36', height: '212' } },
      {
        tag: 'path',
        attrs: {
          'fill-rule': 'evenodd',
          d: 'M 256 354 A 38 38 0 1 0 256 430 A 38 38 0 1 0 256 354 Z M 256 376 A 16 16 0 1 1 256 408 A 16 16 0 1 1 256 376 Z'
        }
      }
    ]
  },
  {
    id: 'crowbar',
    label: 'Return crowbar',
    transform: 'rotate(40 256 256)',
    shapes: [
      {
        tag: 'path',
        attrs: {
          d: 'M 206 412 L 226 424 C 242 408 272 388 272 360 L 272 154 C 272 132 278 122 287 122 C 296 122 302 134 305 156 L 315 140 L 328 154 C 323 112 307 86 283 86 C 256 86 240 112 240 156 L 240 356 C 240 378 227 395 206 412 Z'
        }
      }
    ]
  },
  {
    id: 'screwdriver',
    label: 'Return screwdriver',
    transform: null,
    shapes: [
      {
        tag: 'path',
        attrs: {
          d: 'M 243 82 H 269 C 271 82 273 84 273 86 L 275 106 L 266 126 V 252 H 246 V 126 L 237 106 L 239 86 C 239 84 241 82 243 82 Z'
        }
      },
      { tag: 'rect', attrs: { x: '234', y: '250', width: '44', height: '16', rx: '8' } },
      {
        tag: 'path',
        attrs: {
          'fill-rule': 'evenodd',
          d: 'M 234 268 H 278 L 290 296 L 285 348 L 290 394 C 292 416 278 430 256 430 C 234 430 220 416 222 394 L 227 348 L 222 296 Z M 243 300 C 240.8 300 239 301.8 239 304 V 394 C 239 396.2 240.8 398 243 398 C 245.2 398 247 396.2 247 394 V 304 C 247 301.8 245.2 300 243 300 Z M 269 300 C 266.8 300 265 301.8 265 304 V 394 C 265 396.2 266.8 398 269 398 C 271.2 398 273 396.2 273 394 V 304 C 273 301.8 271.2 300 269 300 Z'
        }
      }
    ]
  }
];

function createToolSvg(spec) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 512 512');
  svg.setAttribute('width', '84');
  svg.setAttribute('height', '84');
  svg.setAttribute('aria-hidden', 'true');

  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('fill', '#FFFFFF');
  if (spec.transform) g.setAttribute('transform', spec.transform);

  for (const shape of spec.shapes) {
    const el = document.createElementNS(SVG_NS, shape.tag);
    for (const [k, v] of Object.entries(shape.attrs)) {
      el.setAttribute(k, v);
    }
    g.appendChild(el);
  }
  svg.appendChild(g);
  return svg;
}

function pickScatterTargets(count, originX, originY) {
  const pad = 64;
  const minX = pad;
  const maxX = Math.max(pad + 40, window.innerWidth - pad);
  const minY = pad;
  const maxY = Math.max(pad + 40, window.innerHeight - pad);
  const targets = [];

  for (let i = 0; i < count; i++) {
    let best = null;
    for (let attempt = 0; attempt < 30; attempt++) {
      const x = minX + Math.random() * (maxX - minX);
      const y = minY + Math.random() * (maxY - minY);
      const distFromIcon = Math.hypot(x - originX, y - originY);
      const tooCloseToIcon = distFromIcon < 120;
      const tooCloseToPeer = targets.some((t) => Math.hypot(x - t.x, y - t.y) < 96);
      best = { x, y, rot: (Math.random() - 0.5) * 420 };
      if (!tooCloseToIcon && !tooCloseToPeer) break;
    }
    targets.push(best);
  }
  return targets;
}

export function initAboutEasterEgg({ iconBtn, aboutTab }) {
  if (!iconBtn) return;

  const layers = {
    wrench: iconBtn.querySelector('[data-ee-tool="wrench"]'),
    crowbar: iconBtn.querySelector('[data-ee-tool="crowbar"]'),
    screwdriver: iconBtn.querySelector('[data-ee-tool="screwdriver"]')
  };
  const backGroup = iconBtn.querySelector('[data-ee-back-group]');

  let clickCount = 0;
  let lastClickAt = 0;
  let exploded = false;
  let autoReturnTimer = null;
  const activePieces = new Map();

  function syncMasks() {
    const hasCrowbar = !activePieces.has('crowbar');
    const hasScrewdriver = !activePieces.has('screwdriver');
    if (layers.wrench) {
      if (hasCrowbar) layers.wrench.setAttribute('mask', 'url(#ee-mask-behind-crowbar)');
      else layers.wrench.removeAttribute('mask');
    }
    if (backGroup) {
      if (hasScrewdriver) backGroup.setAttribute('mask', 'url(#ee-mask-behind-screwdriver)');
      else backGroup.removeAttribute('mask');
    }
  }

  function clearAutoTimer() {
    if (autoReturnTimer) {
      clearTimeout(autoReturnTimer);
      autoReturnTimer = null;
    }
  }

  function finishReturn(id, btn) {
    btn.remove();
    activePieces.delete(id);
    if (layers[id]) layers[id].style.opacity = '1';
    syncMasks();
    if (activePieces.size === 0) {
      exploded = false;
      clearAutoTimer();
      iconBtn.classList.remove('is-exploded');
    }
  }

  function returnPiece(id, immediate = false) {
    const entry = activePieces.get(id);
    if (!entry || entry.returning) return;
    entry.returning = true;

    const { btn } = entry;
    if (immediate || (aboutTab && aboutTab.hidden)) {
      finishReturn(id, btn);
      return;
    }

    const rect = iconBtn.getBoundingClientRect();
    const destX = rect.left + rect.width / 2;
    const destY = rect.top + rect.height / 2;
    const dx = destX - entry.originX;
    const dy = destY - entry.originY;

    btn.classList.add('is-returning');
    btn.style.transform = `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0) rotate(0deg) scale(1)`;

    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      finishReturn(id, btn);
    };
    btn.addEventListener('transitionend', done, { once: true });
    setTimeout(done, 480);
  }

  function returnAllRemaining() {
    for (const id of Array.from(activePieces.keys())) {
      returnPiece(id, false);
    }
  }

  function spawnBlueBoom(originX, originY) {
    const burst = document.createElement('div');
    burst.className = 'about-boom-layer';
    burst.style.left = `${originX}px`;
    burst.style.top = `${originY}px`;
    burst.setAttribute('aria-hidden', 'true');

    const flash = document.createElement('div');
    flash.className = 'about-boom-flash';
    burst.appendChild(flash);

    const ringPrimary = document.createElement('div');
    ringPrimary.className = 'about-boom-ring';
    burst.appendChild(ringPrimary);

    const ringSecondary = document.createElement('div');
    ringSecondary.className = 'about-boom-ring is-secondary';
    burst.appendChild(ringSecondary);

    const sparkCount = 12;
    for (let i = 0; i < sparkCount; i++) {
      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
      const distance = 78 + Math.random() * 82;
      const spark = document.createElement('span');
      spark.className = 'about-boom-spark';
      spark.style.setProperty('--dx', `${Math.cos(angle) * distance}px`);
      spark.style.setProperty('--dy', `${Math.sin(angle) * distance}px`);
      spark.style.setProperty('--size', `${5 + Math.random() * 5}px`);
      spark.style.setProperty('--dur', `${480 + Math.round(Math.random() * 200)}ms`);
      burst.appendChild(spark);
    }

    document.body.appendChild(burst);
    setTimeout(() => burst.remove(), 780);
  }

  function triggerExplosion() {
    exploded = true;
    clickCount = 0;
    iconBtn.classList.add('is-exploded');

    const rect = iconBtn.getBoundingClientRect();
    const originX = rect.left + rect.width / 2;
    const originY = rect.top + rect.height / 2;
    spawnBlueBoom(originX, originY);
    const targets = pickScatterTargets(TOOL_SPECS.length, originX, originY);

    TOOL_SPECS.forEach((spec, idx) => {
      if (layers[spec.id]) layers[spec.id].style.opacity = '0';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'about-scattered-tool';
      btn.setAttribute('aria-label', spec.label);
      btn.style.left = `${originX}px`;
      btn.style.top = `${originY}px`;
      btn.style.transform = 'translate3d(-50%, -50%, 0) rotate(0deg) scale(1)';
      btn.appendChild(createToolSvg(spec));

      btn.addEventListener('click', () => returnPiece(spec.id, false));
      document.body.appendChild(btn);
      activePieces.set(spec.id, { btn, returning: false, originX, originY });

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          const target = targets[idx];
          const dx = target.x - originX;
          const dy = target.y - originY;
          btn.style.transform = `translate3d(calc(-50% + ${dx}px), calc(-50% + ${dy}px), 0) rotate(${target.rot}deg) scale(1.22)`;
        });
      });
    });

    syncMasks();
    clearAutoTimer();
    autoReturnTimer = setTimeout(returnAllRemaining, AUTO_RETURN_MS);
  }

  iconBtn.addEventListener('click', () => {
    if (exploded) return;
    const now = performance.now();
    clickCount = now - lastClickAt <= CLICK_WINDOW_MS ? clickCount + 1 : 1;
    lastClickAt = now;

    iconBtn.classList.remove('is-tapped');
    void iconBtn.offsetWidth;
    iconBtn.classList.add('is-tapped');

    if (clickCount >= REQUIRED_CLICKS) {
      triggerExplosion();
    }
  });
}
