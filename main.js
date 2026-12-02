/* Upsellers landing — interactions & motion (see "KV02 — Motion & interaction notes" in Paper) */
(() => {
  'use strict';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const isMobile = window.matchMedia('(max-width: 760px)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  /* ------------------------------------------------------------------
     00 · Hero — staggered entrance + marks following the cursor
     ------------------------------------------------------------------ */
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.classList.add('is-loaded')));
  // Once the entrance has played, drop the reveal transitions so hover/press feel instant again
  setTimeout(() => $$('.reveal').forEach((el) => el.classList.remove('reveal', 'reveal--pop')), 2200);

  const hero = $('.hero');
  if (hero) new IntersectionObserver(([e]) => hero.classList.toggle('is-offscreen', !e.isIntersecting)).observe(hero);
  const marks = $$('.mark');
  if (hero && finePointer.matches) {
    let raf = 0;
    hero.addEventListener('pointermove', (e) => {
      if (reduceMotion.matches) return;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = hero.getBoundingClientRect();
        const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
        const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
        marks.forEach((m) => {
          const dir = Number(m.dataset.parallax || 1);
          m.style.setProperty('--mx', (nx * 12 * dir).toFixed(2));
          m.style.setProperty('--my', (ny * 12 * dir).toFixed(2));
        });
      });
    });
    hero.addEventListener('pointerleave', () => {
      marks.forEach((m) => { m.style.setProperty('--mx', 0); m.style.setProperty('--my', 0); });
    });
  }

  /* ------------------------------------------------------------------
     Hero merchant stack — depth carousel (after React Bits' DepthCarousel):
     cards sit on a z-rail fanning right; every few seconds the front card
     fades forward and out while the rest move up. The upsell toast follows.
     ------------------------------------------------------------------ */
  const stack = $('.stack');
  const stage = $('.stack__stage', stack);
  const toast = $('.toast', stack);
  const toastTitle = $('[data-upsell-title]', toast);
  const toastMeta = $('[data-upsell-meta]', toast);
  const toastThumb = $('[data-upsell-thumb]', toast);
  // warm the cache so a swapped-in thumbnail is there before the toast fades back in
  $$('[data-upsell-img]', stack).forEach((card) => { new Image().src = card.dataset.upsellImg; });

  const DC = {
    depth: 110,       // z distance between cards (px)
    spread: 58,       // sideways offset per card (px)
    tilt: 18,         // rotateY of receding cards (deg)
    visible: 2,       // cards behind the front one
    falloff: 0.18,    // brightness / tint per step back
    blur: 3,          // max blur on the furthest card (px)
    duration: 900,    // advance (ms)
    every: 4000,      // autoplay delay (ms)
  };
  const easeOut = (t) => 1 - Math.pow(1 - t, 3); // GSAP power3.out

  // Loop seamlessly: a second copy of the merchants enters at the back while
  // the first fades out in front, so no card ever pops in.
  const merchants = $$('.card', stage);
  merchants.forEach((card) => {
    const copy = card.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    $$('img', copy).forEach((img) => { img.alt = ''; });
    stage.append(copy);
  });
  const deck = $$('.card', stage);
  const tints = deck.map((c) => $('.card__tint', c));
  const tilts = deck.map((c) => parseFloat(c.dataset.tilt) || 0); // each card keeps its own slight lean
  const n = deck.length;

  let pos = 0;
  let tweenRaf = 0;

  function layoutDeck(p) {
    for (let i = 0; i < n; i++) {
      let d = (((i - p) % n) + n) % n;
      if (d > n / 2) d -= n;
      const back = Math.max(0, d);
      const opacity = d < 0 ? Math.max(0, 1 + d) : clamp(DC.visible + 1 - d, 0, 1);
      const tz = -DC.depth * d;
      const tx = DC.spread * d;
      const ry = DC.tilt * clamp(d, 0, 1);
      const bright = Math.max(0.15, 1 - back * DC.falloff);
      const blurPx = Math.min(DC.blur, (back / DC.visible) * DC.blur);
      const el = deck[i];
      el.style.transform = `translate(-50%, -50%) translateX(${tx.toFixed(2)}px) translateZ(${tz.toFixed(2)}px) rotateY(${ry.toFixed(3)}deg) rotate(${tilts[i]}deg)`;
      el.style.opacity = opacity.toFixed(3);
      el.style.filter = blurPx > 0.05 ? `brightness(${bright.toFixed(3)}) blur(${blurPx.toFixed(2)}px)` : `brightness(${bright.toFixed(3)})`;
      el.style.zIndex = String(Math.round(2000 - d * 20));
      el.style.visibility = opacity < 0.01 ? 'hidden' : 'visible';
      tints[i].style.opacity = clamp(back * DC.falloff * 1.25, 0, 0.86).toFixed(3);
    }
  }

  function tweenDeck(target, onStep) {
    cancelAnimationFrame(tweenRaf);
    const from = pos;
    const start = performance.now();
    const step = (now) => {
      const t = clamp((now - start) / DC.duration, 0, 1);
      pos = from + (target - from) * easeOut(t);
      layoutDeck(pos);
      onStep?.(t);
      if (t < 1) tweenRaf = requestAnimationFrame(step);
      else { pos = ((target % n) + n) % n; layoutDeck(pos); }
    };
    tweenRaf = requestAnimationFrame(step);
  }

  function fillToast(card) {
    toastTitle.textContent = card.dataset.upsell;
    toastMeta.textContent = card.dataset.upsellMeta;
    if (toastThumb) toastThumb.src = card.dataset.upsellImg;
  }

  // The toast swaps inside the deck's own tween (not on a timer), so its product always
  // belongs to the card coming to the front, even when the browser slows or pauses frames.
  function advance() {
    const target = Math.round(pos) + 1;
    const card = deck[((target % n) + n) % n];
    let swapped = false;
    toast.classList.add('is-swapping');
    tweenDeck(target, (t) => {
      if (swapped || t < 0.4) return;
      swapped = true;
      fillToast(card);
      toast.classList.remove('is-swapping');
    });
  }

  let heroVisible = true;
  let stackHovered = false;
  const canAdvance = () => heroVisible && !stackHovered && !document.hidden && !reduceMotion.matches;

  // Stacked (tablet / mobile) hero: scale the carousel to the width it gets
  const stackWrap = $('.stack-wrap');
  const STACK_EXTENT = 482; // toast's left edge → third card's right edge, unscaled
  function fitStack() {
    if (getComputedStyle(stackWrap).position !== 'relative') {
      stackWrap.style.removeProperty('--stack-scale');
      return;
    }
    // the deck may use the hero's side padding too (+32px)
    const scale = clamp((stackWrap.clientWidth + 32) / STACK_EXTENT, 0.5, 1.25);
    stackWrap.style.setProperty('--stack-scale', scale.toFixed(3));
  }
  if (stackWrap) {
    fitStack();
    if ('ResizeObserver' in window) new ResizeObserver(fitStack).observe(stackWrap);
    else window.addEventListener('resize', fitStack);
  }

  if (stage && n > 1) {
    layoutDeck(pos);
    new IntersectionObserver(([e]) => { heroVisible = e.isIntersecting; }, { threshold: 0.25 }).observe(stack);
    stack.addEventListener('pointerenter', () => { stackHovered = true; });
    stack.addEventListener('pointerleave', () => { stackHovered = false; });
    // first advance once the entrance has finished
    setTimeout(() => setInterval(() => { if (canAdvance()) advance(); }, DC.every), 1200);
  }

  /* ------------------------------------------------------------------
     Chapter nav — sliding highlight, glass by ground, click to scroll
     ------------------------------------------------------------------ */
  const nav = $('.chapters');
  const chapterLinks = $$('.chapter', nav);
  const sections = $$('[data-chapter]');
  const root = document.documentElement;
  let activeChapter = ''; // hero: nothing highlighted yet
  let instantTimer = 0;

  // The pill rests at the bottom of the hero; the sticky dock needs that distance
  function layoutDock() {
    const gap = parseFloat(getComputedStyle(root).getPropertyValue('--dock-gap')) || 40;
    root.style.setProperty('--dock-offset', `${hero.offsetHeight - gap - nav.offsetHeight}px`);
  }

  function placeGlider() {
    const link = chapterLinks.find((l) => l.dataset.target === activeChapter);
    if (!link) return;
    nav.style.setProperty('--gx', `${link.offsetLeft}px`);
    nav.style.setProperty('--gw', `${link.offsetWidth}px`);
  }

  // Glue the glider to the link (no slide) while it fades in or the layout settles
  function holdGlider(ms) {
    nav.classList.add('is-instant');
    clearTimeout(instantTimer);
    instantTimer = setTimeout(() => nav.classList.remove('is-instant'), ms);
  }

  function setChapter(id) {
    if (id === activeChapter) return;
    const fromIdle = !activeChapter;
    activeChapter = id;
    chapterLinks.forEach((l) => {
      const on = l.dataset.target === id;
      l.classList.toggle('is-active', on);
      if (on) l.setAttribute('aria-current', 'true');
      else l.removeAttribute('aria-current');
    });
    nav.classList.toggle('is-idle', !id);
    if (!id) return; // glider fades out where it is
    if (fromIdle) holdGlider(480);
    placeGlider();
  }

  layoutDock();
  document.fonts?.ready.then(() => { layoutDock(); holdGlider(60); placeGlider(); });

  // The active link widens when its label turns bold; keep the glider and dock in step
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => placeGlider());
    chapterLinks.forEach((l) => ro.observe(l));
    new ResizeObserver(() => layoutDock()).observe(hero);
  }

  // Once the pill sticks to the top, the logo, Sign in and CTA unfold around the chapters
  const navSides = $$('.chapters__side', nav);
  let docked = false;
  function setDocked(on) {
    if (on === docked) return;
    docked = on;
    nav.classList.toggle('is-docked', on);
    navSides.forEach((side) => { side.inert = !on; });
  }

  const goliveSection = $('.golive');
  // A chapter lights up once the pill itself is over that section (Go live: see below)
  function updateNav() {
    const navRect = nav.getBoundingClientRect();
    const navY = navRect.top + navRect.height / 2;
    const dockTop = parseFloat(getComputedStyle(root).getPropertyValue('--dock-top')) || 16;
    setDocked(window.scrollY > 0 && navRect.top <= dockTop + 1);
    let ground = 'light';
    for (const s of sections) {
      const r = s.getBoundingClientRect();
      if (r.top <= navY && r.bottom >= navY) {
        setChapter(s.dataset.chapter);
        ground = s.dataset.ground;
      }
    }
    // Exception: Go live is the last, shortest stretch — light it as soon as it scrolls in
    const goTop = goliveSection.getBoundingClientRect().top;
    if (goTop <= window.innerHeight * 0.75) setChapter('go-live');
    if (nav.dataset.ground !== ground) nav.dataset.ground = ground;
  }

  chapterLinks.forEach((link) => {
    link.addEventListener('click', (e) => {
      const target = document.getElementById(link.dataset.target);
      if (!target) return;
      e.preventDefault();
      const margin = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
      const top = target.getBoundingClientRect().top + window.scrollY - margin;
      window.scrollTo({ top, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      history.replaceState(null, '', `#${link.dataset.target}`);
    });
  });

  /* ------------------------------------------------------------------
     01 · Gain — sales scale, count-up, bars
     The scale is a tape measure: the pointer stays in the middle and the
     ruler slides under it. Log scale, $1K–$10M, one decade = 280px, so
     10K / 100K / 1M each land on a dark (every-4th) tick.
     ------------------------------------------------------------------ */
  const LAYERS = [1.09, 1.03, 1.05, 1.03]; // upsells, recovery, BNPL, retarget
  const SALES_MIN = 1_000, SALES_MAX = 10_000_000, SALES_START = 100_000;
  const PX_PER_DECADE = 280, TICK = 14;
  const X_MAX = PX_PER_DECADE * Math.log10(SALES_MAX / SALES_MIN); // 1120px of tape
  const xOf = (v) => PX_PER_DECADE * Math.log10(v / SALES_MIN);
  const vOf = (x) => SALES_MIN * Math.pow(10, x / PX_PER_DECADE);

  const gain = $('.gain');
  const scale = $('[data-scale]');
  const ruler = $('.scale__ruler', scale);
  const strip = $('.scale__strip', scale);
  const valueBtn = $('.scale__value', scale);
  const valueInput = $('.scale__input', scale);
  const hint = $('.scale__hint', scale);
  const amountEl = $('[data-amount]');
  const barEls = $$('[data-bar]');

  const usd = (n) => '$' + Math.round(n).toLocaleString('en-US');
  const trimZeros = (s) => String(Number(s)); // "1.50" → "1.5", "380" stays "380"
  function short(n) {
    if (n >= 1_000_000) return `$${trimZeros((n / 1_000_000).toFixed(2))}M`;
    if (n >= 100_000) return `$${Math.round(n / 1000)}K`;
    return `$${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  // The pointer's label, as drawn: "$100k", "$2.5k", "$1.25M"
  function pillText(n) {
    if (n >= 1_000_000) return `$${trimZeros((n / 1_000_000).toFixed(2))}M`;
    if (n >= 1_000) return `$${trimZeros((n / 1_000).toFixed(n < 10_000 ? 1 : 0))}k`;
    return `$${Math.round(n)}`;
  }
  // Round to a step that suits the magnitude, so the value never jitters while sliding
  function nice(v) {
    const step = v < 10_000 ? 100 : v < 50_000 ? 1_000 : v < 200_000 ? 5_000 : v < 1_000_000 ? 10_000 : v < 5_000_000 ? 50_000 : 100_000;
    return clamp(Math.round(v / step) * step, SALES_MIN, SALES_MAX);
  }
  // "250k", "1.2m", "$250,000", "250 000" → number; null if it isn't one
  function parseMoney(str) {
    const m = String(str).trim().toLowerCase().replace(/[$\s,_]/g, '').match(/^(\d+(?:\.\d+)?|\.\d+)(k|m|mln)?$/);
    if (!m) return null;
    return parseFloat(m[1]) * (m[2] === 'k' ? 1e3 : m[2] ? 1e6 : 1);
  }

  function ladder(sales) {
    const out = [sales];
    LAYERS.forEach((m) => out.push(out[out.length - 1] * m));
    return out;
  }

  let currentGain = 0;
  let counted = false;
  let sales = SALES_START;
  let pinned = null;            // an exact typed value, kept until the scale is moved again
  let tapeX = xOf(SALES_START);   // tape position under the pointer, in px

  // Rolling digits via NumberFlow (<number-flow>, loaded as a module from the CDN).
  // Until it's defined — or if the CDN fails — the same number is written as plain text.
  const AMOUNT_FORMAT = { style: 'currency', currency: 'USD', maximumFractionDigits: 0 };
  const compactFormat = (n) => ({ style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: n >= 1_000_000 ? 2 : n >= 100_000 ? 0 : 1 });
  const flowReady = () => !!customElements.get('number-flow');
  function setFlow(el, value, format, prefix = '') {
    if (flowReady() && typeof el.update === 'function') {
      el.format = format;
      el.numberPrefix = prefix;
      el.update(value);
    } else {
      el.textContent = prefix + new Intl.NumberFormat('en-US', format).format(value);
    }
  }

  // Long amounts ("+$2,142,001") step the type down so the line keeps its width.
  // A new digit widens the number at once, which would make it and "/ month" jump:
  // both glide from where they were (FLIP) on NumberFlow's own timing, while the
  // size step eases through the font-size transition in CSS.
  const perEl = $('.gain__per');
  const FLIP_ID = 'gain-flip';
  function setAmount(n) {
    const text = '+' + usd(n);
    const glide = !reduceMotion.matches && flowReady();
    const moving = [amountEl, perEl];
    const before = glide ? moving.map((el) => el.getBoundingClientRect()) : null;
    if (glide) moving.forEach((el) => el.getAnimations().forEach((a) => { if (a.id === FLIP_ID) a.cancel(); }));
    amountEl.style.setProperty('--amount-k', Math.min(1, 8.5 / text.length).toFixed(3));
    setFlow(amountEl, Math.round(n), AMOUNT_FORMAT, '+');
    if (!glide) return;
    const timing = amountEl.transformTiming || { duration: 900, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };
    moving.forEach((el, i) => {
      const after = el.getBoundingClientRect();
      const dx = before[i].left - after.left;
      const dy = before[i].top - after.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      const a = el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], timing);
      a.id = FLIP_ID;
    });
  }

  // Green glow behind the section: rises from the bottom with the sales, on the scale's own
  // log axis ($1K → a sliver at the foot, $10M → up to the top). CSS eases it (see .gain__glow);
  // it stays down until the section scrolls in, then rises with the count-up.
  const glow = (() => {
    const el = $('.gain__glow', gain);
    if (!el) return { set() {}, reveal() {} };
    const levelOf = (v) => 0.08 + 0.92 * Math.pow(clamp(xOf(v) / X_MAX, 0, 1), 1.4);
    let level = 0, live = false;
    const apply = () => { if (live) el.style.setProperty('--fill', level.toFixed(4)); };
    return {
      set(v) { level = levelOf(v); apply(); },
      reveal() { live = true; apply(); },
    };
  })();

  function render(value, { skipAmount = false } = {}) {
    glow.set(value);
    const steps = ladder(value);
    currentGain = steps[steps.length - 1] - value;
    valueBtn.textContent = pillText(value);
    ruler.setAttribute('aria-valuenow', String(Math.round(value)));
    ruler.setAttribute('aria-valuetext', `${usd(value)} a month`);
    barEls.forEach((el) => { const n = steps[Number(el.dataset.bar)]; setFlow(el, n, compactFormat(n)); });
    if (!skipAmount) setAmount(currentGain);
  }

  // Move the tape; re-render the numbers only when the rounded value changes
  function paint() {
    const half = ruler.clientWidth / 2;
    strip.style.transform = `translate3d(${(half - tapeX - 1).toFixed(2)}px, 0, 0)`;
    const value = pinned ?? nice(vOf(clamp(tapeX, 0, X_MAX)));
    if (value !== sales) {
      sales = value;
      counted = true; // the visitor took over — stop any count-up
      render(value);
      tick();
    }
  }

  // --- a light tick each time the value steps (like a ratchet) ---
  // Synthesised with Web Audio: a ~10ms burst of decaying noise through a band-pass.
  // Browsers only let audio start after a click, tap or key press — scrolling and the
  // mouse wheel don't count — so the first such gesture anywhere on the page unlocks it
  // (see the listeners below). Before that, hover + wheel moves the scale silently.
  let audio = null;
  let clickBuffer = null;
  let lastTick = 0;
  function armSound() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audio) {
      audio = new AC();
      const len = Math.round(audio.sampleRate * 0.012);
      clickBuffer = audio.createBuffer(1, len, audio.sampleRate);
      const data = clickBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audio.sampleRate * 0.0016));
    }
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  }
  // Unlock on the visitor's first real gesture anywhere (a click on the nav, the hero CTA,
  // anywhere), so by the time they reach the scale the wheel can tick too
  const unlockSound = () => {
    armSound();
    if (audio?.state === 'running') {
      document.removeEventListener('pointerdown', unlockSound, true);
      document.removeEventListener('keydown', unlockSound, true);
    }
  };
  document.addEventListener('pointerdown', unlockSound, true);
  document.addEventListener('keydown', unlockSound, true);
  function tick() {
    if (!audio || audio.state !== 'running') return;
    const now = audio.currentTime;
    if (now - lastTick < 0.035) return; // a fast fling becomes a soft whirr, not noise
    lastTick = now;
    const src = audio.createBufferSource();
    src.buffer = clickBuffer;
    src.playbackRate.value = 0.92 + Math.random() * 0.16;
    const band = audio.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 2600;
    band.Q.value = 1.4;
    const vol = audio.createGain();
    vol.gain.value = 0.16;
    src.connect(band).connect(vol).connect(audio.destination);
    src.start(now);
  }

  // --- motion: tween, momentum, settle ---
  let tapeRaf = 0;
  const stopMotion = () => { cancelAnimationFrame(tapeRaf); tapeRaf = 0; };
  function tweenTo(target, duration = 420, done) {
    stopMotion();
    target = clamp(target, 0, X_MAX);
    if (reduceMotion.matches || duration === 0) { tapeX = target; paint(); done?.(); return; }
    const from = tapeX;
    const t0 = performance.now();
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    const frame = (now) => {
      const t = clamp((now - t0) / duration, 0, 1);
      tapeX = from + (target - from) * ease(t);
      paint();
      if (t < 1) tapeRaf = requestAnimationFrame(frame);
      else { tapeRaf = 0; done?.(); }
    };
    tapeRaf = requestAnimationFrame(frame);
  }
  // Ease onto the nearest round value (and back inside the ends after an overshoot)
  function settle() {
    pinned = null;
    tweenTo(xOf(nice(vOf(clamp(tapeX, 0, X_MAX)))), 280);
  }
  // Fling: keep the release velocity and let friction take it. A 220ms decay and a
  // 2.5px/ms cap keep a hard flick to ~2 decades, so the value stays easy to aim.
  function glide(velocity) {
    stopMotion();
    if (reduceMotion.matches || Math.abs(velocity) < 0.05) { settle(); return; }
    let v = velocity;
    let last = performance.now();
    const frame = (now) => {
      const dt = Math.min(32, now - last);
      last = now;
      tapeX += v * dt;
      v *= Math.exp(-dt / 220);
      if (tapeX < 0 || tapeX > X_MAX) v *= Math.exp(-dt / 40); // past an end: brake hard, then spring back
      paint();
      if (Math.abs(v) < 0.03) { tapeRaf = 0; settle(); return; }
      tapeRaf = requestAnimationFrame(frame);
    };
    tapeRaf = requestAnimationFrame(frame);
  }

  // --- drag the tape ---
  let tapeDrag = null;
  let editing = false;
  scale.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || editing || e.target === valueInput) return;
    armSound();
    stopMotion();
    pinned = null;
    tapeDrag = { id: e.pointerId, x: e.clientX, moved: 0, onValue: e.target === valueBtn, samples: [{ x: e.clientX, t: e.timeStamp }] };
    try { scale.setPointerCapture(e.pointerId); } catch { /* synthetic pointer: no capture */ }
    scale.classList.add('is-dragging');
  });
  scale.addEventListener('pointermove', (e) => {
    if (!tapeDrag || e.pointerId !== tapeDrag.id) return;
    const dx = e.clientX - tapeDrag.x;
    tapeDrag.x = e.clientX;
    tapeDrag.moved += Math.abs(dx);
    // rubber band past the ends
    tapeX -= dx * (tapeX < 0 || tapeX > X_MAX ? 0.35 : 1);
    tapeDrag.samples.push({ x: e.clientX, t: e.timeStamp });
    if (tapeDrag.samples.length > 8) tapeDrag.samples.shift();
    paint();
  });
  function endDrag(e) {
    if (!tapeDrag || e.pointerId !== tapeDrag.id) return;
    const d = tapeDrag;
    tapeDrag = null;
    scale.classList.remove('is-dragging');
    if (d.moved < 4) {
      if (d.onValue) startEdit(); // a click on the pointer's value: type one
      else settle();
      return;
    }
    // release velocity from the last ~100ms of movement (px per ms; tape moves against the finger)
    const recent = d.samples.filter((s) => e.timeStamp - s.t < 100);
    let v = 0;
    if (e.type === 'pointerup' && recent.length > 1) {
      const a = recent[0], b = recent[recent.length - 1];
      v = -(b.x - a.x) / Math.max(16, b.t - a.t);
    }
    glide(clamp(v * 0.85, -2.5, 2.5));
  }
  scale.addEventListener('pointerup', endDrag);
  scale.addEventListener('pointercancel', endDrag);

  // Wheel over the scale moves the tape: sideways trackpad swipes 1:1, and a plain mouse
  // wheel (scroll down = more) too, so on desktop you can just hover and scroll. The page
  // only stops scrolling while the cursor is over the scale itself.
  let wheelTimer = 0;
  scale.addEventListener('wheel', (e) => {
    if (editing) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1; // lines / pages → px
    const x = e.deltaX * unit, y = e.deltaY * unit;
    let dx;
    if (Math.abs(x) > Math.abs(y)) dx = x;
    else dx = Math.abs(y) >= 50 ? y * 0.4 : y; // a mouse-wheel notch (~100px) ≈ 3 ticks; trackpads stay 1:1
    if (!dx) return;
    e.preventDefault();
    armSound();
    stopMotion();
    pinned = null;
    tapeX = clamp(tapeX + dx, -40, X_MAX + 40);
    paint();
    clearTimeout(wheelTimer);
    wheelTimer = setTimeout(settle, 140);
  }, { passive: false });

  // Keyboard: arrows = one tick, Page Up/Down = four ticks, Home/End = the ends, Enter = type a value
  ruler.addEventListener('keydown', (e) => {
    const moves = { ArrowRight: TICK, ArrowUp: TICK, ArrowLeft: -TICK, ArrowDown: -TICK, PageUp: TICK * 4, PageDown: -TICK * 4 };
    let target = null;
    if (e.key in moves) {
      let x = xOf(sales);
      let next = sales;
      for (let i = 0; i < 4 && next === sales; i++) { x += moves[e.key]; next = nice(vOf(clamp(x, 0, X_MAX))); }
      target = next;
    } else if (e.key === 'Home') target = SALES_MIN;
    else if (e.key === 'End') target = SALES_MAX;
    else if (e.key === 'Enter') { e.preventDefault(); startEdit(); return; }
    if (target === null) return;
    e.preventDefault();
    armSound();
    pinned = null;
    tweenTo(xOf(target), 320);
  });

  // --- click the value to type one ---
  let hintTimer = 0;
  function showHint(text) {
    hint.textContent = text;
    hint.classList.add('is-on');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.remove('is-on'), 2400);
  }
  function shake() {
    scale.classList.remove('is-shaking');
    void scale.offsetWidth;
    scale.classList.add('is-shaking');
  }
  function startEdit() {
    if (editing) return;
    editing = true;
    stopMotion();
    valueInput.value = Math.round(sales).toLocaleString('en-US');
    valueBtn.hidden = true;
    valueInput.hidden = false;
    valueInput.focus();
    valueInput.select();
  }
  function endEdit(commit, { refocus = true } = {}) {
    if (!editing) return;
    editing = false;
    const raw = valueInput.value;
    valueInput.hidden = true;
    valueBtn.hidden = false;
    if (refocus) valueBtn.focus();
    if (!commit) return;
    const typed = parseMoney(raw);
    if (typed === null || typed <= 0) {
      shake();
      showHint('Try 250k, 1.2m or 250,000');
      return;
    }
    const value = clamp(Math.round(typed), SALES_MIN, SALES_MAX);
    if (value !== Math.round(typed)) {
      shake();
      showHint(value === SALES_MAX ? 'Up to $10M a month' : 'From $1K a month');
    }
    // slide the tape there (showing round values on the way), then hold the exact number
    pinned = null;
    tweenTo(xOf(value), 700, () => { pinned = value; sales = -1; paint(); });
  }
  valueBtn.addEventListener('click', (e) => { if (e.detail === 0) startEdit(); }); // keyboard activation
  valueInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); armSound(); endEdit(true); }
    else if (e.key === 'Escape') { e.preventDefault(); endEdit(false); }
  });
  valueInput.addEventListener('blur', () => endEdit(true, { refocus: false }));

  render(SALES_START, { skipAmount: true });
  paint();
  customElements.whenDefined('number-flow').then(() => {
    const revealed = gain.classList.contains('is-in') || reduceMotion.matches;
    setAmount(revealed ? currentGain : 0);
    render(sales, { skipAmount: true });
  });

  // Fit the bars into the height left under the head, so the section fits one screen
  const gainHead = $('.gain__head');
  const barsBox = $('.bars');
  function fitGain() {
    const gutter = parseFloat(getComputedStyle(root).getPropertyValue('--gutter')) || 16;
    // the bars' top margin is the room kept for the TOTAL tag on the tallest bar
    const above = parseFloat(getComputedStyle(barsBox).marginTop) || 0;
    const room = window.innerHeight - 2 * gutter - (gainHead.offsetTop + gainHead.offsetHeight) - above;
    const max = isMobile.matches ? 0.9 : 1.3;
    const s = clamp(room / 500, 0.5, max);
    gain.style.setProperty('--bar-scale', s.toFixed(3));
    // narrow bars (phones): explainers go chart-wide (see .bars.is-compact); otherwise they stay bar-wide
    const barW = (barsBox.clientWidth - 4 * (parseFloat(getComputedStyle(barsBox).columnGap) || 0)) / 5;
    barsBox.classList.toggle('is-compact', isMobile.matches || barW < 110);
    // a short bar grows on hover until its explainer fits under its numbers (measured at rest)
    const compact = barsBox.classList.contains('is-compact');
    $$('.bar', barsBox).forEach((bar) => {
      const restH = parseFloat(getComputedStyle(bar).getPropertyValue('--h')) * s;
      const need = compact ? 0 : $('.bar__body', bar).offsetHeight + $('.bar__tip', bar).offsetHeight + 16 - restH;
      bar.style.setProperty('--grow-fit', `${Math.max(0, Math.ceil(need))}px`);
    });
  }

  // The head settles late (web fonts, NumberFlow, "/ month" wrapping on phones): refit then
  if ('ResizeObserver' in window) new ResizeObserver(() => fitGain()).observe(gainHead);

  // Reveal: start at +$0, then let NumberFlow roll up to the real figure
  if (!reduceMotion.matches) setAmount(0);
  const gainIO = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      gain.classList.add('is-in');
      glow.reveal();
      if (!counted) { counted = true; setAmount(currentGain); }
      gainIO.disconnect();
    });
  }, { threshold: 0.35 });
  gainIO.observe(gain);

  /* ------------------------------------------------------------------
     02 · Setup — linear process down the page: the rail fills with scroll,
     each node starts its step's micro-demo, steps slide in left/right/left
     ------------------------------------------------------------------ */
  const stepsBox = $('.steps');
  const nodes = $$('.step__node');
  const stepEls = $$('.step');

  const demoConnect = $('.demo--connect');
  const demoBrand = $('.demo--brand');
  const demoOffer = $('.demo--offer');
  const typeEl = $('[data-type]', demoConnect);
  const statusEl = $('[data-status]', demoConnect);
  const copiedEl = $('.code__copied', demoConnect);
  const SCRIPT = typeEl.textContent;

  // Demo 2 · the logo flies from the pill into the checkout header
  const pullIcon = $('.pull__icon', demoBrand);
  const logoImg = $('.co__logo-img', demoBrand);

  // Demo 3 · the app's funnel form
  const pickTrigger = $('[data-pick="trigger"]', demoOffer);
  const pickOffer = $('[data-pick="offer"]', demoOffer);
  const variantBox = $('[data-variant]', demoOffer);
  const numBox = $('[data-num]', demoOffer);
  const typedEl = $('[data-typed]', demoOffer);
  const menu = $('[data-menu]', demoOffer);
  const opts = $$('[data-opt]', demoOffer);
  const priceEl = $('[data-offer-price]', demoOffer);
  const createBtn = $('[data-create]', demoOffer);
  const fnCard = $('.fn', demoOffer);
  const fnBoxes = [pickTrigger, pickOffer, variantBox, numBox];
  const OFFER_PRICE = 30;
  const PRICE_FORMAT = { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 };
  let pricePct = 0;
  const setPrice = (pct) => { pricePct = pct; setFlow(priceEl, OFFER_PRICE * (1 - pct / 100), PRICE_FORMAT); };
  // NumberFlow loads from the CDN; once it's defined, write the current price through it
  // Demo 4 · cart recovery: connect Klaviyo, then IntentWave; the monthly total adds up
  const demoRecover = $('.demo--recover');
  const icCards = $$('.ic', demoRecover);
  const icButtons = icCards.map((c) => $('[data-connect]', c));
  const totalEl = $('[data-recover-total]', demoRecover);
  const RECOVER = [320, 190];
  const TOTAL_FORMAT = { style: 'currency', currency: 'USD', maximumFractionDigits: 0 };
  let recovered = 0;
  const setTotal = (n) => { recovered = n; setFlow(totalEl, n, TOTAL_FORMAT, '+'); };

  // NumberFlow loads from the CDN; once it's defined, write the current values through it
  customElements.whenDefined('number-flow').then(() => { setPrice(pricePct); setTotal(recovered); });

  // A point inside a box, relative to its demo (fractions of the box, off its label)
  function aim(el, fx = 0.82, fy = 0.62, demo = demoOffer) {
    const d = demo.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    return { x: r.left - d.left + r.width * fx, y: r.top - d.top + r.height * fy };
  }
  // Travel time follows distance, so short hops don't crawl and long ones don't dart
  const cursorAt = new WeakMap();
  function moveCursor(p, demo = demoOffer) {
    const from = cursorAt.get(demo) || { x: 0, y: 0 };
    const ms = Math.round(clamp(320 + Math.hypot(p.x - from.x, p.y - from.y) * 1.3, 380, 820));
    demo.style.setProperty('--cd', `${ms}ms`);
    demo.style.setProperty('--cx', `${p.x}px`);
    demo.style.setProperty('--cy', `${p.y}px`);
    cursorAt.set(demo, p);
    return ms;
  }
  async function press(ms = 150, demo = demoOffer) {
    demo.style.setProperty('--cs', '0.85');
    await wait(ms);
    demo.style.setProperty('--cs', '1');
  }
  // The product list opens under the pressed picker, at its width
  function placeMenu(box) {
    const c = fnCard.getBoundingClientRect();
    const r = box.getBoundingClientRect();
    menu.style.setProperty('--menu-x', `${r.left - c.left}px`);
    menu.style.setProperty('--menu-y', `${r.bottom - c.top + 6}px`);
    menu.style.setProperty('--menu-w', `${r.width}px`);
  }

  // Demo start states
  function resetDemos() {
    typeEl.textContent = '';
    copiedEl.classList.add('is-hidden');
    statusEl.classList.remove('is-on');
    demoBrand.classList.add('is-empty');
    demoBrand.classList.remove('is-syncing', 'is-pulled', 'is-branded');
    demoOffer.classList.remove('has-cursor', 'is-menu', 'has-offer', 'has-discount', 'is-creating', 'is-live', 'is-pressing-create');
    fnBoxes.forEach((b) => b.classList.remove('is-filled', 'is-open', 'has-value'));
    typedEl.textContent = '';
    setPrice(0);
    demoRecover.classList.remove('has-cursor');
    icCards.forEach((c) => c.classList.remove('is-on', 'is-busy', 'is-pressing'));
    setTotal(0);
  }

  // Demo end states (also the reduced-motion / skip state)
  const finish = [
    () => {
      demoConnect.classList.remove('is-typing');
      typeEl.textContent = SCRIPT;
      copiedEl.classList.remove('is-hidden');
      statusEl.classList.add('is-on');
    },
    () => {
      logoImg.getAnimations().forEach((an) => an.cancel());
      demoBrand.classList.remove('is-syncing', 'is-empty');
      demoBrand.classList.add('is-pulled', 'is-branded');
    },
    () => {
      demoOffer.classList.remove('has-cursor', 'is-menu', 'is-creating', 'is-pressing-create');
      opts.forEach((o) => o.classList.remove('is-hover'));
      fnBoxes.forEach((b) => b.classList.remove('is-open'));
      [pickTrigger, pickOffer, variantBox].forEach((b) => b.classList.add('is-filled'));
      numBox.classList.add('has-value');
      typedEl.textContent = '15';
      setPrice(15);
      demoOffer.classList.add('has-offer', 'has-discount', 'is-live');
    },
    () => {
      demoRecover.classList.remove('has-cursor');
      icCards.forEach((c) => { c.classList.remove('is-busy', 'is-pressing'); c.classList.add('is-on'); });
      setTotal(RECOVER[0] + RECOVER[1]);
    },
  ];

  // Each demo resolves when done; `alive()` lets a skip cut it short
  const play = [
    async (alive) => {
      demoConnect.classList.add('is-typing');
      for (let i = 1; i <= SCRIPT.length; i++) {
        if (!alive()) return;
        typeEl.textContent = SCRIPT.slice(0, i);
        await wait(32);
      }
      await wait(220); if (!alive()) return;
      demoConnect.classList.remove('is-typing');
      copiedEl.classList.remove('is-hidden');
      await wait(520); if (!alive()) return;
      statusEl.classList.add('is-on');
      await wait(660);
    },
    async (alive) => {
      // 1 · the pill pulls from Shopify
      demoBrand.classList.add('is-syncing');
      await wait(1000); if (!alive()) return;
      demoBrand.classList.remove('is-syncing');
      demoBrand.classList.add('is-pulled');
      // 2 · the logo leaves the pill's icon and lands in the header: one trip, long settle
      const from = pullIcon.getBoundingClientRect();
      const to = logoImg.getBoundingClientRect();
      demoBrand.classList.remove('is-empty');
      const flight = logoImg.animate([
        { transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`, opacity: 0 },
        { opacity: 1, offset: 0.2 },
        { transform: 'none', opacity: 1 },
      ], { duration: 780, easing: 'cubic-bezier(0.45, 0, 0.1, 1)' });
      await wait(620); if (!alive()) return;
      // 3 · the store color runs down the page: link, radio, button
      demoBrand.classList.add('is-branded');
      await wait(1100);
    },
    async (alive) => {
      const at = async (ms) => { await wait(ms); return alive(); };
      // Enter from the lower right, outside the card
      const d = demoOffer.getBoundingClientRect();
      const go = async (p, hold = 110) => at(moveCursor(p) + hold);
      demoOffer.style.setProperty('--cs', '1');
      moveCursor({ x: d.width + 12, y: d.height - 30 });
      demoOffer.style.setProperty('--cd', '0ms');
      if (!(await at(40))) return;
      demoOffer.classList.add('has-cursor');

      // 1 · When they buy → Face Serum
      if (!(await go(aim(pickTrigger), 160))) return;
      await press(); if (!alive()) return;
      placeMenu(pickTrigger);
      pickTrigger.classList.add('is-open');
      demoOffer.classList.add('is-menu');
      if (!(await at(260))) return;
      if (!(await go(aim(opts[0], 0.72, 0.6), 0))) return;
      opts[0].classList.add('is-hover');
      if (!(await at(160))) return;
      await press(); if (!alive()) return;
      demoOffer.classList.remove('is-menu');
      pickTrigger.classList.remove('is-open');
      pickTrigger.classList.add('is-filled');
      if (!(await at(140))) return;
      variantBox.classList.add('is-filled');
      opts[0].classList.remove('is-hover');

      // 2 · Offer them → Mineral SPF 30
      if (!(await at(260))) return;
      if (!(await go(aim(pickOffer)))) return;
      await press(); if (!alive()) return;
      placeMenu(pickOffer);
      pickOffer.classList.add('is-open');
      demoOffer.classList.add('is-menu');
      if (!(await at(240))) return;
      if (!(await go(aim(opts[1], 0.74, 0.6), 0))) return;
      opts[1].classList.add('is-hover');
      if (!(await at(160))) return;
      await press(); if (!alive()) return;
      demoOffer.classList.remove('is-menu');
      pickOffer.classList.remove('is-open');
      pickOffer.classList.add('is-filled');
      demoOffer.classList.add('has-offer');
      if (!(await at(200))) return;
      opts[1].classList.remove('is-hover');

      // 3 · 15% off: the offer price rolls with each digit
      if (!(await go(aim(numBox, 0.72, 0.64)))) return;
      await press(); if (!alive()) return;
      numBox.classList.add('is-open');
      if (!(await at(320))) return;
      typedEl.textContent = '1'; numBox.classList.add('has-value'); setPrice(1);
      demoOffer.classList.add('has-discount');
      if (!(await at(200))) return;
      typedEl.textContent = '15'; setPrice(15);
      if (!(await at(560))) return;

      // 4 · Create funnel → Live
      numBox.classList.remove('is-open');
      if (!(await go(aim(createBtn, 0.8, 0.68), 140))) return;
      demoOffer.classList.add('is-pressing-create');
      await press(140); if (!alive()) return;
      demoOffer.classList.remove('is-pressing-create');
      demoOffer.classList.add('is-creating');
      if (!(await at(650))) return;
      demoOffer.classList.remove('is-creating');
      demoOffer.classList.add('is-live');
      if (!(await at(500))) return;
      // the cursor steps off so "Live" reads clean
      if (!(await go({ x: d.width + 12, y: d.height + 20 }, 0))) return;
      demoOffer.classList.remove('has-cursor');
    },
    async (alive) => {
      const at = async (ms) => { await wait(ms); return alive(); };
      const go = async (p, hold = 110) => at(moveCursor(p, demoRecover) + hold);
      // Enter from the lower right, outside the cards
      const d = demoRecover.getBoundingClientRect();
      demoRecover.style.setProperty('--cs', '1');
      moveCursor({ x: d.width + 12, y: d.height - 30 }, demoRecover);
      demoRecover.style.setProperty('--cd', '0ms');
      if (!(await at(40))) return;
      demoRecover.classList.add('has-cursor');
      // Klaviyo first, then IntentWave; each one adds its share to the monthly total
      for (let i = 0; i < icCards.length; i++) {
        if (!(await go(aim(icButtons[i], 0.78, 0.66, demoRecover), 160))) return;
        icCards[i].classList.add('is-pressing');
        await press(140, demoRecover); if (!alive()) return;
        icCards[i].classList.remove('is-pressing');
        icCards[i].classList.add('is-busy');
        if (!(await at(700))) return;
        icCards[i].classList.remove('is-busy');
        icCards[i].classList.add('is-on');
        setTotal(RECOVER.slice(0, i + 1).reduce((a, b) => a + b, 0));
        if (!(await at(520))) return;
      }
      // the cursor steps off so the result reads clean
      if (!(await go({ x: d.width + 12, y: d.height + 20 }, 0))) return;
      demoRecover.classList.remove('has-cursor');
    },
  ];

  const state = { started: [false, false, false, false], done: [false, false, false, false], token: [0, 0, 0, 0], current: -1 };

  function markDone(i) {
    state.done[i] = true;
    nodes[i].classList.remove('is-active');
    nodes[i].classList.add('is-done');
  }

  function skip(i) {
    if (state.done[i]) return;
    state.token[i]++;
    state.started[i] = true;
    finish[i]();
    markDone(i);
  }

  async function runStep(i) {
    // Anything before this step that hasn't finished jumps to its end state
    for (let j = 0; j < i; j++) skip(j);
    if (state.started[i]) return;
    state.started[i] = true;
    state.current = i;
    nodes[i].classList.add('is-active');
    if (reduceMotion.matches) { finish[i](); markDone(i); return; }
    const token = ++state.token[i];
    await play[i](() => state.token[i] === token);
    if (state.token[i] !== token) return;
    finish[i]();
    markDone(i);
  }

  function showAllFinal() {
    finish.forEach((f, i) => { state.started[i] = true; f(); markDone(i); });
    stepEls.forEach((el) => el.classList.add('is-in'));
    stepsBox.style.setProperty('--rail-progress', '1');
  }

  resetDemos();

  if (reduceMotion.matches) {
    showAllFinal();
  }

  // Rail runs from the first node's centre to the last one's
  let railTop = 0;
  let railLen = 1;
  let nodeAt = [0, 1 / 3, 2 / 3, 1];
  function layoutRail() {
    const box = stepsBox.getBoundingClientRect();
    const centres = nodes.map((n) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2 - box.top; });
    railTop = centres[0];
    railLen = Math.max(1, centres[centres.length - 1] - centres[0]);
    nodeAt = centres.map((c) => (c - railTop) / railLen);
    stepsBox.style.setProperty('--rail-top', `${railTop}px`);
    stepsBox.style.setProperty('--rail-len', `${railLen}px`);
  }

  // The fill tip follows a line 55% down the viewport; a node starts its step when the tip reaches it
  function updateSetup() {
    if (reduceMotion.matches) return;
    // backup for the reveal observer: anything already well into view slides in
    stepEls.forEach((el) => {
      if (!el.classList.contains('is-in') && el.getBoundingClientRect().top < window.innerHeight * 0.85) el.classList.add('is-in');
    });
    const box = stepsBox.getBoundingClientRect();
    const p = clamp((window.innerHeight * 0.55 - (box.top + railTop)) / railLen, 0, 1);
    stepsBox.style.setProperty('--rail-progress', p.toFixed(4));
    let want = -1;
    nodeAt.forEach((at, i) => { if (p >= at - 0.001 && box.top + railTop < window.innerHeight * 0.55) want = i; });
    if (want >= 0) runStep(want);
  }

  // Each step slides in from its own side as it enters
  const stepIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      stepIO.unobserve(e.target);
    });
  }, { threshold: 0.2, rootMargin: '0px 0px -8% 0px' });
  stepEls.forEach((el) => stepIO.observe(el));

  layoutRail();
  if (reduceMotion.matches) showAllFinal();

  /* ------------------------------------------------------------------
     03 · Go live — word reveal, aurora
     ------------------------------------------------------------------ */
  const golive = $('.golive');
  const goIO = new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { golive.classList.add('is-in'); goIO.disconnect(); }
  }, { threshold: 0.3 });
  goIO.observe(golive);

  // Aurora only animates while the section is on screen
  new IntersectionObserver(([e]) => golive.classList.toggle('is-visible', e.isIntersecting)).observe(golive);

  /* ------------------------------------------------------------------
     Big screens — grow the hero cards with the viewport
     ------------------------------------------------------------------ */
  const heroTitle = $('.hero__title');

  function fitLarge() {
    // Hero deck: only in the side-by-side layout above 1320px
    const wideHero = getComputedStyle(stackWrap).position === 'absolute' && window.innerWidth > 1320;
    if (wideHero) {
      const H = hero.clientHeight;
      const range = document.createRange();
      range.selectNodeContents(heroTitle);
      const headlineRight = Math.max(...[...heroTitle.children].map((line) => {
        range.selectNodeContents(line);
        return range.getBoundingClientRect().right;
      }));
      const cx = stackWrap.getBoundingClientRect().left + 174; // front card centre
      const byHeight = (0.63 * H) / 446;                        // card ≈ 63% of the hero
      const byGap = (cx - headlineRight - 48) / 168;            // keep clear of the headline
      const byFit = (H - 218) / 446;                            // between nav row and pill
      const s = clamp(Math.min(byHeight, byGap, byFit), 1.22, 1.9);
      stack.style.setProperty('--deck-scale', s.toFixed(3));
      stack.style.setProperty('--toast-scale', (1 + (s - 1.22) * 0.6).toFixed(3));
    } else {
      stack.style.removeProperty('--deck-scale');
      stack.style.removeProperty('--toast-scale');
    }
  }

  /* ------------------------------------------------------------------
     Scroll / resize loop
     ------------------------------------------------------------------ */
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      updateNav();
      updateSetup();
    });
  }

  function onResize() {
    fitLarge();
    fitGain();
    requestAnimationFrame(fitGain); // once media-query styles have settled (phone ↔ desktop switch)
    paint();
    layoutDock();
    layoutRail();
    placeGlider();
    onScroll();
  }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  isMobile.addEventListener?.('change', onResize);
  reduceMotion.addEventListener?.('change', () => {
    if (reduceMotion.matches) showAllFinal();
    onResize();
  });
  document.fonts?.ready.then(onResize);

  fitLarge();
  fitGain();
  onScroll();
})();
