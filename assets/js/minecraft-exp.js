/* Minecraft EXP Calculator (Java Edition)
   ---------------------------------------
   Two modes that share the same level maths:
     1) "Reach a level"  from level -> target level: how much XP, and how many
        of each real XP source (mob kills, ore mining, smelting, activities)
        it takes to get there.
     2) "XP to levels"   a raw XP amount (or a source x count) applied on top of
        a starting level: what level you end on and how far into the next bar.

   All formulas are the vanilla Java Edition values.
   Class/id contract is with minecraft-tools/index.html + minecraft-exp.css. */

(() => {
  "use strict";

  /* ---- Icon sources (shared with the Lookup tool) ------------------------
     Items come from the same CDN the Lookup uses, mobs from the bundled
     renders. window.__mcImgErr (defined in minecraft.js, loaded first) walks
     the same fallback chain: primary -> bundled local -> barrier. */
  const ICON = "https://static.minecraftitemids.com/128/"; // item sprites
  const ITEMS_IMG = "/assets/img/minecraft/items/";        // local item fallback
  const MOB_IMG = "/assets/img/minecraft/mobs/";           // bundled mob renders

  function iconHtml(src) {
    if (!src) return "";
    if (src.type === "mob") {
      return `<img src="${MOB_IMG}${src.id}.png" data-local="${ITEMS_IMG}${src.id}_spawn_egg.png" ` +
             `onerror="__mcImgErr(this)" alt="" loading="lazy" draggable="false">`;
    }
    return `<img src="${ICON}${src.id}.png" data-local="${ITEMS_IMG}${src.id}.png" ` +
           `onerror="__mcImgErr(this)" alt="" loading="lazy" draggable="false">`;
  }

  /* ---- Level maths (Java Edition) ----------------------------------------
     Total XP banked to REACH a given level (cumulative from level 0):
       0-16 :  level^2 + 6*level
       17-31:  2.5*level^2 - 40.5*level + 360
       32+  :  4.5*level^2 - 162.5*level + 2220
     XP inside the bar to go from `level` to `level+1`:
       0-15 :  2*level + 7
       16-30:  5*level - 38
       31+  :  9*level - 158
  */
  function totalXp(level) {
    level = Math.max(0, Math.floor(level));
    if (level <= 16) return level * level + 6 * level;
    if (level <= 31) return 2.5 * level * level - 40.5 * level + 360;
    return 4.5 * level * level - 162.5 * level + 2220;
  }
  function xpToNext(level) {
    level = Math.max(0, Math.floor(level));
    if (level <= 15) return 2 * level + 7;
    if (level <= 30) return 5 * level - 38;
    return 9 * level - 158;
  }
  // Level reached (and progress into next bar) for a total banked XP.
  function levelForTotal(total) {
    total = Math.max(0, total);
    let lvl = 0;
    // rough analytic seed, then correct exactly against totalXp()
    if (total > 1507) lvl = Math.floor((162.5 + Math.sqrt(Math.max(0, 18 * total - 13553.75))) / 9);
    else if (total > 352) lvl = Math.floor((40.5 + Math.sqrt(Math.max(0, 10 * total - 1959.75))) / 5);
    else lvl = Math.floor(-3 + Math.sqrt(9 + total));
    lvl = Math.max(0, lvl);
    while (totalXp(lvl + 1) <= total) lvl++;
    while (lvl > 0 && totalXp(lvl) > total) lvl--;
    const into = total - totalXp(lvl);
    const bar = xpToNext(lvl);
    return { level: lvl, into: Math.round(into), bar: Math.round(bar), pct: bar ? into / bar : 0 };
  }

  /* ---- XP sources --------------------------------------------------------
     `xp` is the average orbs granted per action (used for the counts).
     `range` is the real min/max where it varies, shown for honesty. */
  const CATS = {
    mob:   { label: "Mobs" },
    ore:   { label: "Mining" },
    smelt: { label: "Smelting" },
    other: { label: "Other" },
  };

  const M = (id) => ({ type: "mob", id }); // mob render
  const I = (id) => ({ id });              // item sprite

  const SOURCES = [
    // ---- Mobs (orbs dropped when killed by a player) ----
    { name: "Ender Dragon (first kill)", cat: "mob", xp: 12000, note: "One-time. Respawns give 500.", icon: M("ender_dragon") },
    { name: "Ender Dragon (respawn)", cat: "mob", xp: 500, icon: M("ender_dragon") },
    { name: "Wither", cat: "mob", xp: 50, icon: M("wither") },
    { name: "Ravager", cat: "mob", xp: 20, icon: M("ravager") },
    { name: "Blaze", cat: "mob", xp: 10, note: "Great early XP farm in the Nether.", icon: M("blaze") },
    { name: "Guardian / Elder Guardian", cat: "mob", xp: 10, icon: M("guardian") },
    { name: "Evoker", cat: "mob", xp: 10, icon: M("evoker") },
    { name: "Zombie / Skeleton / Creeper", cat: "mob", xp: 5, note: "Standard hostile mob drop.", icon: M("creeper") },
    { name: "Spider / Cave Spider", cat: "mob", xp: 5, icon: M("spider") },
    { name: "Enderman", cat: "mob", xp: 5, icon: M("enderman") },
    { name: "Witch", cat: "mob", xp: 5, icon: M("witch") },
    { name: "Zombified Piglin / Piglin", cat: "mob", xp: 5, icon: M("zombified_piglin") },
    { name: "Wither Skeleton", cat: "mob", xp: 5, icon: M("wither_skeleton") },
    { name: "Ghast", cat: "mob", xp: 5, icon: M("ghast") },
    { name: "Shulker", cat: "mob", xp: 5, icon: M("shulker") },
    { name: "Slime / Magma Cube (large)", cat: "mob", xp: 4, range: [1, 4], note: "Bigger sizes drop more.", icon: M("slime") },
    { name: "Breed an animal", cat: "mob", xp: 4, range: [1, 7], note: "Orbs when a baby is born.", icon: M("cow") },
    { name: "Cow / Pig / Sheep / Chicken", cat: "mob", xp: 2, range: [1, 3], note: "Passive mob drop.", icon: M("pig") },

    // ---- Ore mining (orbs pop out directly, without Silk Touch) ----
    { name: "Diamond Ore", cat: "ore", xp: 5, range: [3, 7], icon: I("diamond_ore") },
    { name: "Emerald Ore", cat: "ore", xp: 5, range: [3, 7], icon: I("emerald_ore") },
    { name: "Nether Quartz Ore", cat: "ore", xp: 3.5, range: [2, 5], icon: I("nether_quartz_ore") },
    { name: "Lapis Lazuli Ore", cat: "ore", xp: 3.5, range: [2, 5], icon: I("lapis_ore") },
    { name: "Redstone Ore", cat: "ore", xp: 3, range: [1, 5], icon: I("redstone_ore") },
    { name: "Coal Ore", cat: "ore", xp: 1, range: [0, 2], icon: I("coal_ore") },
    { name: "Nether Gold Ore", cat: "ore", xp: 0.5, range: [0, 1], icon: I("nether_gold_ore") },
    { name: "Monster Spawner (mine)", cat: "ore", xp: 29, range: [15, 43], note: "Iron, gold & copper ore give XP only when smelted.", icon: I("spawner") },

    // ---- Smelting / cooking (orbs when you take the OUTPUT out) ----
    { name: "Smelt Gold ore / raw gold", cat: "smelt", xp: 1.0, icon: I("gold_ingot") },
    { name: "Smelt Cactus (green dye)", cat: "smelt", xp: 1.0, icon: I("green_dye") },
    { name: "Smelt Iron ore / raw iron", cat: "smelt", xp: 0.7, icon: I("iron_ingot") },
    { name: "Smelt Copper ore / raw copper", cat: "smelt", xp: 0.7, icon: I("copper_ingot") },
    { name: "Smelt Redstone ore", cat: "smelt", xp: 0.7, icon: I("redstone") },
    { name: "Cook meat / fish", cat: "smelt", xp: 0.35, note: "Beef, pork, chicken, mutton, cod, salmon…", icon: I("cooked_beef") },
    { name: "Smelt Clay (brick)", cat: "smelt", xp: 0.3, icon: I("brick") },
    { name: "Smelt Lapis / Quartz ore", cat: "smelt", xp: 0.2, icon: I("quartz") },
    { name: "Smelt Wood (charcoal)", cat: "smelt", xp: 0.15, icon: I("charcoal") },
    { name: "Smelt Sand (glass) / Cobble (stone)", cat: "smelt", xp: 0.1, icon: I("glass") },

    // ---- Other activities ----
    { name: "Bottle o' Enchanting (throw)", cat: "other", xp: 7, range: [3, 11], note: "Buy from a cleric villager.", icon: I("experience_bottle") },
    { name: "Trade with a villager", cat: "other", xp: 4.5, range: [3, 6], note: "Only trades that grant XP.", icon: I("emerald") },
    { name: "Catch a fish", cat: "other", xp: 3, range: [1, 6], icon: I("cod") },
  ];

  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const clampLvl = (v) => Math.max(0, Math.min(24791, Math.floor(v || 0)));

  /* ---- DOM ---- */
  const root = document.getElementById("mc-exp");
  if (!root) return;
  const $ = (id) => document.getElementById(id);

  const els = {
    modeBtns: [...root.querySelectorAll(".xp-mode-btn")],
    modes: [...root.querySelectorAll(".xp-mode")],
    // reach-a-level
    from: $("xpFrom"), to: $("xpTo"),
    need: $("xpNeed"), gained: $("xpGained"),
    bdFromLvl: $("xpBdFromLvl"), bdFrom: $("xpBdFrom"),
    bdToLvl: $("xpBdToLvl"), bdTo: $("xpBdTo"),
    bdNeed: $("xpBdNeed"),
    chart: $("xpChart"), refBody: $("xpRefBody"),
    filter: $("xpFilter"), sources: $("xpSources"), waysNeed: $("xpWaysNeed"),
    // xp-to-levels
    start: $("xpStart"), amount: $("xpAmount"),
    srcSel: $("xpSrcSel"), srcCount: $("xpSrcCount"), srcAdd: $("xpSrcAdd"), srcXp: $("xpSrcXp"),
    endLevel: $("xpEndLevel"), endGained: $("xpEndGained"),
    barFill: $("xpBarFill"), barText: $("xpBarText"),
  };

  let activeCat = "all";

  /* ---------- Mode switching ---------- */
  function setMode(mode) {
    els.modeBtns.forEach((b) => {
      const on = b.dataset.mode === mode;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    els.modes.forEach((m) => { m.hidden = m.dataset.mode !== mode; });
  }
  els.modeBtns.forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));

  /* ---------- Mode 1: reach a level ---------- */
  function renderSources(need) {
    els.sources.innerHTML = "";
    const list = activeCat === "all" ? SOURCES : SOURCES.filter((s) => s.cat === activeCat);
    const frag = document.createDocumentFragment();
    list.forEach((s) => {
      const count = need > 0 ? Math.max(1, Math.ceil(need / s.xp)) : 0;
      const card = document.createElement("div");
      card.className = "xp-src xp-src-" + s.cat;
      const per = s.range
        ? `${s.range[0]}–${s.range[1]} XP each (~${s.xp})`
        : `${s.xp} XP each`;
      card.innerHTML =
        `<span class="xp-src-ic" aria-hidden="true">${iconHtml(s.icon)}</span>` +
        `<div class="xp-src-body">` +
          `<span class="xp-src-count">${need > 0 ? "× " + fmt(count) : "—"}</span>` +
          `<span class="xp-src-name">${s.name}</span>` +
          `<span class="xp-src-per">${per}${s.note ? " · " + s.note : ""}</span>` +
        `</div>`;
      frag.appendChild(card);
    });
    els.sources.appendChild(frag);
  }

  // animated count-up for the big XP-needed figure
  let displayed = 0, animId = null;
  function animateNumber(target) {
    if (animId) cancelAnimationFrame(animId);
    const start = displayed, diff = target - start, t0 = performance.now();
    if (Math.abs(diff) < 1) { displayed = target; els.need.textContent = fmt(target); return; }
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 320);
      const eased = 1 - Math.pow(1 - t, 3);
      displayed = start + diff * eased;
      els.need.textContent = fmt(displayed);
      if (t < 1) animId = requestAnimationFrame(step);
      else { displayed = target; els.need.textContent = fmt(target); }
    };
    animId = requestAnimationFrame(step);
  }

  let lastFrom = 0, lastTo = 30;
  function calcReach() {
    const from = clampLvl(+els.from.value);
    const to = clampLvl(+els.to.value);
    lastFrom = from; lastTo = to;

    const totalFrom = totalXp(from);
    const totalTo = totalXp(to);
    const need = Math.max(0, to <= from ? 0 : totalTo - totalFrom);

    animateNumber(need);
    els.waysNeed.textContent = fmt(need);
    const g = Math.max(0, to - from);
    els.gained.textContent = `${g} level${g === 1 ? "" : "s"}`;

    els.bdFromLvl.textContent = fmt(from);
    els.bdToLvl.textContent = fmt(to);
    els.bdFrom.textContent = fmt(totalFrom);
    els.bdTo.textContent = fmt(totalTo);
    els.bdNeed.textContent = fmt(need);

    renderSources(need);
    drawCurve(from, to);
    highlightRef(from, to);
  }

  ["input", "change"].forEach((ev) => {
    els.from.addEventListener(ev, calcReach);
    els.to.addEventListener(ev, calcReach);
  });

  /* ---------- Quick-reference table (levels 0–100) ---------- */
  function buildRefTable() {
    if (!els.refBody) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i <= 100; i++) {
      const tr = document.createElement("tr");
      tr.dataset.lvl = String(i);
      tr.innerHTML = `<td>${i}</td><td>${fmt(totalXp(i))}</td><td>${fmt(xpToNext(i))}</td>`;
      frag.appendChild(tr);
    }
    els.refBody.appendChild(frag);
  }
  function highlightRef(from, to) {
    if (!els.refBody) return;
    els.refBody.querySelectorAll("tr").forEach((tr) => {
      const l = +tr.dataset.lvl;
      tr.classList.toggle("xp-ref-from", l === from);
      tr.classList.toggle("xp-ref-to", l === to && to !== from);
    });
  }

  /* ---------- XP curve (custom canvas, theme-matched, interactive) ---------- */
  const CURVE = { line: "#7abd6c", fill: "rgba(122,189,108,0.12)", from: "#ece7d6", to: "#f2b64a", grid: "rgba(255,255,255,0.06)", axis: "#8a8a8a", hover: "#c9ff9e" };
  let geom = null;                                  // last-drawn plot geometry, for hover mapping
  const hover = { active: false, level: 0, ax: 0, ay: 0, scale: 0, raf: null };
  let xpTip = null;                                 // floating tooltip element

  const pxFor = (l) => geom.padL + (l / geom.maxL) * geom.plotW;
  const pyFor = (xp) => geom.padT + geom.plotH - (xp / geom.maxXp) * geom.plotH;

  function renderChart() {
    const cv = els.chart;
    if (!cv) return;
    const wrap = cv.parentElement;
    const cssW = wrap.clientWidth, cssH = 240;
    if (cssW <= 0) return; // panel hidden; redrawn when shown
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(cssW * dpr);
    cv.height = Math.round(cssH * dpr);
    cv.style.width = cssW + "px";
    cv.style.height = cssH + "px";
    const x = cv.getContext("2d");
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, cssW, cssH);

    const from = lastFrom, to = lastTo;
    const maxL = Math.max(40, to + 8, from + 8);
    const maxXp = totalXp(maxL) || 1;
    const padL = 52, padR = 14, padT = 14, padB = 26;
    geom = { padL, padT, plotW: cssW - padL - padR, plotH: cssH - padT - padB, maxL, maxXp, cssW, cssH };

    // grid + y/x labels
    x.font = "11px 'Segoe UI', system-ui, sans-serif";
    x.fillStyle = CURVE.axis; x.strokeStyle = CURVE.grid; x.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gy = padT + (geom.plotH * i) / 4;
      x.beginPath(); x.moveTo(padL, gy); x.lineTo(cssW - padR, gy); x.stroke();
      const val = maxXp * (1 - i / 4);
      x.textAlign = "right"; x.textBaseline = "middle";
      x.fillText(val >= 1000 ? Math.round(val / 1000) + "k" : fmt(val), padL - 8, gy);
    }
    x.textAlign = "center"; x.textBaseline = "top";
    for (let i = 0; i <= 5; i++) { const lv = Math.round((maxL * i) / 5); x.fillText(lv, pxFor(lv), cssH - padB + 6); }

    // area + line
    x.beginPath(); x.moveTo(pxFor(0), pyFor(0));
    for (let l = 0; l <= maxL; l++) x.lineTo(pxFor(l), pyFor(totalXp(l)));
    x.lineTo(pxFor(maxL), pyFor(0)); x.closePath();
    x.fillStyle = CURVE.fill; x.fill();
    x.beginPath();
    for (let l = 0; l <= maxL; l++) { const X = pxFor(l), Y = pyFor(totalXp(l)); l === 0 ? x.moveTo(X, Y) : x.lineTo(X, Y); }
    x.strokeStyle = CURVE.line; x.lineWidth = 2.4; x.lineJoin = "round"; x.stroke();

    // from / to markers
    const mark = (lvl, color) => {
      const X = pxFor(lvl), Y = pyFor(totalXp(lvl));
      x.strokeStyle = "rgba(255,255,255,0.14)"; x.lineWidth = 1;
      x.beginPath(); x.moveTo(X, Y); x.lineTo(X, padT + geom.plotH); x.stroke();
      x.beginPath(); x.arc(X, Y, 5, 0, 7); x.fillStyle = color; x.fill();
      x.lineWidth = 2; x.strokeStyle = "#0d0d0d"; x.stroke();
    };
    mark(from, CURVE.from);
    if (to !== from) mark(to, CURVE.to);

    // hover crosshair + animated dot
    if (hover.scale > 0.02) {
      x.save();
      x.globalAlpha = Math.max(0, Math.min(1, hover.scale));
      x.strokeStyle = "rgba(122,189,108,0.4)"; x.lineWidth = 1;
      x.beginPath(); x.moveTo(hover.ax, padT); x.lineTo(hover.ax, padT + geom.plotH); x.stroke();
      x.beginPath(); x.arc(hover.ax, hover.ay, 9 * hover.scale, 0, 7); x.fillStyle = "rgba(125,255,43,0.22)"; x.fill();
      x.beginPath(); x.arc(hover.ax, hover.ay, 4.6 * hover.scale, 0, 7); x.fillStyle = CURVE.hover; x.fill();
      x.lineWidth = 2; x.strokeStyle = "#0d0d0d"; x.stroke();
      x.restore();
    }
  }

  // public entry used by calcReach: store levels, keep hover in range, redraw
  function drawCurve(from, to) {
    lastFrom = from; lastTo = to;
    renderChart();
    if (geom && hover.level > geom.maxL) hover.level = geom.maxL;
  }

  function positionTip() {
    if (!xpTip || !geom) return;
    xpTip.style.opacity = hover.active ? "1" : "0";
    if (hover.scale < 0.02) return;
    const lx = Math.max(46, Math.min(geom.cssW - 46, hover.ax));
    xpTip.style.left = lx + "px";
    xpTip.style.top = hover.ay + "px";
  }

  function tickHover() {
    const tx = geom ? pxFor(hover.level) : hover.ax;
    const ty = geom ? pyFor(totalXp(hover.level)) : hover.ay;
    const ts = hover.active ? 1 : 0;
    hover.ax += (tx - hover.ax) * 0.3;
    hover.ay += (ty - hover.ay) * 0.3;
    hover.scale += (ts - hover.scale) * 0.22;
    renderChart();
    positionTip();
    const settled = Math.abs(tx - hover.ax) < 0.4 && Math.abs(ty - hover.ay) < 0.4 && Math.abs(ts - hover.scale) < 0.02;
    if (!settled) { hover.raf = requestAnimationFrame(tickHover); return; }
    hover.ax = tx; hover.ay = ty; hover.scale = ts; hover.raf = null;
    renderChart(); positionTip();
  }
  const startHover = () => { if (!hover.raf) hover.raf = requestAnimationFrame(tickHover); };

  function initChart() {
    const cv = els.chart;
    if (!cv) return;
    xpTip = document.createElement("div");
    xpTip.className = "xp-tip";
    xpTip.setAttribute("aria-hidden", "true");
    cv.parentElement.appendChild(xpTip);

    const onMove = (e) => {
      if (!geom) return;
      const rect = cv.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      let lvl = Math.round(((mx - geom.padL) / geom.plotW) * geom.maxL);
      lvl = Math.max(0, Math.min(geom.maxL, lvl));
      if (!hover.active) { hover.ax = pxFor(lvl); hover.ay = pyFor(totalXp(lvl)); } // pop in at target
      hover.active = true;
      hover.level = lvl;
      xpTip.innerHTML = `<b>Level ${lvl}</b><span>${fmt(totalXp(lvl))} XP</span>`;
      startHover();
    };
    const onLeave = () => { hover.active = false; startHover(); };
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerdown", onMove);
    cv.addEventListener("pointerleave", onLeave);
    cv.addEventListener("pointercancel", onLeave);

    // the curve lives in a <details>; redraw when it's expanded (0-width while closed)
    const sec = document.getElementById("xpCurveSec");
    if (sec) sec.addEventListener("toggle", () => { if (sec.open) drawCurve(lastFrom, lastTo); });
  }

  // redraw when the panel becomes visible / the window resizes
  window.addEventListener("resize", () => drawCurve(lastFrom, lastTo));

  // category filter chips
  if (els.filter) {
    const chips = [["all", "All"], ...Object.keys(CATS).map((k) => [k, CATS[k].label])];
    chips.forEach(([key, label], i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "xp-chip" + (i === 0 ? " on" : "");
      b.textContent = label;
      b.dataset.cat = key;
      b.addEventListener("click", () => {
        activeCat = key;
        els.filter.querySelectorAll(".xp-chip").forEach((c) => c.classList.toggle("on", c === b));
        calcReach();
      });
      els.filter.appendChild(b);
    });
  }

  /* ---------- Mode 2: XP to levels ---------- */
  // populate the source picker
  if (els.srcSel) {
    Object.keys(CATS).forEach((catKey) => {
      const group = document.createElement("optgroup");
      group.label = CATS[catKey].label;
      SOURCES.filter((s) => s.cat === catKey).forEach((s, idx) => {
        const globalIdx = SOURCES.indexOf(s);
        const o = document.createElement("option");
        o.value = String(globalIdx);
        o.textContent = `${s.name} (${s.xp} XP)`;
        group.appendChild(o);
      });
      els.srcSel.appendChild(group);
    });
  }

  function updateSrcXp() {
    const s = SOURCES[+els.srcSel.value];
    const n = Math.max(0, Math.floor(+els.srcCount.value || 0));
    const xp = s ? s.xp * n : 0;
    els.srcXp.textContent = `= ${fmt(xp)} XP`;
    return xp;
  }
  function calcToLevels() {
    const start = clampLvl(+els.start.value);
    const amount = Math.max(0, Math.floor(+els.amount.value || 0));
    const res = levelForTotal(totalXp(start) + amount);
    els.endLevel.textContent = fmt(res.level);
    const g = res.level - start;
    els.endGained.textContent = `+${g} level${g === 1 ? "" : "s"} from ${fmt(amount)} XP`;
    const pct = Math.max(0, Math.min(100, res.pct * 100));
    els.barFill.style.width = pct.toFixed(1) + "%";
    els.barText.textContent = `${res.into} / ${res.bar} into level ${res.level + 1}`;
  }

  if (els.srcSel) {
    els.srcSel.addEventListener("change", updateSrcXp);
    els.srcCount.addEventListener("input", updateSrcXp);
    els.srcAdd.addEventListener("click", () => {
      const xp = updateSrcXp();
      els.amount.value = String(Math.max(0, Math.floor(+els.amount.value || 0)) + Math.round(xp));
      calcToLevels();
    });
  }
  ["input", "change"].forEach((ev) => {
    els.start.addEventListener(ev, calcToLevels);
    els.amount.addEventListener(ev, calcToLevels);
  });

  /* ---------- Themed number steppers ----------
     Swap the native spin buttons for on-theme up/down steppers. Moving the
     input into a wrapper keeps its existing listeners; each step dispatches an
     'input' event so the calculators recompute. Press-and-hold repeats. */
  function stepInput(inp, dir) {
    const step = Number(inp.step) || 1;
    const min = inp.min !== "" ? Number(inp.min) : -Infinity;
    const max = inp.max !== "" ? Number(inp.max) : Infinity;
    let v = Number(inp.value);
    if (!isFinite(v)) v = 0;
    v = Math.min(max, Math.max(min, v + dir * step));
    inp.value = String(v);
    inp.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function enhanceNumberInputs() {
    const CHEV = {
      up: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg>',
      dn: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    };
    root.querySelectorAll('input[type="number"]').forEach((inp) => {
      if (inp.closest(".xp-num")) return;
      const wrap = document.createElement("div");
      wrap.className = "xp-num";
      inp.parentNode.insertBefore(wrap, inp);
      wrap.appendChild(inp);
      const stepper = document.createElement("div");
      stepper.className = "xp-stepper";
      [[1, "up", "Increase"], [-1, "dn", "Decrease"]].forEach(([dir, glyph, label]) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "xp-step";
        b.tabIndex = -1;
        b.setAttribute("aria-label", label);
        b.innerHTML = CHEV[glyph];
        let hold, rep;
        const stop = () => { clearTimeout(hold); clearInterval(rep); };
        b.addEventListener("pointerdown", (e) => {
          e.preventDefault();
          stepInput(inp, dir);
          hold = setTimeout(() => { rep = setInterval(() => stepInput(inp, dir), 65); }, 340);
        });
        ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => b.addEventListener(ev, stop));
        stepper.appendChild(b);
      });
      wrap.appendChild(stepper);
    });
  }

  /* ---------- Init ---------- */
  enhanceNumberInputs();
  buildRefTable();
  initChart();
  calcReach();
  if (els.srcSel) { updateSrcXp(); calcToLevels(); }
})();
