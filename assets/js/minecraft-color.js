/* Minecraft Colour Codes + Gradient Generator
   -------------------------------------------
   Write text with & / § codes, see it rendered with Minecraft's exact colours,
   and check it against the real character limit of wherever it's going (chat,
   anvil, sign, book, MOTD, team prefix...). Every context also gets a preview
   drawn to look like that part of the game.

   Accuracy notes (all Java Edition):
   - The 16 legacy colours use Mojang's own foreground AND shadow values. The
     shadow is the colour >> 2 per channel, except gold, whose shadow is derived
     from (170,170,0) rather than (255,170,0) - that's the `if (i == 6) k += 85`
     special case in the vanilla font colour table, so gold's shadow is #2A2A00.
   - Custom hex colours (&#RRGGBB) shadow as (c & 0xFC) >> 2 per channel, the
     same maths the game uses for RGB text.
   - A colour code RESETS all formatting (bold/italic/...), which is why the
     gradient builder re-emits the format codes after every colour.
   - Line widths are measured with the vanilla font's glyph advance table, so
     the sign (90 px/line) and book (114 px, 14 lines) limits are the real ones
     rather than a character count.

   Class/id contract is with minecraft-tools/index.html + minecraft-color.css. */

(() => {
  "use strict";

  const root = document.getElementById("mc-color");
  if (!root) return;
  const $ = (id) => document.getElementById(id);

  /* ---------- The 16 legacy colours (fg + drop-shadow) ---------- */
  const COLORS = [
    { code: "0", name: "Black",        id: "black",        hex: "#000000", shadow: "#000000" },
    { code: "1", name: "Dark Blue",    id: "dark_blue",    hex: "#0000AA", shadow: "#00002A" },
    { code: "2", name: "Dark Green",   id: "dark_green",   hex: "#00AA00", shadow: "#002A00" },
    { code: "3", name: "Dark Aqua",    id: "dark_aqua",    hex: "#00AAAA", shadow: "#002A2A" },
    { code: "4", name: "Dark Red",     id: "dark_red",     hex: "#AA0000", shadow: "#2A0000" },
    { code: "5", name: "Dark Purple",  id: "dark_purple",  hex: "#AA00AA", shadow: "#2A002A" },
    { code: "6", name: "Gold",         id: "gold",         hex: "#FFAA00", shadow: "#2A2A00" },
    { code: "7", name: "Gray",         id: "gray",         hex: "#AAAAAA", shadow: "#2A2A2A" },
    { code: "8", name: "Dark Gray",    id: "dark_gray",    hex: "#555555", shadow: "#151515" },
    { code: "9", name: "Blue",         id: "blue",         hex: "#5555FF", shadow: "#15153F" },
    { code: "a", name: "Green",        id: "green",        hex: "#55FF55", shadow: "#153F15" },
    { code: "b", name: "Aqua",         id: "aqua",         hex: "#55FFFF", shadow: "#153F3F" },
    { code: "c", name: "Red",          id: "red",          hex: "#FF5555", shadow: "#3F1515" },
    { code: "d", name: "Light Purple", id: "light_purple", hex: "#FF55FF", shadow: "#3F153F" },
    { code: "e", name: "Yellow",       id: "yellow",       hex: "#FFFF55", shadow: "#3F3F15" },
    { code: "f", name: "White",        id: "white",        hex: "#FFFFFF", shadow: "#3F3F3F" },
  ];
  const BY_CODE = {};
  const BY_HEX = {};
  COLORS.forEach((c) => { BY_CODE[c.code] = c; BY_HEX[c.hex.toUpperCase()] = c; });

  const FORMATS = [
    { code: "l", key: "bold",   name: "Bold",          mm: "bold" },
    { code: "o", key: "italic", name: "Italic",        mm: "italic" },
    { code: "n", key: "under",  name: "Underline",     mm: "underlined" },
    { code: "m", key: "strike", name: "Strikethrough", mm: "strikethrough" },
    { code: "k", key: "obf",    name: "Obfuscated",    mm: "obfuscated" },
  ];
  const FMT_BY_CODE = {};
  FORMATS.forEach((f) => { FMT_BY_CODE[f.code] = f; });
  const FMT_KEYS = FORMATS.map((f) => f.key);

  /* ---------- Vanilla font metrics ----------
     Glyph advance in pixels (glyph width + the 1 px gap). Anything outside this
     table (accents, CJK, emoji) is measured as 6, the default advance. Bold
     adds 1 px to every glyph. */
  const WIDTH = (() => {
    const w = {};
    const set = (chars, n) => { for (const c of chars) w[c] = n; };
    set("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789", 6);
    set("#$%&+-/=?^_\\", 6);
    set(" ", 4);
    set("!,.:;|", 2);
    set("'`", 3);
    set("[]It", 4);
    set('"()*<>fk', 5);
    set("{}", 5);
    set("l", 3);
    set("i", 2);
    set("@~", 7);
    return w;
  })();
  const charWidth = (c, bold) => (WIDTH[c] === undefined ? 6 : WIDTH[c]) + (bold ? 1 : 0);
  const lineWidth = (chars) => chars.reduce((n, ch) => n + charWidth(ch.c, ch.bold), 0);

  /* Obfuscated text swaps in a random glyph of the SAME width, so the line
     never jitters - same as the game. */
  const OBF_BY_W = {};
  for (const c of "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789") {
    const w = charWidth(c, false);
    if (!OBF_BY_W[w]) OBF_BY_W[w] = [];
    OBF_BY_W[w].push(c);
  }
  function randObf(w) {
    const pool = OBF_BY_W[w] || OBF_BY_W[6];
    return pool[(Math.random() * pool.length) | 0];
  }

  /* ---------- Where the text is going ----------
     wrap      : line width in Minecraft pixels (0 = the game doesn't wrap here)
     maxLines  : how many lines that surface shows (0 = unlimited)
     limit     : { kind:"chars", max } counts the RAW string, codes included
                 { kind:"px", max } measures each line with the font metrics */
  const CONTEXTS = {
    chat: {
      label: "Chat", view: "chat", defColor: "#FFFFFF", shadow: true, resetPerLine: true,
      wrap: 320, maxLines: 0, limit: { kind: "chars", max: 256 },
      hint: "One line here = one chat message.",
      note: "The Java chat box takes 256 characters, colour codes included. Vanilla clients can't type §, so & codes only work through a plugin (or /tellraw). Chat wraps at 320 px.",
    },
    anvil: {
      label: "Anvil", view: "anvil", defColor: "#FFFFFF", shadow: true, resetPerLine: true,
      wrap: 0, maxLines: 1, limit: { kind: "chars", max: 50 },
      hint: "Item names are a single line.",
      note: "Renaming in an anvil is capped at 50 characters since 1.14 (it was 35 before), and the codes count towards it. That's why gradients eat the limit fast: every letter carries its own colour code.",
    },
    sign: {
      label: "Sign", view: "sign", defColor: "#000000", shadow: false, resetPerLine: true,
      wrap: 0, maxLines: 4, limit: { kind: "px", max: 90 },
      hint: "Up to 4 lines, one per row.",
      note: "Signs aren't limited by characters but by width: the edit screen stops you at 90 pixels per line, 4 lines a side. Narrow letters like i and l cost 2-3 px, most cost 6, and bold adds 1 px each.",
    },
    book: {
      label: "Book", view: "book", defColor: "#000000", shadow: false, resetPerLine: false,
      wrap: 114, maxLines: 14, limit: { kind: "px", max: 114 },
      hint: "Text flows and wraps like a real page.",
      note: "A written-book page is 114 pixels wide and 14 lines tall, and the page itself holds up to 1024 bytes. Text wraps automatically, so only the page height and the byte budget can stop you.",
    },
    motd: {
      label: "Server MOTD", view: "motd", defColor: "#AAAAAA", shadow: true, resetPerLine: false,
      wrap: 270, maxLines: 2, limit: { kind: "chars", max: 59 },
      hint: "Two lines, exactly like the server list.",
      note: "The motd in server.properties is read as one line and vanilla trims it at 59 characters, so write § as \\u00A7 and the line break as \\n. The server list shows two lines under the server name.",
    },
    team: {
      label: "Nametag", view: "nametag", defColor: "#FFFFFF", shadow: true, resetPerLine: true,
      wrap: 0, maxLines: 1, limit: { kind: "chars", max: 64 },
      hint: "This becomes the prefix in front of the name.",
      note: "A scoreboard team prefix or suffix takes 64 characters each in 1.13+ (16 before that). The prefix shows above the player's head, in the tab list and in front of their chat name.",
    },
    item: {
      label: "Item & lore", view: "item", defColor: "#FFFFFF", shadow: true, resetPerLine: true,
      wrap: 0, maxLines: 0, limit: { kind: "none" },
      hint: "Line 1 is the item name, the rest are lore lines.",
      note: "Item names and lore set with commands have no length limit of their own; the tooltip just grows. A whole command typed in chat is still capped at 256 characters (32,500 from a command block).",
    },
    plain: {
      label: "Plain text", view: "plain", defColor: "#FFFFFF", shadow: true, resetPerLine: false,
      wrap: 0, maxLines: 0, limit: { kind: "none" },
      hint: "Just the text, nothing around it.",
      note: "No limit here - this is the raw look of the text, on its own. Use the backdrop buttons to check it against a dark GUI, a bright sky or a grey panel.",
    },
  };

  const GRADIENTS = [
    { name: "Fire",    stops: ["#FFF200", "#FF7A00", "#E01B1B"] },
    { name: "Ocean",   stops: ["#00E5FF", "#0055FF"] },
    { name: "Poison",  stops: ["#C6FF3D", "#0F9B4F"] },
    { name: "Sunset",  stops: ["#FF5F6D", "#FFC371"] },
    { name: "Vapor",   stops: ["#FF6AD5", "#8A2BE2", "#26C6DA"] },
    { name: "Gold",    stops: ["#FFF3A8", "#E09B24"] },
    { name: "Ice",     stops: ["#FFFFFF", "#8BD9FF", "#3B6CFF"] },
    { name: "Blood",   stops: ["#FF4B4B", "#5E0000"] },
    { name: "Rainbow", stops: ["#FF0000", "#FF9900", "#FFF200", "#33DD00", "#00E5FF", "#3355FF", "#CC00FF"] },
    { name: "Fade",    stops: ["#FFFFFF", "#4A4A4A"] },
  ];

  /* ---------- Parsing ---------- */
  const blank = (color) => ({ color: color, bold: false, italic: false, under: false, strike: false, obf: false });
  const isCodeChar = (c) => c === "&" || c === "§";

  // Parse one line of &-coded text into styled characters.
  function parseLine(text, defColor, start) {
    const chars = [];
    let st = start ? Object.assign({}, start) : blank(defColor);
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (isCodeChar(ch) && i + 1 < text.length) {
        const nx = text[i + 1];
        // &#RRGGBB - the hex form most plugins accept
        if (nx === "#" && /^[0-9a-f]{6}$/i.test(text.substr(i + 2, 6))) {
          st = blank("#" + text.substr(i + 2, 6).toUpperCase());
          i += 7;
          continue;
        }
        // &x&R&R&G&G&B&B - the raw Spigot/BungeeCord form
        if ((nx === "x" || nx === "X") && /^[&§][xX](?:[&§][0-9a-fA-F]){6}$/.test(text.substr(i, 14))) {
          let hex = "";
          for (let k = 0; k < 6; k++) hex += text[i + 3 + k * 2];
          st = blank("#" + hex.toUpperCase());
          i += 13;
          continue;
        }
        const code = nx.toLowerCase();
        if (BY_CODE[code]) {           // a colour also clears formatting
          st = blank(BY_CODE[code].hex);
          i++;
          continue;
        }
        if (code === "r") {
          st = blank(defColor);
          i++;
          continue;
        }
        if (FMT_BY_CODE[code]) {
          st = Object.assign({}, st);
          st[FMT_BY_CODE[code].key] = true;
          i++;
          continue;
        }
        // not a real code, so it's just an ampersand
      }
      chars.push(Object.assign({ c: ch }, st));
    }
    return { chars: chars, end: st };
  }

  // Parse the whole box. Surfaces made of separate strings (signs, chat) start
  // each line clean; ones that are a single string (books, MOTD) carry style on.
  function parseDoc(text, ctx) {
    const out = [];
    let carry = null;
    text.split("\n").forEach((line) => {
      const r = parseLine(line, ctx.defColor, ctx.resetPerLine ? null : carry);
      out.push(r.chars);
      carry = r.end;
    });
    return out;
  }

  // Greedy word wrap on font-metric width, breaking mid-word only when a single
  // word can't fit - the same result the game's text splitter gives.
  function wrapChars(chars, maxPx) {
    if (!maxPx) return [chars];
    const lines = [];
    let cur = [], w = 0, lastSpace = -1;
    for (const ch of chars) {
      const cw = charWidth(ch.c, ch.bold);
      if (w + cw > maxPx && cur.length) {
        if (lastSpace > 0) {
          const rest = cur.slice(lastSpace + 1);
          lines.push(cur.slice(0, lastSpace));
          cur = rest;
        } else {
          lines.push(cur);
          cur = [];
        }
        w = lineWidth(cur);
        lastSpace = -1;
        for (let k = 0; k < cur.length; k++) if (cur[k].c === " ") lastSpace = k;
      }
      if (ch.c === " ") lastSpace = cur.length;
      cur.push(ch);
      w += cw;
    }
    lines.push(cur);
    return lines;
  }

  /* ---------- Rendering ---------- */
  function shadowOf(hex) {
    const known = BY_HEX[hex.toUpperCase()];
    if (known) return known.shadow;
    const n = parseInt(hex.slice(1), 16);
    const ch = (v) => (((v & 0xfc) >> 2) & 0xff).toString(16).padStart(2, "0");
    return "#" + ch((n >> 16) & 0xff) + ch((n >> 8) & 0xff) + ch(n & 0xff);
  }
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const sameStyle = (a, b) =>
    a.color === b.color && FMT_KEYS.every((k) => a[k] === b[k]);

  function classOf(st) {
    let c = "cc-c";
    if (st.bold) c += " cc-b";
    if (st.italic) c += " cc-i";
    if (st.under) c += " cc-u";
    if (st.strike) c += " cc-s";
    return c;
  }
  function styleOf(st) {
    return "color:" + st.color + ";--cc-shadow:" + shadowOf(st.color);
  }

  // Styled characters -> HTML. Runs of identical style collapse into one span;
  // obfuscated characters each get their own so they can be animated.
  function toHtml(chars) {
    if (!chars.length) return "&#8203;";
    let out = "", i = 0;
    while (i < chars.length) {
      const st = chars[i];
      if (st.obf) {
        const w = charWidth(st.c, st.bold);
        out += '<span class="' + classOf(st) + ' cc-obf" style="' + styleOf(st) + '" data-w="' + w + '">' +
               esc(randObf(w)) + "</span>";
        i++;
        continue;
      }
      let j = i, txt = "";
      while (j < chars.length && !chars[j].obf && sameStyle(chars[j], st)) { txt += chars[j].c; j++; }
      out += '<span class="' + classOf(st) + '" style="' + styleOf(st) + '">' + esc(txt) + "</span>";
      i = j;
    }
    return out;
  }

  /* ---------- Outputs ---------- */
  const stripCodes = (text) =>
    parseDoc(text, CONTEXTS.plain).map((l) => l.map((c) => c.c).join("")).join("\n");

  const toAmp = (text) => text.replace(/§/g, "&");
  const toSection = (text, spigotX) => {
    let s = text.replace(/&/g, "§");
    if (spigotX) {
      s = s.replace(/§#([0-9a-fA-F]{6})/g, (_, hex) =>
        "§x" + hex.split("").map((c) => "§" + c.toLowerCase()).join(""));
    }
    return s;
  };
  const toEscaped = (text, spigotX) =>
    toSection(text, spigotX).replace(/§/g, "\\u00A7").replace(/\n/g, "\\n");

  // MiniMessage. Decorations aren't cleared by a colour tag, so <reset> goes in
  // whenever something has to be switched OFF, then the live tags are re-opened.
  function toMiniMessage(text, ctx) {
    const lines = parseDoc(text, ctx);
    const escMM = (s) => s.replace(/</g, "\\<");
    return lines
      .map((chars) => {
        let out = "", prev = null, i = 0;
        while (i < chars.length) {
          const st = chars[i];
          let j = i, txt = "";
          while (j < chars.length && sameStyle(chars[j], st)) { txt += chars[j].c; j++; }
          const turnedOff = prev && FMT_KEYS.some((k) => prev[k] && !st[k]);
          const open = [];
          if (!prev || turnedOff) {
            if (prev) out += "<reset>";
            if (st.color !== ctx.defColor || !prev) open.push(tagFor(st.color));
            FMT_KEYS.forEach((k, n) => { if (st[k]) open.push("<" + FORMATS[n].mm + ">"); });
          } else {
            if (st.color !== prev.color) open.push(tagFor(st.color));
            FMT_KEYS.forEach((k, n) => { if (st[k] && !prev[k]) open.push("<" + FORMATS[n].mm + ">"); });
          }
          out += open.join("") + escMM(txt);
          prev = st;
          i = j;
        }
        return out;
      })
      .join("<newline>");
  }
  function tagFor(hex) {
    const known = BY_HEX[hex.toUpperCase()];
    return known ? "<" + known.id + ">" : "<" + hex.toLowerCase() + ">";
  }

  // Text component JSON, the format /tellraw, item names and lore all take.
  function toJson(text, ctx) {
    const lines = parseDoc(text, ctx);
    const extra = [];
    lines.forEach((chars, li) => {
      if (li) extra.push({ text: "\n" });
      let i = 0;
      while (i < chars.length) {
        const st = chars[i];
        let j = i, txt = "";
        while (j < chars.length && sameStyle(chars[j], st)) { txt += chars[j].c; j++; }
        const part = { text: txt };
        const known = BY_HEX[st.color.toUpperCase()];
        part.color = known ? known.id : st.color.toLowerCase();
        if (st.bold) part.bold = true;
        if (st.italic) part.italic = true;
        if (st.under) part.underlined = true;
        if (st.strike) part.strikethrough = true;
        if (st.obf) part.obfuscated = true;
        extra.push(part);
        i = j;
      }
    });
    return JSON.stringify(extra.length === 1 ? extra[0] : { text: "", extra: extra });
  }

  /* ---------- Gradients ---------- */
  const hexToRgb = (h) => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const rgbToHex = (r, g, b) =>
    "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0").toUpperCase()).join("");

  // Even sRGB blend across the stops, matching what MiniMessage's <gradient> does.
  function gradientAt(stops, t) {
    if (stops.length === 1) return stops[0];
    const x = Math.max(0, Math.min(1, t)) * (stops.length - 1);
    const i = Math.min(stops.length - 2, Math.floor(x));
    const f = x - i;
    const a = hexToRgb(stops[i]), b = hexToRgb(stops[i + 1]);
    return rgbToHex(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f);
  }

  /* Rewrite the text with a per-character hex colour. Existing colours are
     dropped, formatting is kept - and because a colour code clears formatting,
     every format code has to be written again after each colour. */
  function applyGradient(text, stops, opts) {
    return text
      .split("\n")
      .map((line) => {
        const chars = parseLine(line, "#FFFFFF", null).chars;
        const paint = chars.filter((c) => opts.spaces || c.c !== " ");
        const total = Math.max(1, paint.length - 1);
        let out = "", n = 0, lastColor = null, lastFmt = null;
        chars.forEach((ch) => {
          const skip = !opts.spaces && ch.c === " ";
          const color = skip ? lastColor : gradientAt(stops, total ? n / total : 0);
          const fmt = FMT_KEYS.map((k) => (ch[k] ? "1" : "0")).join("");
          if (!skip && color !== lastColor) {
            out += "&" + color.toLowerCase();
            lastColor = color;
            lastFmt = null;               // the colour just cleared formatting
          }
          if (fmt !== lastFmt) {
            FMT_KEYS.forEach((k, i) => { if (ch[k]) out += "&" + FORMATS[i].code; });
            lastFmt = fmt;
          }
          out += ch.c;
          if (!skip) n++;
        });
        return out;
      })
      .join("\n");
  }

  /* ---------- Elements ---------- */
  const input = $("ccInput");
  const els = {
    palette: $("ccPalette"), formats: $("ccFormats"), ctxRow: $("ccCtx"),
    hint: $("ccHint"), note: $("ccNote"), meter: $("ccMeter"), warn: $("ccWarn"),
    stats: $("ccStats"), views: $("ccViews"),
    chatLines: $("ccChatLines"), chatInput: $("ccChatInput"),
    motd: $("ccMotd"), sign: $("ccSign"), book: $("ccBook"), bookLines: $("ccBookLines"),
    anvil: $("ccAnvil"), anvilOut: $("ccAnvilOut"),
    tipName: $("ccTipName"), tipLore: $("ccTipLore"),
    nametag: $("ccNametag"), tabName: $("ccTabName"), chatName: $("ccChatName"),
    plain: $("ccPlain"),
    gradStops: $("ccGradStops"), gradAdd: $("ccGradAdd"), gradPresets: $("ccGradPresets"),
    gradApply: $("ccGradApply"), gradBar: $("ccGradBar"), gradSpaces: $("ccGradSpaces"),
    gradRev: $("ccGradRev"), gradCount: $("ccGradCount"),
    spigotX: $("ccSpigotX"), signGlow: $("ccSignGlow"), plainShadow: $("ccPlainShadow"),
  };

  const state = {
    ctx: "chat",
    stops: ["#FFF200", "#FF7A00", "#E01B1B"],
    backdrop: "dark",
  };

  /* ---------- Caret-aware insert ---------- */
  function insert(code) {
    const s = input.selectionStart, e = input.selectionEnd;
    const v = input.value;
    input.value = v.slice(0, s) + code + v.slice(e);
    const pos = s + code.length;
    input.focus();
    input.setSelectionRange(pos, pos);
    update();
  }

  /* ---------- Palette / formats / contexts ---------- */
  root.querySelectorAll(".cc-sw[data-code]").forEach((b) => {
    b.addEventListener("click", () => insert("&" + b.dataset.code));
  });
  root.querySelectorAll(".cc-fmt[data-code]").forEach((b) => {
    b.addEventListener("click", () => insert("&" + b.dataset.code));
  });
  // click a swatch's hex to copy it instead of inserting the code
  root.querySelectorAll(".cc-sw-hex").forEach((h) => {
    h.addEventListener("click", (e) => {
      e.stopPropagation();
      copy(h.textContent.trim(), h);
    });
  });

  root.querySelectorAll(".cc-ctx[data-ctx]").forEach((b) => {
    b.addEventListener("click", () => {
      state.ctx = b.dataset.ctx;
      root.querySelectorAll(".cc-ctx").forEach((o) => {
        const on = o === b;
        o.classList.toggle("on", on);
        o.setAttribute("aria-selected", on ? "true" : "false");
      });
      update();
    });
  });

  root.querySelectorAll(".cc-bd[data-bd]").forEach((b) => {
    b.addEventListener("click", () => {
      state.backdrop = b.dataset.bd;
      root.querySelectorAll(".cc-bd").forEach((o) => o.classList.toggle("on", o === b));
      if (els.plain) els.plain.parentElement.dataset.bd = state.backdrop;
    });
  });

  root.querySelectorAll("[data-sample]").forEach((b) => {
    b.addEventListener("click", () => {
      input.value = b.dataset.sample;
      update();
      input.focus();
    });
  });

  const clearBtn = $("ccClear");
  if (clearBtn) clearBtn.addEventListener("click", () => { input.value = ""; update(); input.focus(); });

  const stripBtn = $("ccStrip");
  if (stripBtn) stripBtn.addEventListener("click", () => { input.value = stripCodes(input.value); update(); input.focus(); });

  /* ---------- Copy ---------- */
  function copy(text, btn) {
    const done = () => {
      if (!btn) return;
      const old = btn.dataset.label || btn.textContent;
      btn.dataset.label = old;
      btn.textContent = "Copied";
      btn.classList.add("ok");
      clearTimeout(btn._t);
      btn._t = setTimeout(() => { btn.textContent = old; btn.classList.remove("ok"); }, 1200);
    };
    /* writeText rejects with NotAllowedError when the document isn't focused,
       and by the time that rejection lands the click gesture has expired, so
       execCommand can't rescue it either. Check focus up front and take the
       synchronous path instead. */
    if (navigator.clipboard && navigator.clipboard.writeText && document.hasFocus()) {
      navigator.clipboard.writeText(text).then(done, () => fallback(text, done));
    } else fallback(text, done);
  }
  function fallback(text, done) {
    const prev = document.activeElement;
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;left:-9999px";
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); done(); } catch (_) {}
    document.body.removeChild(ta);
    if (prev && prev.focus) prev.focus();   // give the caret back to the editor
  }
  /* NB: the attribute is `data-cc-copy`, not `data-copy`. The Lookup tool is
     loaded on this same page and delegates a document-level click handler on
     [data-copy] that copies the attribute's VALUE, so sharing the name made
     every button here copy the literal string "ccOutJson". */
  root.querySelectorAll("[data-cc-copy]").forEach((b) => {
    b.addEventListener("click", () => {
      const target = $(b.dataset.ccCopy);
      if (target) copy(target.textContent, b);
    });
  });

  /* ---------- Gradient builder ---------- */
  function drawStops() {
    els.gradStops.innerHTML = "";
    state.stops.forEach((hex, i) => {
      const wrap = document.createElement("span");
      wrap.className = "cc-stop";
      const inp = document.createElement("input");
      inp.type = "color";
      inp.value = hex;
      inp.setAttribute("aria-label", "Gradient colour " + (i + 1));
      inp.addEventListener("input", () => { state.stops[i] = inp.value.toUpperCase(); drawBar(); });
      wrap.appendChild(inp);
      if (state.stops.length > 2) {
        const del = document.createElement("button");
        del.type = "button";
        del.className = "cc-stop-x";
        del.title = "Remove this colour";
        del.setAttribute("aria-label", "Remove gradient colour " + (i + 1));
        del.innerHTML = "&times;";
        del.addEventListener("click", () => { state.stops.splice(i, 1); drawStops(); });
        wrap.appendChild(del);
      }
      els.gradStops.appendChild(wrap);
    });
    drawBar();
  }
  function drawBar() {
    els.gradBar.style.background = "linear-gradient(90deg," + state.stops.join(",") + ")";
    // how many characters the codes will add
    const plain = stripCodes(input.value).replace(/\n/g, "");
    const n = els.gradSpaces && els.gradSpaces.checked ? plain.length : plain.replace(/ /g, "").length;
    els.gradCount.textContent = n ? "applying costs +" + n * 8 + " characters" : "";
  }
  if (els.gradAdd) {
    els.gradAdd.addEventListener("click", () => {
      if (state.stops.length >= 8) return;
      state.stops.push(gradientAt(state.stops, 0.5));
      drawStops();
    });
  }
  if (els.gradRev) els.gradRev.addEventListener("click", () => { state.stops.reverse(); drawStops(); });
  if (els.gradSpaces) els.gradSpaces.addEventListener("change", drawBar);
  if (els.gradPresets) {
    GRADIENTS.forEach((g) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "cc-preset";
      b.title = g.name;
      b.innerHTML = '<i style="background:linear-gradient(90deg,' + g.stops.join(",") + ')"></i><span>' + g.name + "</span>";
      b.addEventListener("click", () => { state.stops = g.stops.slice(); drawStops(); });
      els.gradPresets.appendChild(b);
    });
  }
  if (els.gradApply) {
    els.gradApply.addEventListener("click", () => {
      if (!input.value.trim()) input.value = "Your text here";
      input.value = applyGradient(input.value, state.stops, {
        spaces: !!(els.gradSpaces && els.gradSpaces.checked),
      });
      update();
    });
  }

  /* ---------- Limit meter ---------- */
  function meterRow(label, used, max, unit) {
    const pct = Math.min(100, (used / max) * 100);
    const over = used > max;
    const near = !over && used > max * 0.85;
    return (
      '<div class="cc-meter-row' + (over ? " over" : near ? " near" : "") + '">' +
      '<span class="cc-meter-lb">' + label + "</span>" +
      '<span class="cc-meter-bar"><i style="width:' + pct + '%"></i></span>' +
      '<span class="cc-meter-val">' + used + " / " + max + (unit || "") + "</span>" +
      "</div>"
    );
  }

  function updateMeter(raw, docLines, visLines, ctx) {
    const lim = ctx.limit;
    const plain = docLines.map((l) => l.map((c) => c.c).join("")).join("\n");
    const codes = (raw.match(/[&§](?:#[0-9a-fA-F]{6}|[0-9a-fk-orA-FK-OR])/g) || []).length;
    const bytes = new TextEncoder().encode(toSection(raw, false)).length;

    els.stats.innerHTML =
      '<span><b>' + raw.length + "</b> characters typed</span>" +
      '<span><b>' + plain.replace(/\n/g, "").length + "</b> visible</span>" +
      '<span><b>' + codes + "</b> codes</span>" +
      '<span><b>' + bytes + "</b> bytes</span>";

    const rows = [];
    const problems = [];

    if (lim.kind === "chars") {
      rows.push(meterRow("Characters", raw.length, lim.max, ""));
      if (raw.length > lim.max) {
        problems.push(
          "<b>" + (raw.length - lim.max) + " character" + (raw.length - lim.max === 1 ? "" : "s") +
          " over the " + ctx.label.toLowerCase() + " limit of " + lim.max + ".</b> " +
          (codes
            ? "Your " + plain.replace(/\n/g, "").length + " visible characters cost " + raw.length +
              " with the codes included - trim a colour change or two."
            : "Shorten the text.")
        );
      }
    } else if (lim.kind === "px") {
      visLines.forEach((l, i) => {
        const w = lineWidth(l);
        rows.push(meterRow("Line " + (i + 1), w, lim.max, " px"));
        if (w > lim.max) problems.push("<b>Line " + (i + 1) + " is " + (w - lim.max) + " px too wide</b> for a " + ctx.label.toLowerCase() + " (max " + lim.max + " px).");
      });
    }

    if (ctx.maxLines && visLines.length > ctx.maxLines) {
      const extra = visLines.length - ctx.maxLines;
      rows.push(meterRow("Lines", visLines.length, ctx.maxLines, ""));
      problems.push("<b>" + extra + " line" + (extra === 1 ? "" : "s") + " too many.</b> A " + ctx.label.toLowerCase() + " shows " + ctx.maxLines + "; the rest is cut off (shown faded in the preview).");
    } else if (ctx.maxLines > 1) {
      rows.push(meterRow("Lines", visLines.length, ctx.maxLines, ""));
    }

    if (state.ctx === "book" && bytes > 1024) {
      problems.push("<b>The page is " + (bytes - 1024) + " bytes over</b> the 1024-byte page limit.");
    }

    els.meter.innerHTML = rows.join("");
    if (problems.length) {
      els.warn.hidden = false;
      els.warn.className = "cc-warn over";
      els.warn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l9 16H3z"/><path d="M12 9v5"/><path d="M12 17h.01"/></svg>' +
        "<div>" + problems.map((p) => "<p>" + p + "</p>").join("") + "</div>";
    } else if (lim.kind === "chars" && raw.length > lim.max * 0.85) {
      els.warn.hidden = false;
      els.warn.className = "cc-warn near";
      els.warn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>' +
        "<div><p>Getting close: " + (lim.max - raw.length) + " characters left before the " + ctx.label.toLowerCase() + " limit.</p></div>";
    } else {
      els.warn.hidden = true;
    }
  }

  /* ---------- Views ---------- */
  function fill(el, chars) {
    if (el) el.innerHTML = toHtml(chars);
  }
  function rowsHtml(lines, ctx, cls) {
    return lines
      .map((l, i) => {
        const cut = ctx.maxLines && i >= ctx.maxLines;
        return '<div class="' + cls + (cut ? " cc-cut" : "") + '">' + toHtml(l) + "</div>";
      })
      .join("");
  }

  function drawViews(raw, docLines, visLines, ctx) {
    els.views.querySelectorAll(".cc-view").forEach((v) => { v.hidden = v.dataset.view !== ctx.view; });
    els.views.dataset.shadow = ctx.shadow ? "on" : "off";

    if (ctx.view === "chat") {
      els.chatLines.innerHTML = docLines
        .map((l) => wrapChars(l, ctx.wrap).map((w) => '<div class="cc-chat-line">' + toHtml(w) + "</div>").join(""))
        .join("");
      els.chatInput.textContent = raw.split("\n")[0] || "";
    } else if (ctx.view === "motd") {
      els.motd.innerHTML = rowsHtml(visLines.slice(0, 3), ctx, "cc-motd-line");
    } else if (ctx.view === "sign") {
      els.sign.innerHTML = rowsHtml(visLines.slice(0, 5), ctx, "cc-sign-line");
      els.sign.classList.toggle("glow", !!(els.signGlow && els.signGlow.checked));
    } else if (ctx.view === "book") {
      els.book.innerHTML = rowsHtml(visLines.slice(0, 16), ctx, "cc-book-line");
      if (els.bookLines) els.bookLines.textContent = Math.min(visLines.length, 14) + " / 14 lines";
    } else if (ctx.view === "anvil") {
      fill(els.anvil, visLines[0] || []);
      fill(els.anvilOut, visLines[0] || []);
    } else if (ctx.view === "item") {
      // the name defaults to white, lore lines to grey, same as the real tooltip
      fill(els.tipName, docLines[0] || []);
      els.tipLore.innerHTML = raw
        .split("\n")
        .slice(1)
        .map((l) => '<div class="cc-tip-lore-line">' + toHtml(parseLine(l, "#AAAAAA", null).chars) + "</div>")
        .join("");
    } else if (ctx.view === "nametag") {
      const first = docLines[0] || [];
      fill(els.nametag, first);
      fill(els.tabName, first);
      fill(els.chatName, first);
    } else if (ctx.view === "plain") {
      els.plain.innerHTML = docLines.map((l) => '<div class="cc-plain-line">' + toHtml(l) + "</div>").join("");
      if (els.plainShadow) els.views.dataset.shadow = els.plainShadow.checked ? "on" : "off";
      fitPlain();
    }
  }

  /* ---------- Plain view: shrink to fit ----------
     The plain preview is deliberately big, but the sample texts (a two-line
     MOTD, a rank prefix, a sign) are wider than the column at that size. Set
     the base size, measure the longest line, then scale the type down just
     enough that everything fits instead of scrolling sideways. */
  const PLAIN_BASE = 28, PLAIN_MIN = 13;
  function fitPlain() {
    const el = els.plain;
    if (!el || !el.getClientRects().length) return;   // not the visible view
    el.classList.remove("wrapped");                   // measure unwrapped
    el.style.fontSize = PLAIN_BASE + "px";
    // never trust a container that an unwrapped line could itself have widened:
    // cap the budget at the document width so the fit is always real
    const cap = Math.max(160, document.documentElement.clientWidth - 48);
    const avail = Math.min(el.clientWidth, cap);
    let widest = 0;
    el.querySelectorAll(".cc-plain-line").forEach((l) => {
      if (l.scrollWidth > widest) widest = l.scrollWidth;
    });
    if (!avail || !widest) return;
    const size = widest > avail ? Math.max(PLAIN_MIN, Math.floor(PLAIN_BASE * (avail / widest))) : PLAIN_BASE;
    el.style.fontSize = size + "px";
    // text long enough to bottom out the size floor wraps instead of running
    // off the edge (widths scale with the font size, so this predicts the fit)
    el.classList.toggle("wrapped", size === PLAIN_MIN && widest * (size / PLAIN_BASE) > avail);
  }

  /* ---------- Obfuscated animation ---------- */
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let obfTimer = null;
  function tickObf() {
    const spans = root.querySelectorAll(".cc-obf");
    if (!spans.length) {
      clearInterval(obfTimer);
      obfTimer = null;
      return;
    }
    spans.forEach((s) => { s.textContent = randObf(+s.dataset.w || 6); });
  }
  function syncObf() {
    const has = !!root.querySelector(".cc-obf");
    if (has && !obfTimer && !reduce) obfTimer = setInterval(tickObf, 55);
    if (!has && obfTimer) { clearInterval(obfTimer); obfTimer = null; }
  }

  /* ---------- Main update ---------- */
  function update() {
    const ctx = CONTEXTS[state.ctx];
    const raw = input.value;
    const docLines = parseDoc(raw, ctx);
    const visLines = [];
    docLines.forEach((l) => wrapChars(l, ctx.wrap).forEach((w) => visLines.push(w)));

    els.hint.textContent = ctx.hint;
    els.note.textContent = ctx.note;

    updateMeter(raw, docLines, visLines, ctx);
    drawViews(raw, docLines, visLines, ctx);

    const spigotX = !!(els.spigotX && els.spigotX.checked);
    const out = {
      ccOutAmp: toAmp(raw),
      ccOutSection: toSection(raw, spigotX),
      ccOutEsc: toEscaped(raw, spigotX),
      ccOutMini: toMiniMessage(raw, ctx),
      ccOutJson: toJson(raw, ctx),
      ccOutPlain: stripCodes(raw),
    };
    Object.keys(out).forEach((id) => {
      const el = $(id);
      if (el) el.textContent = out[id];
    });

    drawBar();
    syncObf();
  }

  /* ---------- Wiring ---------- */
  input.addEventListener("input", update);
  if (els.spigotX) els.spigotX.addEventListener("change", update);
  if (els.signGlow) els.signGlow.addEventListener("change", update);
  if (els.plainShadow) els.plainShadow.addEventListener("change", update);
  // the suite fires a resize when a tool panel becomes visible, so this also
  // re-fits the type the first time the colour tool is shown
  window.addEventListener("resize", fitPlain);

  // Ctrl/Cmd+B / I / U insert the matching code, like a normal editor
  input.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const map = { b: "l", i: "o", u: "n" };
    const code = map[e.key.toLowerCase()];
    if (!code) return;
    e.preventDefault();
    insert("&" + code);
  });

  drawStops();
  update();
})();
