/* Minecraft Avatar Maker
   Type a username -> resolve the account -> render its skin as a 3D
   "developer profile picture" and composite it onto a custom background,
   then download or copy the square PNG. Runs entirely in the browser.

   Pipeline:
     username --(playerdb.co)--> uuid  (CORS-friendly, 400s on unknown players)
     uuid     --(nmsr.nickac.dev)--> 3D render PNG, transparent bg  (CORS *)

   NMSR renders straight from a uuid or username at 512px and handles legacy
   64x32 skins itself, so there's no skin fetch or legacy conversion step. It
   replaced starlightskins (2026-07-30), which kept going fully 502 and took
   the whole tool down with it; its `bust` mode is also a closer match for the
   Mojavatar framing than Starlight's was. The player lookup stays, because a
   renderer will happily serve Steve for a name that doesn't exist. */

(() => {
  'use strict';

  // ---- endpoints -----------------------------------------------------------
  const PLAYERDB = (name) => `https://playerdb.co/api/player/minecraft/${encodeURIComponent(name)}`;
  const RENDER_URL = (mode, id) => `https://nmsr.nickac.dev/${mode}/${encodeURIComponent(id)}`;

  /* No renderer stays up forever, so every style also names a stand-in from a
     different service (both send Access-Control-Allow-Origin: *). These are
     rougher renders at the same framing, used only when NMSR can't be reached. */
  const FALLBACK_URL = {
    bust:        (id) => `https://visage.surgeplay.com/bust/512/${encodeURIComponent(id)}`,
    frontbust:   (id) => `https://visage.surgeplay.com/bust/512/${encodeURIComponent(id)}`,
    head:        (id) => `https://mc-heads.net/head/${encodeURIComponent(id)}/512`,
    headiso:     (id) => `https://mc-heads.net/head/${encodeURIComponent(id)}/512`,
    face:        (id) => `https://mc-heads.net/avatar/${encodeURIComponent(id)}/512`,
    fullbody:    (id) => `https://visage.surgeplay.com/full/512/${encodeURIComponent(id)}`,
    frontfull:   (id) => `https://mc-heads.net/player/${encodeURIComponent(id)}/512`,
    fullbodyiso: (id) => `https://mc-heads.net/body/${encodeURIComponent(id)}/512`,
  };
  const FALLBACK_NOTE =
    'The 3D renderer is unreachable right now, so these are simpler stand-in renders.';

  // ---- render styles -------------------------------------------------------
  // zoom = fraction of the square the render's WIDTH should span; the tall
  // full-body modes want a smaller value so the whole body fits.
  // NMSR render modes. The square ones come back 512x512 and the body ones
  // 512x869, which is where these framing numbers come from.
  const POSES = [
    { id: 'bust',        label: 'Mojavatar',   zoom: 0.92, top: 0.04 },
    { id: 'frontbust',   label: 'Front Bust',  zoom: 0.92, top: 0.04 },
    { id: 'head',        label: 'Head',        zoom: 0.86, top: 0.07 },
    { id: 'headiso',     label: 'Head (Iso)',  zoom: 0.86, top: 0.07 },
    { id: 'face',        label: 'Face',        zoom: 0.88, top: 0.06 },
    { id: 'fullbody',    label: 'Full Body',   zoom: 0.56, top: 0.02 },
    { id: 'frontfull',   label: 'Front Body',  zoom: 0.56, top: 0.02 },
    { id: 'fullbodyiso', label: 'Isometric',   zoom: 0.56, top: 0.02 },
  ];

  // ---- background presets (the classic dev-PFP greens + brand colours) ------
  const SWATCHES = ['#3fbf3f', '#1da1f2', '#29b6e8', '#9b59b6',
                    '#ff6a3d', '#ff3c3c', '#111111', '#f2f2f2'];

  const EXPORT = 1024; // internal working resolution; downloads scale from this

  // ---- state ---------------------------------------------------------------
  const state = {
    player: null,          // { name, id }
    pose: 'bust',
    images: new Map(),     // pose -> HTMLImageElement (cache per player)
    frames: new Map(),     // pose -> framing override measured from a fallback
    rendererDown: false,   // NMSR failed once; use stand-ins until the next player
    bg: { type: 'solid', c1: '#3fbf3f', c2: '#0a0a0a', gradient: false },
    shape: 'square',       // square | rounded | circle
    zoom: 1.18,
    panY: 0,               // -0.5 .. 0.5 (fraction of square)
    size: 512,
    busy: false,
  };

  // ---- element refs (filled on init) ---------------------------------------
  let els = {};

  function init() {
    els = {
      root:     document.getElementById('mc-avatar'),
      form:     document.getElementById('avForm'),
      user:     document.getElementById('avUser'),
      go:       document.getElementById('avGo'),
      chips:    document.getElementById('avChips'),
      msg:      document.getElementById('avMsg'),
      studio:   document.getElementById('avStudio'),
      canvas:   document.getElementById('avCanvas'),
      loading:  document.getElementById('avLoading'),
      poses:    document.getElementById('avPoses'),
      swatches: document.getElementById('avSwatches'),
      custom:   document.getElementById('avCustom'),
      customIn: document.getElementById('avCustomIn'),
      gradBtn:  document.getElementById('avGradient'),
      grad2wrap:document.getElementById('avGrad2'),
      grad2:    document.getElementById('avGrad2In'),
      shape:    document.getElementById('avShape'),
      zoom:     document.getElementById('avZoom'),
      pan:      document.getElementById('avPan'),
      reset:    document.getElementById('avReset'),
      sizes:    document.getElementById('avSizes'),
      download: document.getElementById('avDownload'),
      copy:     document.getElementById('avCopy'),
      playerEl: document.getElementById('avPlayer'),
    };
    if (!els.root) return;

    els.ctx = els.canvas.getContext('2d');
    els.canvas.width = els.canvas.height = EXPORT;

    buildPoses();
    buildSwatches();
    wire();

    // show the second gradient colour as a filled swatch from the start
    els.grad2wrap.classList.add('has-color');
    els.grad2wrap.style.background = state.bg.c2;

    // shareable deep link: /minecraft-avatar/?u=Notch renders on load
    const u = new URLSearchParams(location.search).get('u');
    if (u && NAME_RE.test(u)) { els.user.value = u; loadPlayer(u); }
  }

  // ---- build control UI ----------------------------------------------------
  function buildPoses() {
    els.poses.innerHTML = '';
    POSES.forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'av-pose' + (p.id === state.pose ? ' on' : '');
      b.textContent = p.label;
      b.dataset.pose = p.id;
      b.addEventListener('click', () => selectPose(p.id));
      els.poses.appendChild(b);
    });
  }

  function buildSwatches() {
    els.swatches.innerHTML = '';
    SWATCHES.forEach((c) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'av-swatch' + (c === state.bg.c1 && state.bg.type === 'solid' ? ' on' : '');
      b.style.background = c;
      b.dataset.color = c;
      b.addEventListener('click', () => setBgColor(c));
      els.swatches.appendChild(b);
    });
    // custom "pick any colour" swatch (defined in the HTML; re-attach after the
    // innerHTML reset above so it lives inline with the presets)
    els.swatches.appendChild(els.custom);
    // transparent swatch
    const t = document.createElement('button');
    t.type = 'button';
    t.className = 'av-swatch av-swatch-trans';
    t.title = 'Transparent';
    t.addEventListener('click', () => setTransparent());
    els.swatches.appendChild(t);
  }

  function wire() {
    els.form.addEventListener('submit', (e) => { e.preventDefault(); loadPlayer(els.user.value.trim()); });

    els.chips.querySelectorAll('[data-name]').forEach((c) =>
      c.addEventListener('click', () => { els.user.value = c.dataset.name; loadPlayer(c.dataset.name); }));

    // custom colour picker
    els.customIn.addEventListener('input', () => {
      els.custom.classList.add('has-color');
      els.custom.style.background = els.customIn.value;
      setBgColor(els.customIn.value, true);
    });

    // gradient toggle + second colour
    els.gradBtn.addEventListener('click', () => {
      state.bg.gradient = !state.bg.gradient;
      els.gradBtn.classList.toggle('on', state.bg.gradient);
      els.grad2wrap.hidden = !state.bg.gradient;
      if (state.bg.type === 'transparent') setBgColor(state.bg.c1);
      draw();
    });
    els.grad2.addEventListener('input', () => {
      state.bg.c2 = els.grad2.value;
      els.grad2wrap.classList.add('has-color');
      els.grad2wrap.style.background = els.grad2.value;
      draw();
    });

    // shape segmented control
    els.shape.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        state.shape = b.dataset.shape;
        els.shape.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        draw();
      }));

    // framing sliders
    els.zoom.addEventListener('input', () => { state.zoom = +els.zoom.value / 100; draw(); });
    els.pan.addEventListener('input', () => { state.panY = +els.pan.value / 100; draw(); });
    els.reset.addEventListener('click', resetFraming);

    // export size
    els.sizes.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        state.size = +b.dataset.size;
        els.sizes.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      }));

    els.download.addEventListener('click', download);
    els.copy.addEventListener('click', copyToClipboard);
  }

  // ---- player resolution ---------------------------------------------------
  const NAME_RE = /^[A-Za-z0-9_]{2,16}$/;

  async function loadPlayer(name) {
    if (state.busy) return;
    if (!name) { msg('Enter a Minecraft username.'); return; }
    if (!NAME_RE.test(name)) { msg('That is not a valid Minecraft username.'); return; }

    setBusy(true);
    msg('', true);
    showLoading('Looking up player…');

    let id = name; // best-effort fallback if the lookup service is unreachable
    try {
      const r = await fetch(PLAYERDB(name), { headers: { Accept: 'application/json' } });
      if (r.status === 400 || r.status === 404) {
        finishError(`No Minecraft account named "${name}".`);
        return;
      }
      if (r.ok) {
        const j = await r.json();
        const p = j && j.data && j.data.player;
        if (p && p.id) { id = p.id; name = p.username || name; }
      }
    } catch (_) { /* offline lookup: fall through with the raw username */ }

    state.player = { name, id };
    state.images.clear();
    state.frames.clear();
    // give the 3D renderer another go on each new player, so a brief blip
    // doesn't cost the posed styles for the rest of the session
    state.rendererDown = false;
    markUnavailablePoses();
    els.playerEl.innerHTML = `Skin: <strong>${escapeHtml(name)}</strong>`;
    resetFraming(); // apply the current pose's default framing to the sliders

    await renderPose(state.pose, true);
  }

  // ---- render a pose (fetch + draw) ----------------------------------------
  // Framing comes from the pose's tuned defaults, unless a fallback render
  // measured its own (different service, different aspect ratio).
  function poseMeta(id) {
    const base = POSES.find((p) => p.id === id) || POSES[0];
    const measured = state.frames.get(id);
    return measured ? Object.assign({}, base, measured) : base;
  }

  async function selectPose(id) {
    if (state.busy || !state.player) return;
    state.pose = id;
    els.poses.querySelectorAll('.av-pose').forEach((b) => b.classList.toggle('on', b.dataset.pose === id));
    resetFraming(); // sensible default framing for the new pose
    await renderPose(id, false);
  }

  async function renderPose(id, isNewPlayer) {
    // the chosen style may have no stand-in while the renderer is down
    if (state.rendererDown && !FALLBACK_URL[id]) {
      id = state.pose = firstAvailablePose();
      els.poses.querySelectorAll('.av-pose')
        .forEach((b) => b.classList.toggle('on', b.dataset.pose === id));
    }
    setBusy(true);
    showLoading('Rendering skin…');
    try {
      const knewFraming = state.frames.has(id);
      const img = await getPoseImage(id);
      state.imgReady = img;
      // a fallback render measured its own framing: apply it (this draws too)
      if (!knewFraming && state.frames.has(id)) resetFraming();
      else draw();
      revealStudio();
      if (state.rendererDown) warnMsg(FALLBACK_NOTE);
      else msg('', true);
    } catch (e) {
      if (isNewPlayer) finishError('Could not render that skin: the render services are unreachable right now. Try again in a moment.');
      else msg('That style failed to render. Pick another.');
    } finally {
      setBusy(false);
      hideLoading();
    }
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('image failed: ' + src));
      img.src = src;
    });
  }

  // Try the pose renderer; if it's unreachable, fall back to another service
  // for the styles that have a stand-in.
  async function getPoseImage(id) {
    if (state.images.has(id)) return state.images.get(id);

    if (!state.rendererDown) {
      try {
        const img = await loadImage(RENDER_URL(id, state.player.id));
        state.images.set(id, img);
        return img;
      } catch (_) {
        state.rendererDown = true;
        markUnavailablePoses();
      }
    }

    const fb = FALLBACK_URL[id];
    if (!fb) throw new Error('pose unavailable while the renderer is down');
    const img = await loadImage(fb(state.player.id));
    state.images.set(id, img);
    // stand-ins come from a different service at a different aspect ratio, so
    // size them from the image itself rather than the tuned numbers above
    const ratio = (img.naturalWidth || img.width) / (img.naturalHeight || img.height);
    state.frames.set(id, { zoom: Math.min(0.9, 0.92 * ratio), top: 0.04 });
    return img;
  }

  // Grey out the posed styles that only the 3D renderer can produce (and put
  // them back when it's reachable again).
  function markUnavailablePoses() {
    if (!els.poses) return;
    els.poses.querySelectorAll('.av-pose').forEach((b) => {
      const off = state.rendererDown && !FALLBACK_URL[b.dataset.pose];
      b.classList.toggle('off', off);
      b.disabled = off;
      if (off) b.title = 'Unavailable while the 3D pose renderer is down';
      else b.removeAttribute('title');
    });
  }

  // Nearest style that still renders, for when the chosen one can't.
  function firstAvailablePose() {
    const p = POSES.find((x) => FALLBACK_URL[x.id]);
    return p ? p.id : POSES[0].id;
  }

  // ---- compositing ---------------------------------------------------------
  function draw() {
    if (!state.imgReady) return;
    paint(els.ctx, EXPORT, state.imgReady);
  }

  function paint(ctx, size, img) {
    ctx.clearRect(0, 0, size, size);
    ctx.save();

    // shape mask
    if (state.shape !== 'square') {
      ctx.beginPath();
      if (state.shape === 'circle') {
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      } else {
        roundRect(ctx, 0, 0, size, size, size * 0.16);
      }
      ctx.clip();
    }

    // background
    if (state.bg.type !== 'transparent') {
      if (state.bg.gradient) {
        const g = ctx.createLinearGradient(0, 0, size, size);
        g.addColorStop(0, state.bg.c1);
        g.addColorStop(1, state.bg.c2);
        ctx.fillStyle = g;
      } else {
        ctx.fillStyle = state.bg.c1;
      }
      ctx.fillRect(0, 0, size, size);
    }

    // avatar render
    const meta = poseMeta(state.pose);
    const drawW = size * state.zoom;
    const scale = drawW / img.width;
    const drawH = img.height * scale;
    const x = (size - drawW) / 2;
    const y = size * meta.top + state.panY * size;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, x, y, drawW, drawH);

    ctx.restore();
  }

  // ---- background helpers --------------------------------------------------
  function setBgColor(c, fromCustom) {
    state.bg.type = 'solid';
    state.bg.c1 = c;
    markSwatch(fromCustom ? null : c);
    draw();
  }
  function setTransparent() {
    state.bg.type = 'transparent';
    markSwatch('__trans__');
    draw();
  }
  function markSwatch(active) {
    els.swatches.querySelectorAll('.av-swatch').forEach((b) => {
      const isTrans = b.classList.contains('av-swatch-trans');
      b.classList.toggle('on', active === '__trans__' ? isTrans : (!isTrans && b.dataset.color === active));
    });
    els.custom.classList.toggle('has-color', active === null);
  }

  // ---- framing -------------------------------------------------------------
  function resetFraming() {
    const meta = poseMeta(state.pose);
    state.zoom = meta.zoom;
    state.panY = 0;
    els.zoom.value = Math.round(meta.zoom * 100);
    els.pan.value = 0;
    draw();
  }

  // ---- export --------------------------------------------------------------
  function renderToSize(size) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    paint(c.getContext('2d'), size, state.imgReady);
    return c;
  }

  function download() {
    if (!state.imgReady) return;
    const c = renderToSize(state.size);
    c.toBlob((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${state.player.name}-minecraft-avatar.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, 'image/png');
  }

  async function copyToClipboard() {
    if (!state.imgReady || !navigator.clipboard || !window.ClipboardItem) {
      flashCopy('No clipboard'); return;
    }
    try {
      const c = renderToSize(state.size);
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flashCopy('Copied!');
    } catch (_) { flashCopy('Blocked'); }
  }
  function flashCopy(text) {
    const original = 'Copy';
    els.copy.textContent = text;
    els.copy.classList.add('copied');
    setTimeout(() => { els.copy.textContent = original; els.copy.classList.remove('copied'); }, 1400);
  }

  // ---- ui helpers ----------------------------------------------------------
  function revealStudio() { els.studio.hidden = false; }
  function showLoading(text) { els.loading.querySelector('.av-load-text').textContent = text; els.loading.hidden = false; }
  function hideLoading() { els.loading.hidden = true; }
  function setBusy(b) { state.busy = b; els.go.disabled = b; }
  function finishError(text) { setBusy(false); hideLoading(); msg(text); }
  function msg(text, ok) {
    els.msg.textContent = text;
    els.msg.classList.toggle('ok', !!ok);
    els.msg.classList.remove('warn');
  }
  function warnMsg(text) {
    els.msg.textContent = text;
    els.msg.classList.remove('ok');
    els.msg.classList.add('warn');
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
