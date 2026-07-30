/* Minecraft Tools suite shell
   ---------------------------
   Switches between the three tool panels from the left sidebar and keeps the
   choice in the URL hash (#lookup / #avatar / #exp) so tools are deep-linkable.
   The tools initialise independently (minecraft.js, minecraft-avatar.js,
   minecraft-exp.js); this only shows/hides their panels and, when one becomes
   visible, fires a resize so canvas-based tools (avatar) re-measure their width.

   Note: the Lookup tool ALSO reads the hash to deep-link an item (e.g.
   #diamond). Any hash that isn't a known tool keyword resolves to "lookup", so
   an item deep-link both selects the Lookup panel and opens that item. Lookup
   writes its item hash with history.replaceState (no hashchange), so selecting
   an item never fights the shell. */

(() => {
  "use strict";

  const TOOLS = { lookup: "panel-lookup", avatar: "panel-avatar", exp: "panel-exp", color: "panel-color" };
  const ALIASES = {
    lookup: "lookup", item: "lookup", items: "lookup", search: "lookup",
    avatar: "avatar", pfp: "avatar", skin: "avatar",
    exp: "exp", xp: "exp", experience: "exp", levels: "exp", level: "exp",
    color: "color", colour: "color", colors: "color", colours: "color",
    codes: "color", colorcodes: "color", gradient: "color", gradients: "color",
  };
  const LABELS = {
    lookup: "MINECRAFT LOOKUP", avatar: "AVATAR MAKER",
    exp: "EXP CALCULATOR", color: "COLOUR CODES",
  };
  const TITLES = {
    lookup: "Minecraft Lookup, Minecraft Tools | Ghillie",
    avatar: "Minecraft Avatar Maker, Minecraft Tools | Ghillie",
    exp: "Minecraft EXP Calculator, Minecraft Tools | Ghillie",
    color: "Minecraft Colour Codes & Gradients, Minecraft Tools | Ghillie",
  };

  const navBtns = [...document.querySelectorAll(".mt-tool[data-tool]")];
  const panels = [...document.querySelectorAll(".mt-panel[data-panel]")];
  const metaBr = document.querySelector(".meta-br");

  function resolve(hash) {
    let h = (hash || "").replace(/^#/, "").toLowerCase();
    if (ALIASES[h]) return ALIASES[h];
    // unknown hash (e.g. an item id like "diamond") -> Lookup handles it
    return "lookup";
  }

  function show(tool) {
    navBtns.forEach((b) => {
      const on = b.dataset.tool === tool;
      b.classList.toggle("on", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    panels.forEach((p) => { p.hidden = p.dataset.panel !== tool; });
    if (metaBr) metaBr.textContent = LABELS[tool] || "MINECRAFT TOOLS";
    if (TITLES[tool]) document.title = TITLES[tool];
    // let a freshly-visible canvas tool (avatar) re-measure its width
    window.dispatchEvent(new Event("resize"));
  }

  navBtns.forEach((b) =>
    b.addEventListener("click", () => {
      const t = b.dataset.tool;
      if (resolve(location.hash) === t) { show(t); return; } // already active: just refresh
      location.hash = t; // triggers hashchange -> show()
    })
  );

  window.addEventListener("hashchange", () => show(resolve(location.hash)));
  show(resolve(location.hash));
})();
