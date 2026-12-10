/* Swapfume — the app screens. Talks only to `api` (demo or Supabase). */
(async function () {
  const CFG = window.APP_CONFIG;
  const view = document.getElementById("view");
  const bootHash = location.hash; // Supabase email links (reset / confirm) arrive as #access_token=…

  // ---------- Safe HTML templating ----------
  class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const val = (v) => v == null || v === false ? "" : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(val).join("") : esc(v);
  const html = (str, ...vals) => new Raw(str.reduce((out, s, i) => out + s + (i < vals.length ? val(vals[i]) : ""), ""));
  const raw = (s) => new Raw(s);
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // Start-up progress, printed only inside the iPhone app (visible in Xcode's console).
  const bootLog = (msg) => { if (window.Capacitor?.isNativePlatform?.()) console.log("[swapfume] " + msg); };
  bootLog("app.js started");

  // ---------- Choose the data layer ----------
  let api;
  // "?demo=1" in the address runs the demo (pretend members, data only in this browser),
  // even on the live site — handy for testing changes and showing the app.
  const forceDemo = new URLSearchParams(location.search).has("demo");
  try { const inv = new URLSearchParams(location.search).get("invite"); if (inv && /^[a-z0-9]{4,20}$/i.test(inv)) localStorage.setItem("swapfume_invite", inv.toLowerCase()); } catch (e) { /* private mode */ }
  const pendingInvite = () => { try { return localStorage.getItem("swapfume_invite"); } catch (e) { return null; } };
  if (CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY && !forceDemo) {
    // supabase-js ships with the site (js/vendor) so the app starts without waiting on another server;
    // the CDN copy is only a fallback.
    const loadScript = (src) => new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = () => rej(new Error("Could not load Supabase"));
      document.head.appendChild(s);
    });
    await loadScript("js/vendor/supabase-2.45.4.js")
      .catch(() => loadScript("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"));
    api = window.makeSupabaseApi(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
  } else {
    api = window.DemoApi;
  }

  const state = { uid: null, profile: null };

  // ---------- Small UI helpers ----------
  let toastTimer;
  function toast(msg, kind = "") {
    const t = $("#toast");
    t.textContent = msg; t.className = "toast show " + kind;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = "toast"), 3200);
  }
  async function run(btn, fn) {
    if (btn) btn.disabled = true;
    try { return await fn(); }
    catch (e) { console.error(e); toast(e.message || "Something went wrong.", "error"); }
    finally { if (btn && btn.isConnected) btn.disabled = false; }
  }
  const go = (path) => { if (location.hash === "#" + path) route(); else location.hash = path; };
  const setView = (content) => { view.innerHTML = val(content); };
  // Each page gets its own browser-tab title from its main heading ("Santal 33 · Swapfume"),
  // so tabs, bookmarks, history and screen readers can tell pages apart.
  const HOME_TITLE = "Swapfume — Swap the scents you love";
  function setTitle() {
    const h = view.querySelector("h1"), t = h?.textContent.replace(/\s+/g, " ").trim();
    document.title = (notifCount ? `(${notifCount}) ` : "") + (t ? `${t} · Swapfume` : HOME_TITLE);
  }
  // While a page is appearing, its cards and tiles rise in one after another (CSS; off with reduced motion).
  let enterTimer;
  function markEntering() {
    view.classList.add("entering"); clearTimeout(enterTimer);
    enterTimer = setTimeout(() => view.classList.remove("entering"), 2500);
  }
  const loading = () => setView(html`<div class="spinner" role="progressbar" aria-label="Loading"></div>`);

  const modal = $("#modal");
  function openModal(content, bind) {
    modal.innerHTML = val(content);
    modal.showModal();
    $$("[data-close]", modal).forEach((b) => b.addEventListener("click", () => modal.close()));
    if (bind) bind(modal);
    // Focus the first field, unless the dialog's own setup already chose where to start.
    const first = $("input, textarea, select", modal); if (first && !modal.contains(document.activeElement)) first.focus();
  }
  function confirmBox(title, text, okLabel = "Yes") {
    return new Promise((resolve) => {
      openModal(html`<div class="dlg"><h3>${title}</h3><p class="muted">${text}</p>
        <div class="dlg-actions"><button class="btn secondary" data-close>Not now</button><button class="btn" id="dlgOk">${okLabel}</button></div></div>`,
      (m) => {
        $("#dlgOk", m).addEventListener("click", () => { modal.close(); resolve(true); });
        modal.addEventListener("close", () => resolve(false), { once: true });
      });
    });
  }

  const SIZE_LABEL = { sample: "Sample", decant: "Decant", full: "Full bottle" };
  const PALETTE = ["#E8C4C0", "#D9B98A", "#C5D2BA", "#CDC2DD", "#EFD7AE", "#C3D4DB", "#E2BECB", "#D7C9B6"];
  const hash = (s) => { let h = 5381; for (const c of String(s)) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h; };

  // Scent families: liquid tint for the illustrated bottles, the tile glow and the family chip.
  // Colour theory: the families follow the fragrance wheel (fresh -> floral -> amber -> woody), laid
  // around the colour wheel in that order at a similar soft lightness, so they read as one set but are
  // easy to tell apart: citrus yellow, green, herb, aqua, blue, lavender, lilac musk, pink floral,
  // coral fruit, orange amber, caramel gourmand, olive chypre, wood brown, dark leather.
  const FAMILY_COLOR = { citrus: "#F4D35E", green: "#A6D36F", aromatic: "#7DC7A0", fresh: "#86D3D6", aquatic: "#8DB8EE", "fougère": "#A9A6E6", musky: "#CDB7DD", floral: "#F2A2C0", fruity: "#F79A8E", amber: "#E5944A", gourmand: "#EBC08F", chypre: "#B8B56A", woody: "#B88A62", leather: "#8E6248" };
  const tint = (p) => FAMILY_COLOR[p?.family] || PALETTE[hash((p?.brand || "") + (p?.name || "")) % PALETTE.length];
  let svgId = 0;
  // Drawn in the app (no product photos). Full bottles get one of five shapes, picked from the perfume's name.
  function bottleSvg(p, size = "full") {
    const h = hash((p?.brand || "") + (p?.name || ""));
    const c = tint(p);
    const id = "s" + (++svgId);
    const shine = `<defs><linearGradient id="${id}" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>`;
    if (size === "sample") return raw(`<svg viewBox="0 0 60 100" aria-hidden="true"><rect x="24" y="12" width="12" height="11" rx="2" fill="#3A2E2A"/><rect x="21" y="23" width="18" height="70" rx="9" fill="#FFFDFB" stroke="#D2C3B6" stroke-width="1.5"/><rect x="24" y="46" width="12" height="44" rx="6" fill="${c}"/><rect x="25" y="28" width="2.5" height="56" rx="1.2" fill="#fff" opacity=".8"/></svg>`);
    if (size === "decant") return raw(`<svg viewBox="0 0 60 100" aria-hidden="true"><rect x="25" y="4" width="10" height="13" rx="2.5" fill="#A0782C"/><rect x="23" y="17" width="14" height="5" rx="1.5" fill="#8C6A2A"/><rect x="17" y="22" width="26" height="72" rx="7" fill="#FFFDFB" stroke="#D2C3B6" stroke-width="1.5"/><rect x="20" y="36" width="20" height="55" rx="5" fill="${c}"/><rect x="21.5" y="27" width="3" height="60" rx="1.5" fill="#fff" opacity=".75"/></svg>`);
    const gold = h % 3 === 0 ? "#3A2E2A" : "#A0782C";
    const label = `<rect x="17" y="56" width="26" height="15" rx="2" fill="#FFFDFB" opacity=".88"/><rect x="21" y="61" width="18" height="2" rx="1" fill="#6B5D57" opacity=".5"/><rect x="24" y="66" width="12" height="1.6" rx=".8" fill="#6B5D57" opacity=".35"/>`;
    const shapes = [
      // classic rounded
      `<rect x="19" y="3" width="22" height="19" rx="4" fill="${gold}"/><rect x="25" y="22" width="10" height="8" fill="#8C6A2A"/><rect x="5" y="30" width="50" height="66" rx="15" fill="${c}"/><rect x="5" y="30" width="50" height="66" rx="15" fill="url(#${id})" opacity=".55"/>`,
      // tall column
      `<rect x="21" y="2" width="18" height="21" rx="2" fill="${gold}"/><rect x="26" y="23" width="8" height="6" fill="#8C6A2A"/><rect x="12" y="29" width="36" height="67" rx="4" fill="${c}"/><rect x="12" y="29" width="36" height="67" rx="4" fill="url(#${id})" opacity=".55"/>`,
      // round flacon with ball cap
      `<circle cx="30" cy="12" r="9" fill="${gold}"/><rect x="26" y="20" width="8" height="10" fill="#8C6A2A"/><ellipse cx="30" cy="64" rx="27" ry="31" fill="${c}"/><ellipse cx="30" cy="64" rx="27" ry="31" fill="url(#${id})" opacity=".55"/>`,
      // chunky square
      `<rect x="15" y="7" width="30" height="17" rx="2" fill="${gold}"/><rect x="4" y="26" width="52" height="70" rx="7" fill="${c}"/><rect x="4" y="26" width="52" height="70" rx="7" fill="url(#${id})" opacity=".55"/><rect x="8" y="30" width="44" height="62" rx="4" fill="none" stroke="#fff" stroke-opacity=".45"/>`,
      // faceted
      `<rect x="23" y="3" width="14" height="19" rx="7" fill="${gold}"/><rect x="26" y="22" width="8" height="6" fill="#8C6A2A"/><polygon points="30,27 55,41 55,83 30,97 5,83 5,41" fill="${c}"/><polygon points="30,27 55,41 55,83 30,97 5,83 5,41" fill="url(#${id})" opacity=".55"/><polyline points="30,27 30,97" stroke="#fff" stroke-opacity=".35"/>`
    ];
    return raw(`<svg viewBox="0 0 60 100" aria-hidden="true">${shine}${shapes[h % shapes.length]}${label}</svg>`);
  }
  const notesOf = (p) => [...(p?.notes_top || []), ...(p?.notes_heart || []), ...(p?.notes_base || [])];
  const classicChip = (p) => p?.is_classic ? html`<span class="pill gold" title="Released before 2000 and still sold today">Classic</span>` : "";
  function familyChip(p) {
    if (!p?.family) return "";
    return html`<span class="fam" style="--tint:${tint(p)}"><span class="fam-dot" style="background:${tint(p)}" aria-hidden="true"></span>${p.family}</span>`;
  }
  // A short "key notes" line: one from each layer first, then the rest, up to 4.
  function shortNotes(p, max = 4) {
    const layers = [p?.notes_top || [], p?.notes_heart || [], p?.notes_base || []];
    const picked = [];
    for (let i = 0; picked.length < max && i < 6; i++) layers.forEach((l) => { if (l[i] && picked.length < max && !picked.includes(l[i])) picked.push(l[i]); });
    return picked.join(" · ");
  }
  function notesPyramid(p) {
    const layer = (label, list, hint) => html`<div class="layer"><div class="layer-name">${label} <span class="muted small">${hint}</span></div>${list?.length ? html`<div class="row">${list.map((n) => html`<span class="note">${n}</span>`)}</div>` : html`<div class="muted small">Not listed</div>`}</div>`;
    return html`<div class="pyramid">${layer("Top", p.notes_top, "first minutes")}${layer("Heart", p.notes_heart, "the main character")}${layer("Base", p.notes_base, "what lingers")}</div>`;
  }
  function avatar(p, cls = "") {
    const name = p?.display_name || "?";
    const colors = ["#8C3B4A", "#7A5A2B", "#4F6B57", "#5E4F7A", "#8A4F3A", "#3F5E6B"];
    if (p?.avatar_url) return html`<span class="avatar has-photo ${cls}" aria-hidden="true"><img src="${p.avatar_url}" alt="" loading="lazy"></span>`;
    return html`<span class="avatar ${cls}" style="background:${colors[hash(p?.id || name) % colors.length]}" aria-hidden="true">${name.trim().charAt(0).toUpperCase()}</span>`;
  }
  function trust(st) {
    if (!st) return "";
    const n = st.completed_swaps;
    return html`<span class="trust">${n ? html`<span class="pill ok">${n} swap${n === 1 ? "" : "s"} completed</span>` : html`<span class="pill gold">New member</span>`}
      ${st.avg_rating ? html`<span aria-label="Average rating ${st.avg_rating.toFixed(1)} out of 5 from ${st.review_count} reviews"><span class="stars" aria-hidden="true">★</span> ${st.avg_rating.toFixed(1)} <span class="muted">(${st.review_count})</span></span>` : ""}</span>`;
  }
  // Average stars for a catalog perfume, e.g. "★ 4.3 (12)".
  const ratingBadge = (p) => p?.rating_count ? html`<span class="rating" aria-label="Rated ${(+p.rating_avg).toFixed(1)} out of 5 by ${p.rating_count} member${p.rating_count === 1 ? "" : "s"}"><span class="stars" aria-hidden="true">★</span> ${(+p.rating_avg).toFixed(1)} <span class="muted">(${p.rating_count})</span></span>` : "";
  const perfumerLinks = (p) => (p?.perfumers || []).map((n, k) => html`${k ? (k === p.perfumers.length - 1 ? " & " : ", ") : ""}<a href="#/catalog?perfumer=${encodeURIComponent(n)}">${n}</a>`);
  const starsText = (n) => "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n);
  const place = (p) => [p?.city, p?.country].filter(Boolean).join(", ");
  const amount = (i) => [i.volume_ml ? `${+i.volume_ml} ml` : "", i.fill_pct < 100 ? `about ${i.fill_pct}% left` : ""].filter(Boolean).join(" · ");
  const pTitle = (p) => p ? `${p.brand} ${p.name}` : "Unknown perfume";
  const fmtDate = (d) => d ? new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";

  // "7 samples · 2 decants · 1 full bottle" available to swap (counts every vial, not just listings).
  function availableText(items) {
    const n = { sample: 0, decant: 0, full: 0 };
    items.filter((i) => i.tradeable && !i.is_hidden).forEach((i) => { n[i.size] += i.quantity ?? 1; });
    const parts = [[n.sample, "sample", "samples"], [n.decant, "decant", "decants"], [n.full, "full bottle", "full bottles"]]
      .filter(([k]) => k).map(([k, one, many]) => `${k} ${k === 1 ? one : many}`);
    return parts.length ? parts.join(" · ") : "";
  }

  function itemTile(i, { owner = false, mine = false, select = null, checked = false } = {}) {
    const p = i.perfume;
    // The listing's own photo; else, for full bottles, the perfume's catalog or newest member photo
    // (marked "Example photo"); else the drawn bottle. Samples and decants keep the drawn vial.
    const example = !i.photo_url && i.size === "full" && (p?.image_url || p?.member_photo_url);
    const art = i.photo_url ? html`<img src="${i.photo_url}" alt="Photo of ${pTitle(p)}" loading="lazy">`
      : example ? html`<img src="${example}" alt="Example photo of ${pTitle(p)}" loading="lazy"><span class="example-tag">Example photo</span>` : bottleSvg(p, i.size);
    const inner = html`
      ${!select && p?.id ? html`<a class="art" href="#/perfume/${p.id}" style="--tint:${tint(p)}" tabindex="-1" aria-hidden="true">${art}</a>` : html`<div class="art" style="--tint:${tint(p)}">${art}</div>`}
      <div class="corner"><span class="pill ${i.size === "full" ? "rose" : i.size === "decant" ? "gold" : "teal"}">${SIZE_LABEL[i.size]}</span>${(i.quantity ?? 1) > 1 ? html`<span class="pill qty" title="${i.quantity} available">×${i.quantity}</span>` : ""}</div>
      <div class="body">
        <span class="brand">${p?.brand}</span>
        ${select ? html`<span class="pname">${p?.name}</span>` : html`<a class="pname" href="#/perfume/${p?.id}">${p?.name}</a>`}
        <span class="meta">${p?.concentration}${amount(i) ? " · " + amount(i) : ""}</span>
        ${p?.family || p?.is_classic ? html`<div class="row" style="gap:6px;margin-top:2px">${familyChip(p)}${classicChip(p)}</div>` : ""}
        ${notesOf(p).length ? html`<span class="notes-line">${shortNotes(p)}</span>` : ""}
        ${i.fill_pct != null ? html`<div class="fill" aria-hidden="true"><span style="width:${i.fill_pct}%"></span></div>` : ""}
        ${i.note ? html`<span class="meta">“${i.note}”</span>` : ""}
        ${mine ? html`<div class="row" style="margin-top:4px">${i.quantity === 0 ? html`<span class="pill grey">None left</span>` : i.tradeable ? html`<span class="pill ok">Open to trade</span>` : html`<span class="pill grey">Keeping</span>`}${i.is_hidden ? html`<span class="pill warn">Hidden by admin</span>` : ""}</div>
          <div class="actions"><button class="btn small secondary" data-edit="${i.id}">Edit</button><button class="btn small ghost" data-toggle="${i.id}">${i.tradeable ? "Keep instead" : "Offer to trade"}</button></div>
          ${p?.status === "approved" ? html`<a class="review-link small" href="#/perfume/${p.id}?review=1"><span aria-hidden="true">★</span> Write a review</a>` : ""}` : ""}
        ${owner && i.owner && i.owner.id !== state.uid ? html`<button type="button" class="btn small ghost ask-btn" data-ask="${i.id}">${CHAT_ICON}<span>Ask a question</span></button>` : ""}
        ${owner && i.owner && i.owner.id !== state.uid && i.tradeable ? html`<a class="btn small ghost ask-btn" href="#/ask/${i.id}">${GIFT_ICON}<span>Ask as a gift</span></a>` : ""}
        ${owner && i.owner ? html`<div class="owner">from <a href="#/u/${i.owner.id}">${i.owner.display_name}</a>${place(i.owner) ? html` <span class="muted">· ${i.owner.city || i.owner.country}</span>` : ""}</div>` : ""}
      </div>`;
    // Several of one listing ("4 vials"): pick how many to include.
    const howMany = select && (i.quantity ?? 1) > 1
      ? html`<div class="qty-pick"><label class="small" for="q${i.id}">How many?</label><select id="q${i.id}" name="qty-${i.id}">${Array.from({ length: Math.min(i.quantity, 20) }, (_, k) => html`<option value="${k + 1}">${k + 1}</option>`)}</select></div>` : "";
    if (select) return html`<div class="tile-wrap"><label class="tile selectable ${checked ? "on" : ""}"><input type="checkbox" name="${select}" value="${i.id}" ${checked ? raw("checked") : ""}><span class="check" aria-hidden="true"></span>${inner}</label>${howMany}</div>`;
    return html`<article class="tile">${inner}</article>`;
  }
  function bindSelectable(root) {
    $$(".tile.selectable input", root).forEach((inp) => inp.addEventListener("change", () => inp.closest(".tile").classList.toggle("on", inp.checked)));
  }

  // Perfume search box with suggestions. onPick(perfume)
  function perfumePicker(host, onPick, { placeholder = "Search brand or perfume name" } = {}) {
    host.innerHTML = val(html`<div class="picker">
      <input type="search" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-label="Search the perfume catalog" placeholder="${placeholder}" autocomplete="off">
      <ul class="picker-list" role="listbox" hidden></ul></div>`);
    const input = $("input", host), list = $("ul", host);
    let results = [], active = -1, timer;
    const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); };
    const draw = () => {
      const q = input.value.trim();
      list.innerHTML = val(html`${results.map((p, idx) => html`<li role="option" data-i="${idx}" aria-selected="${idx === active}"><div class="b">${p.brand}</div><div class="n">${p.name} <span class="muted small">${p.concentration}${p.year ? " · " + p.year : ""}${p.family ? " · " + p.family : ""}${p.is_classic ? " · classic" : ""}${p.rating_count ? ` · ★ ${(+p.rating_avg).toFixed(1)}` : ""}</span></div>${p.perfumers?.length ? html`<div class="small muted">by ${p.perfumers.join(", ")}</div>` : ""}</li>`)}
        <li data-req><span class="small">${results.length ? "Not here? " : "No match in the catalog. "}<a href="#/request?brand=&name=${encodeURIComponent(q)}">Ask to add “${q}”</a></span></li>`);
      list.hidden = false; input.setAttribute("aria-expanded", "true");
    };
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const q = input.value.trim();
      if (q.length < 2) { close(); return; }
      timer = setTimeout(async () => { results = await api.searchCatalog(q, { limit: 12 }); active = -1; draw(); }, 160);
    });
    input.addEventListener("keydown", (e) => {
      if (list.hidden) return;
      if (e.key === "ArrowDown") { active = Math.min(results.length - 1, active + 1); draw(); e.preventDefault(); }
      else if (e.key === "ArrowUp") { active = Math.max(0, active - 1); draw(); e.preventDefault(); }
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); pick(results[active]); }
      else if (e.key === "Escape") close();
    });
    list.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-i]"); if (li) { e.preventDefault(); pick(results[+li.dataset.i]); } });
    input.addEventListener("blur", () => setTimeout(close, 150));
    function pick(p) { close(); input.value = ""; onPick(p); }
  }

  // ---------- Photo picker: a big, obvious button with a preview ----------
  const OAUTH_ICON = {
    google: `<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>`,
    apple: `<svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18"><path fill="currentColor" d="M16.4 12.6c0-2.6 2.1-3.8 2.2-3.9a4.8 4.8 0 0 0-3.8-2c-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9a5 5 0 0 0-4.2 2.6c-1.8 3.1-.5 7.7 1.3 10.2.8 1.2 1.8 2.6 3.1 2.5 1.2 0 1.7-.8 3.2-.8s1.9.8 3.2.8c1.3 0 2.2-1.2 3-2.4a10 10 0 0 0 1.4-2.8c-.1 0-2.6-1-2.6-4.2zM13.9 5c.7-.8 1.1-1.9 1-3-1 0-2.1.7-2.8 1.5-.6.7-1.2 1.8-1 2.9 1.1.1 2.1-.6 2.8-1.4z"/></svg>`
  };
  const CAMERA = raw(`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l1.6-2.4h6.8L17 8h3v11H4z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><circle cx="12" cy="13.2" r="3.6" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`);
  function photoPicker(name, currentUrl) {
    return html`<label class="photo-pick">
      <input type="file" name="${name}" accept="image/*" class="visually-hidden">
      <span class="photo-prev">${currentUrl ? html`<img src="${currentUrl}" alt="">` : CAMERA}</span>
      <span class="photo-text"><b data-ptitle>${currentUrl ? "Change photo" : "Add a photo"}</b><span class="small muted" data-pname>Take one or choose from your photos</span></span></label>`;
  }
  function bindPhotoPicker(root) {
    $$(".photo-pick input[type=file]", root).forEach((inp) => inp.addEventListener("change", () => {
      const f = inp.files[0], box = inp.closest(".photo-pick");
      if (!f) return;
      $(".photo-prev", box).innerHTML = val(html`<img src="${URL.createObjectURL(f)}" alt="">`);
      $("[data-ptitle]", box).textContent = "Photo added";
      $("[data-pname]", box).textContent = "Tap to change it";
      box.classList.add("has-photo");
    }));
  }

  // Members suggest a photo of their own bottle as the perfume's catalog picture.
  function photoSuggestDialog(p) {
    openModal(html`<form class="dlg" id="phForm"><h3>Add a photo of ${p.name}</h3>
      <p class="muted small">Share a photo of <b>your own bottle</b>. An admin checks every photo; once approved it becomes this perfume's picture for everyone, with “Photo by ${state.profile?.display_name}”.</p>
      <div class="field">${photoPicker("ph")}</div>
      <p class="hint">Tips: daylight, a plain background, the whole bottle in view. No people, addresses or price tags.</p>
      <div class="field"><label class="switch"><input type="checkbox" id="phOwn" required> This is my own photo of a bottle I own — not from a shop, brand or website.</label></div>
      <div class="dlg-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn" id="phSend">Send photo</button></div></form>`,
    (m) => {
      bindPhotoPicker(m);
      $("#phForm", m).addEventListener("submit", (e) => {
        e.preventDefault();
        const file = $("input[name=ph]", m).files[0];
        if (!file) { toast("Choose a photo first.", "error"); return; }
        run($("#phSend", m), async () => { await api.suggestPhoto(p.id, file); modal.close(); toast("Thank you! An admin will check your photo."); route(); });
      });
    });
  }

  // ---------- Item form (add / edit) ----------
  function itemForm(existing, presetPerfume) {
    let chosen = existing?.perfume || presetPerfume || null;
    // Samples and decants usually get used a few times, so a new one starts half full; a full bottle starts at 100%.
    const defaultFill = (size) => (size === "full" ? 100 : 50);
    // Adding several in a row: the form remembers the last size, amount and "open to trade".
    let last = {}; try { last = JSON.parse(sessionStorage.getItem("swapfume_last_add") || "{}"); } catch (e) { /* ignore */ }
    const startSize = ["sample", "decant", "full"].includes(last.size) ? last.size : "decant";
    const it = existing || { size: startSize, volume_ml: last.volume_ml || "", fill_pct: defaultFill(startSize), quantity: last.quantity || 1, tradeable: last.tradeable ?? true, note: "" };
    openModal(html`<form class="dlg" id="itemForm">
      <h3>${existing ? "Edit this listing" : "Add to your collection"}</h3>
      <div class="field"><label>Perfume</label><div id="pickHost"></div></div>
      <div class="field"><label id="szl">Size</label>
        <div class="seg" role="radiogroup" aria-labelledby="szl">${["sample", "decant", "full"].map((s) => html`<label><input type="radio" name="size" value="${s}" ${it.size === s ? raw("checked") : ""}>${SIZE_LABEL[s]}</label>`)}</div>
        <p class="hint">Sample: a tiny vial (1–2 ml). Decant: perfume moved into a small spray (5–30 ml). Full bottle: the original bottle.</p></div>
      <div class="field"><label for="qty">How many do you have?</label><input id="qty" name="quantity" type="number" min="0" max="99" step="1" inputmode="numeric" value="${it.quantity ?? 1}" style="max-width:120px">
        <p class="hint">For example 3 vials of the same sample. It goes down by itself when you share some in a swap or gift.</p></div>
      <div class="two field">
        <div><label for="vol">Volume (ml)</label><input id="vol" name="volume_ml" type="number" min="0.5" max="1000" step="0.5" inputmode="decimal" value="${it.volume_ml ?? ""}" placeholder="e.g. 10"></div>
        <div><label for="fill">Amount left: <span id="fillOut">${it.fill_pct}</span>%</label><input id="fill" name="fill_pct" type="range" min="5" max="100" step="5" value="${it.fill_pct}" style="width:100%;accent-color:var(--accent);min-height:46px"></div>
      </div>
      <div class="field"><label class="switch"><input type="checkbox" name="tradeable" ${it.tradeable ? raw("checked") : ""}> I'm open to trading this</label></div>
      <div class="field"><div class="label">Photo of your bottle <span class="muted">(optional, builds trust)</span></div>${photoPicker("photo", existing?.photo_url)}</div>
      <div class="field"><label for="note">Note <span class="muted">(optional)</span></label><input id="note" name="note" type="text" maxlength="300" value="${it.note}" placeholder="Batch, box, how it was stored…"></div>
      <div class="dlg-actions">
        ${existing ? html`<button type="button" class="btn danger" id="delItem" style="margin-right:auto">Remove</button>` : ""}
        <button type="button" class="btn secondary" data-close>Cancel</button>${existing ? "" : html`<button class="btn secondary" id="saveMore" value="more">Save &amp; add another</button>`}<button class="btn" id="saveItem">Save</button></div>
    </form>`, (m) => {
      const host = $("#pickHost", m);
      const drawPick = () => {
        if (chosen) {
          host.innerHTML = val(html`<div class="picked"><div class="grow"><div class="brand">${chosen.brand}</div><div class="pname">${chosen.name}</div><div class="meta">${chosen.concentration}</div></div>${existing ? "" : html`<button type="button" class="btn small ghost" id="chg">Change</button>`}</div>`);
          const b = $("#chg", host); if (b) b.addEventListener("click", () => { chosen = null; drawPick(); });
        } else perfumePicker(host, (p) => { chosen = p; drawPick(); });
      };
      drawPick();
      bindPhotoPicker(m);
      let fillTouched = !!existing;
      $("#fill", m).addEventListener("input", (e) => { fillTouched = true; $("#fillOut", m).textContent = e.target.value; });
      $$("input[name=size]", m).forEach((r) => r.addEventListener("change", () => {
        if (fillTouched) return;
        const v = defaultFill(r.value); $("#fill", m).value = v; $("#fillOut", m).textContent = v;
      }));
      $("#itemForm", m).addEventListener("submit", (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        if (!chosen) { toast("Pick a perfume from the catalog first.", "error"); return; }
        const quantity = Math.round(Number(f.get("quantity")));
        if (!(quantity >= 0 && quantity <= 99)) { toast("How many: choose a number from 0 to 99.", "error"); return; }
        const data = { perfume_id: chosen.id, size: f.get("size"), volume_ml: f.get("volume_ml"), fill_pct: f.get("fill_pct"), quantity, tradeable: !!f.get("tradeable") && quantity > 0, note: f.get("note").trim() };
        const photo = f.get("photo") && f.get("photo").size ? f.get("photo") : null;
        const more = e.submitter?.id === "saveMore";
        run(more ? $("#saveMore", m) : $("#saveItem", m), async () => {
          if (existing) await api.updateItem(existing.id, data, photo);
          else {
            await api.addItem(data, photo);
            try { sessionStorage.setItem("swapfume_last_add", JSON.stringify({ size: data.size, quantity: data.quantity || 1, tradeable: data.tradeable, volume_ml: data.volume_ml || "" })); } catch (err) { /* ignore */ }
          }
          modal.close();
          toast(existing ? "Saved." : more ? `Added ${chosen.name}. Next one!` : "Added to your collection.");
          await route();
          if (more) itemForm(null);
        });
      });
      const del = $("#delItem", m);
      if (del) del.addEventListener("click", () => run(del, async () => { await api.deleteItem(existing.id); modal.close(); toast("Removed."); route(); }));
    });
  }

  function reportDialog({ targetUserId, targetItemId, targetPerfumeReviewId, targetPostId, targetPostCommentId, targetPerfumePhotoId, what, prefill = "" }) {
    openModal(html`<form class="dlg" id="repForm"><h3>Report ${what}</h3>
      <p class="muted small">Reports go privately to the admins. The person is not told who reported them.</p>
      <label for="reason">What happened?</label><textarea id="reason" required minlength="3" maxlength="1000" placeholder="e.g. Never shipped, fake bottle, rude messages…">${prefill}</textarea>
      <div class="dlg-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn" id="repSend">Send report</button></div></form>`,
    (m) => $("#repForm", m).addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#repSend", m), async () => { await api.report({ targetUserId, targetItemId, targetPerfumeReviewId, targetPostId, targetPostCommentId, targetPerfumePhotoId, reason: $("#reason", m).value }); modal.close(); toast("Thank you. An admin will take a look."); });
    }));
  }

  // ---------- Swap helpers ----------
  // ---------- Distance & meet-ups ----------
  const NEAR_MILES = 20; // same limit as the database (migration 011)
  const PIN = raw(`<svg class="ico-inline" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="10" r="2.3" fill="currentColor"/></svg>`);
  // My country (US, CA or RO). Matches, browsing, Discover and meetups stay inside it; friends and swaps may cross borders.
  const myCC = () => state.profile?.country_code || "US";
  const myCountry = () => Util.country(myCC());
  // The database works in miles; Canada and Romania read kilometres.
  function distText(miles) {
    if (miles == null) return "";
    if (myCountry().unit === "mi") return `${miles} mi`;
    const km = miles * 1.609;
    return `${km <= 32 ? Math.max(1, Math.round(km)) : Math.round(km / 5) * 5} km`;
  }
  const nearText = () => (myCountry().unit === "mi" ? `${NEAR_MILES} miles` : "30 km");
  // Rounded distance from the database: shown as "Nearby · about 5 mi" up to 20 miles, "about 35 mi" up to 50, nothing beyond.
  function distanceBadge(miles) {
    if (miles == null) return "";
    return miles <= NEAR_MILES ? html`<span class="pill ok near">${PIN}Nearby · about ${distText(miles)}</span>` : html`<span class="pill grey">about ${distText(miles)}</span>`;
  }
  // A small square map of a member's general area: OpenStreetMap tiles around a point the database
  // has already blurred to 0.1° (~5–7 miles). No pin — it shows the area, never the exact spot.
  const MAP_ZOOM = 10, MAP_SIZE = 200;
  function areaMap(area, label) {
    if (!area) return "";
    const n = 256 * 2 ** MAP_ZOOM, rad = (area.lat * Math.PI) / 180;
    const px = ((area.lon + 180) / 360) * n, py = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
    const left = px - MAP_SIZE / 2, top = py - MAP_SIZE / 2, tiles = [];
    for (let tx = Math.floor(left / 256); tx <= Math.floor((left + MAP_SIZE - 1) / 256); tx++)
      for (let ty = Math.floor(top / 256); ty <= Math.floor((top + MAP_SIZE - 1) / 256); ty++)
        tiles.push(html`<img src="https://tile.openstreetmap.org/${MAP_ZOOM}/${tx}/${ty}.png" alt="" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" style="left:${Math.round(tx * 256 - left)}px;top:${Math.round(ty * 256 - top)}px">`);
    return html`<figure class="area-map" aria-label="Map of the general area around ${label || "this member"}">
      <div class="area-tiles">${tiles}<span class="area-glow" aria-hidden="true"></span></div>
      <figcaption><span>${PIN}${label ? `Around ${label}` : "General area"}</span><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a></figcaption></figure>`;
  }
  // Swaps across borders are allowed (migration 025), with a reminder about shipping rules.
  const isAbroad = (other) => !!other && (other.country_code || "US") !== myCC();
  function abroadNote(other, { tick = false } = {}) {
    const them = Util.country(other.country_code || "US"), mine = myCountry();
    return html`<div class="notice abroad-note" style="margin-top:12px"><b>${GLOBE} ${other.display_name} lives in ${them.the}, you're in ${mine.the}.</b>
      <p class="small" style="margin:6px 0 0">Shipping perfume between countries has rules. Perfume contains alcohol, so many carriers treat it as dangerous goods, and some postal services won't take it in international mail at all. Customs may charge import duties or hold the package. Before you send anything, check your carrier's rules and both countries' import rules. You're each responsible for shipping legally.</p>
      ${tick ? html`<label class="check-row" style="margin-top:10px;display:flex;gap:8px;align-items:flex-start"><input type="checkbox" id="abroadOk" required> <span class="small">I'll check the shipping and customs rules before I send anything.</span></label>` : ""}</div>`;
  }
  // Where members can buy postage or a prepaid label themselves, straight from the carrier. Swapfume never sells labels or handles money.
  const POSTAGE = {
    US: { sites: [["USPS Click-N-Ship", "https://www.usps.com/ship/online-shipping.htm"], ["Pirate Ship", "https://www.pirateship.com/"]],
      how: html`Choose <b>USPS Ground Advantage</b> (perfume can't go by air) and answer <b>yes</b> when the site asks about hazardous materials.` },
    CA: { sites: [["Canada Post", "https://www.canadapost-postescanada.ca/cpc/en/personal/create-shipping-label.page"]],
      how: html`Choose <b>Regular Parcel</b> or <b>Expedited Parcel</b>, the ground services (perfume can't go by air).` },
    RO: { sites: [["FAN Courier", "https://www.fancourier.ro/"], ["Sameday", "https://sameday.ro/"], ["Cargus", "https://www.cargus.ro/"]],
      how: html`Book a delivery within Romania and say it's perfume, since some couriers and lockers don't take it. Never choose <b>ramburs</b> (cash on delivery).` }
  };
  const postageLinks = (cc) => (POSTAGE[cc] || POSTAGE.US).sites.map(([n, u], k) => html`${k ? " · " : ""}<a href="${u}" target="_blank" rel="noopener">${n} ↗</a>`);
  function labelHelp(cc, other) {
    return html`<div class="label-help small" style="margin-top:8px"><div><b>Where to buy one:</b> ${postageLinks(cc)}</div>
      <div style="margin-top:4px">${(POSTAGE[cc] || POSTAGE.US).how} You'll need ${other}'s ${Util.country(cc).postal} and the box size and weight, so ask in Messages below. Address the label <b>to you</b>.</div></div>`;
  }
  const SAFETY_TIPS = html`<ul class="tips">
    <li>Meet in a <b>busy public place</b> in daylight — a café, a library lobby, a mall.</li>
    <li><b>Tell a friend</b> where you're going and when; bring one along if you like.</li>
    <li>Don't share your home address; you don't need it for a meet-up.</li>
    <li>Check the bottles there and then. Swap only perfume — <b>no money, ever</b>.</li>
    <li>If anything feels off, leave, and report it from the swap page.</li></ul>`;

  function swapInfo(s, myReviewed) {
    const uid = state.uid, iAmP = s.proposer_id === uid;
    const other = iAmP ? s.recipient : s.proposer;
    const my = { shipped: iAmP ? s.proposer_shipped_at : s.recipient_shipped_at, received: iAmP ? s.proposer_received_at : s.recipient_received_at };
    const their = { shipped: iAmP ? s.recipient_shipped_at : s.proposer_shipped_at, received: iAmP ? s.recipient_received_at : s.proposer_received_at };
    const give = s.items.filter((x) => x.from_user_id === uid), get = s.items.filter((x) => x.from_user_id !== uid);
    const n = other ? other.display_name || "them" : "Former member";
    let label, needsMe = false, tone = "";
    const gift = !!s.is_gift;
    if (s.status === "proposed") { needsMe = !iAmP; label = iAmP ? `Waiting for ${n} to answer` : gift ? `${n} offered you a gift` : `${n} proposed a swap`; tone = needsMe ? "rose" : "gold"; }
    else if (s.status === "declined") { label = "Declined"; tone = "grey"; }
    else if (s.status === "cancelled") { label = "Withdrawn"; tone = "grey"; }
    else if (s.status === "accepted" && s.method === "meetup") {
      if (!my.received) { needsMe = true; label = s.meet_plan ? "Meet up, then confirm" : "Plan your meet-up"; tone = "rose"; }
      else { label = `Waiting for ${n} to confirm you met`; tone = "gold"; }
    }
    else if (s.status === "accepted" && gift && iAmP) {
      if (!my.shipped) { needsMe = true; label = "Ship your gift"; tone = "rose"; }
      else { label = `Waiting for ${n} to confirm it arrived`; tone = "gold"; }
    }
    else if (s.status === "accepted" && gift) {
      if (!their.shipped) { label = `Waiting for ${n} to ship your gift`; tone = "gold"; }
      else { needsMe = true; label = "Confirm your gift arrived"; tone = "rose"; }
    }
    else if (s.status === "accepted") {
      if (!my.shipped) { needsMe = true; label = "Ship your package"; tone = "rose"; }
      else if (their.shipped && !my.received) { needsMe = true; label = "Confirm their package arrived"; tone = "rose"; }
      else if (!their.shipped) { label = `Waiting for ${n} to ship`; tone = "gold"; }
      else { label = `Waiting for ${n} to confirm arrival`; tone = "gold"; }
    } else if (s.status === "completed") {
      if (!myReviewed) { needsMe = true; label = "Leave a review"; tone = "rose"; } else { label = "Completed"; tone = "ok"; }
    }
    return { iAmP, gift, other, name: n, my, their, give, get, label, needsMe, tone };
  }
  async function myReviewedSet() {
    const rs = await api.listReviews({ reviewerId: state.uid });
    return new Set(rs.map((r) => r.swap_id));
  }
  async function refreshSwapDot() {
    if (!state.uid) return;
    try {
      const [swaps, reviewed, unread, fr, reqs] = await Promise.all([api.listMySwaps(), myReviewedSet(), api.unreadThreads().catch(() => 0), api.listFriendships?.().catch(() => []) || [], api.listGiftRequests?.().catch(() => []) || []]);
      const n = swaps.filter((s) => swapInfo(s, reviewed.has(s.id)).needsMe).length + reqs.filter((r) => r.owner_id === state.uid && r.status === "waiting").length;
      $$("[data-swapdot]").forEach((d) => (d.hidden = !(n || unread)));
      $$("[data-msgdot]").forEach((d) => (d.hidden = !unread));
      const asks = fr.filter((r) => r.status === "received").length;
      $$("[data-commdot]").forEach((d) => (d.hidden = !asks));
    } catch (e) { /* not critical */ }
    refreshNotifCount();
  }
  // ---------- Notifications (migration 027) ----------
  let notifCount = 0;
  async function refreshNotifCount() {
    if (!state.uid) return;
    notifCount = await api.unreadNotifications().catch(() => 0);
    $$("[data-notifcount]").forEach((b) => { b.hidden = !notifCount; b.textContent = notifCount > 99 ? "99+" : String(notifCount); });
    $$(".bell").forEach((b) => b.setAttribute("aria-label", notifCount ? `Notifications, ${notifCount} unread` : "Notifications"));
    setTitle();
  }
  // What each kind says and where it leads (kept in step with supabase/functions/activity-email).
  function notifInfo(n) {
    const who = n.actor?.display_name || "A member", q = n.detail ? `“${n.detail.length > 90 ? n.detail.slice(0, 90) + "…" : n.detail}”` : "";
    const post = n.post_id ? `#/post/${n.post_id}` : "#/community", sw = `#/swap/${n.swap_id}`, ev = `#/meetup/${n.event_id}`;
    const T = {
      message: [`sent you a message`, n.thread_id ? `#/chat/${n.thread_id}` : "#/messages", "💬"],
      comment: [`commented on your post`, post, "💬"],
      also_commented: [`also commented on a post you joined`, post, "💬"],
      like: [`liked your post`, post, "♥"],
      friend_request: [`sent you a friend request`, "#/friends", "👋"],
      friend_accept: [`accepted your friend request`, `#/u/${n.actor_id}`, "🤝"],
      swap_proposal: [`would like to swap with you`, sw, "🔁"],
      gift: [`wants to give you a gift`, sw, "🎁"],
      gift_request: [`is asking for ${n.detail || "one of your perfumes"} as a gift`, "#/swaps", "🎁"],
      gift_request_accepted: [`said yes to your gift request: ${n.detail || "a perfume"} 💐`, sw, "🎁"],
      swap_accepted: [`accepted your swap`, sw, "🎉"],
      swap_declined: [`declined your swap`, sw, "🔁"],
      swap_cancelled: [`withdrew a swap proposal`, sw, "🔁"],
      swap_shipped: [`shipped their side of your swap`, sw, "📦"],
      swap_received: [`received your package`, sw, "📬"],
      swap_completed: [`completed your swap. Leave a review?`, sw, "✨"],
      review: [`left you a review`, `#/u/${state.uid}`, "★"],
      meetup_join: [`is coming to your meetup`, ev, "📍"],
      meetup_comment: [`commented on a meetup`, ev, "💬"],
      meetup_cancelled: [`cancelled a meetup you joined`, ev, "📍"],
      circle_join: [n.circle?.kind === "giveaway" ? `entered your giveaway` : `joined your pass-around`, `#/circle/${n.circle_id}`, "🫶"],
      circle_started: [`started the pass-around. You're on the route!`, `#/circle/${n.circle_id}`, "🧭"],
      circle_turn: [`sent the pass-around bottle on to you`, `#/circle/${n.circle_id}`, "📦"],
      circle_moved: [`received your pass-around bottle`, `#/circle/${n.circle_id}`, "🧭"],
      circle_won: [`drew you as a winner of their giveaway!`, `#/circle/${n.circle_id}`, "🎁"],
      circle_cancelled: [`cancelled a pass-around or giveaway you joined`, `#/circle/${n.circle_id}`, "🫶"],
      invite_joined: [`joined Swapfume with your invite! You're now friends.`, `#/u/${n.actor_id}`, "💐"],
      reply: [`replied to your comment`, post, "↩️"],
      mention: [`mentioned you`, post, "@"],
      claim_opened: [`opened a claim on a swap`, sw, "⚠️"],
      claim_resolved: [`closed a claim on your swap`, sw, "✅"],
      wish_listed: [`listed ${n.perfume ? pTitle(n.perfume) : "a perfume"} from your wishlist. It's open to swap!`, n.perfume_id ? `#/perfume/${n.perfume_id}` : "#/", "💝"]
    };
    const [what, link, icon] = T[n.kind] || ["did something on Swapfume", "#/", "•"];
    const about = n.post?.body ? `“${n.post.body.slice(0, 60)}${n.post.body.length > 60 ? "…" : ""}”` : n.event?.title || n.circle?.title || "";
    return { who, what, link, icon, quote: n.kind.startsWith("gift_request") ? "" : q || (["like", "meetup_join"].includes(n.kind) || n.kind.startsWith("circle_") ? about : ""), text: `${who} ${what}` };
  }
  let stopNotif = null, notifPoll = null;
  function watchNotifications() {
    if (stopNotif) stopNotif();
    clearInterval(notifPoll); stopNotif = null;
    if (!state.uid) return;
    // Instant when Supabase Realtime is on; a quiet check every minute either way.
    stopNotif = api.onNotification((n) => {
      refreshNotifCount();
      if (location.hash === "#/notifications") { route(); return; }
      if (n.kind === "message" && location.hash === `#/chat/${n.thread_id}`) return;
      api.listNotifications({ limit: 1 }).then(([x]) => { if (x && x.id === n.id) toast(notifInfo(x).text); }).catch(() => {});
    });
    notifPoll = setInterval(() => { if (!document.hidden) refreshNotifCount(); }, 60000);
  }

  // ======================================================================
  // PAGES
  // ======================================================================
  // ---------- Age, legal pages, password reset ----------
  function isAdult(dateStr) {
    const d = new Date(String(dateStr || "") + "T00:00:00");
    if (isNaN(d) || d.getFullYear() < 1900) return false;
    const cut = new Date(); cut.setFullYear(cut.getFullYear() - CFG.MIN_AGE);
    return d <= cut;
  }
  const backLink = () => html`<a href="#/" class="btn ghost small">&larr; ${state.uid ? "Back" : "Back to sign in"}</a>`;

  function pageLegal(kind) {
    const doc = window.LEGAL[kind];
    // doc.body is fixed text written in js/legal.js (no member input), so it is inserted as-is.
    setView(html`${backLink()}<article class="card legal" style="margin-top:10px"><div class="eyebrow">${CFG.APP_NAME}</div><h1>${doc.title}</h1>
      ${doc.updated ? html`<p class="small muted">Last updated ${doc.updated}</p>` : ""}${raw(doc.body)}</article>`);
  }

  // A new sign-up confirmation email, for when the first one expired, was used already, or never arrived.
  function pageResendConfirm(params) {
    setView(html`${backLink()}<form class="card narrow" id="rcForm" style="margin-top:10px"><h1>Confirm your email</h1>
      <p class="muted">Enter the email you signed up with and we'll send you a fresh confirmation link. Open it on this device, and only once.</p>
      <div class="field"><label for="rcEm">Email</label><input id="rcEm" type="email" required autocomplete="email" value="${params?.get("email") || ""}"></div>
      <div class="field"><button class="btn block" id="rcBtn">Send a new confirmation email</button></div><div id="rcOut"></div></form>`);
    $("#rcForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#rcBtn"), async () => {
        await api.resendConfirmation($("#rcEm").value);
        $("#rcOut").innerHTML = val(api.mode === "demo"
          ? html`<div class="notice"><b>Demo mode:</b> no email is sent, and demo accounts don't need confirming.</div>`
          : html`<div class="notice">If that email is waiting to be confirmed, a new link is on its way. Check your inbox (and spam). It can take a minute to arrive.</div>`);
      });
    });
  }

  function pageForgot() {
    setView(html`${backLink()}<form class="card narrow" id="fpForm" style="margin-top:10px"><h1>Forgot your password?</h1>
      <p class="muted">Enter the email you signed up with. We'll send you a link to choose a new password.</p>
      <div class="field"><label for="fpEm">Email</label><input id="fpEm" type="email" required autocomplete="email"></div>
      <div class="field"><button class="btn block" id="fpBtn">Send reset link</button></div><div id="fpOut"></div></form>`);
    $("#fpForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#fpBtn"), async () => {
        const r = await api.requestPasswordReset($("#fpEm").value);
        $("#fpOut").innerHTML = val(api.mode === "demo"
          ? (r.demoLink ? html`<div class="notice"><b>Demo mode:</b> no email is sent. In the real app the member gets an email with a link. <a href="#/reset-password">Open the reset link</a></div>`
                        : html`<div class="notice">If an account exists for that email, a reset link is on its way.</div>`)
          : html`<div class="notice">If an account exists for that email, a reset link is on its way. Check your inbox (and spam). The link works once and expires after a while.</div>`);
      });
    });
  }

  function pageResetPassword() {
    if (!api.canResetPassword()) {
      return setView(html`${backLink()}<div class="empty"><h3>This link has expired</h3><p>Reset links work once and only for a short time. Ask for a new one.</p><a class="btn" href="#/forgot">Send a new link</a></div>`);
    }
    setView(html`<form class="card narrow" id="rpForm"><h1>Choose a new password</h1>
      <div class="field"><label for="rp1">New password</label><input id="rp1" type="password" required minlength="8" autocomplete="new-password"><p class="hint">At least 8 characters.</p></div>
      <div class="field"><label for="rp2">Type it again</label><input id="rp2" type="password" required minlength="8" autocomplete="new-password"></div>
      <div class="field"><button class="btn block" id="rpBtn">Save new password</button></div></form>`);
    $("#rpForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#rpBtn"), async () => {
        if ($("#rp1").value !== $("#rp2").value) throw new Error("The two passwords don't match.");
        await api.updatePassword($("#rp1").value);
        toast("Password changed. You're signed in.");
        await onAuth(true); go("/");
      });
    });
  }

  function pageAgeGate() {
    setView(html`<form class="card narrow" id="agForm"><div class="eyebrow">One quick check</div><h1>Please confirm your age</h1>
      <p class="muted">Swapfume is only for people ${CFG.MIN_AGE} and older, because swaps mean shipping perfume and sharing addresses with other members. We keep only a yes/no — never your birthday.</p>
      <div class="field"><label for="agDob">Date of birth</label><input id="agDob" type="date" required min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}" autocomplete="bday"></div>
      <div class="field"><label for="agCc">Country you live in</label><select id="agCc">${Util.COUNTRIES.map((c) => html`<option value="${c.code}" ${c.code === (state.profile?.country_code || "US") ? raw("selected") : ""}>${c.name}</option>`)}</select></div>
      <div class="field row"><button class="btn" id="agBtn">Confirm</button><button type="button" class="btn ghost" id="agOut">Sign out</button></div></form>`);
    $("#agOut").addEventListener("click", () => api.signOut());
    $("#agForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#agBtn"), async () => {
        if (!isAdult($("#agDob").value)) throw new Error(`Sorry — Swapfume is only for people ${CFG.MIN_AGE} or older.`);
        await api.confirmAdult($("#agDob").value);
        if ($("#agCc").value !== (state.profile?.country_code || "US")) await api.setMyCountry($("#agCc").value).catch(() => {});
        const inv = pendingInvite();
        if (inv) { try { localStorage.removeItem("swapfume_invite"); } catch (e) { /* ignore */ } const name = await api.claimInvite(inv).catch(() => null); if (name) toast(`You and ${name} are now friends 💐`); }
        state.profile = await api.getProfile(state.uid); route();
      });
    });
  }

  function deleteAccountDialog() {
    openModal(html`<form class="dlg" id="delForm"><h3>Delete your account?</h3>
      <p class="muted small">This can't be undone. We remove your profile, collection, wishlist, photos, address and block list, and withdraw any open proposals. Swaps you completed stay in your partners' history, and reviews you wrote (of swaps and of perfumes) stay as “Former member” — delete perfume reviews first if you'd rather they go. Reviews about you are removed.</p>
      <p class="muted small">If a swap is in progress (accepted but not yet received), finish it first.</p>
      <label for="delType">Type <b>DELETE</b> to confirm</label><input id="delType" type="text" autocomplete="off" required>
      <div class="dlg-actions"><button type="button" class="btn secondary" data-close>Keep my account</button><button class="btn danger" id="delGo">Delete forever</button></div></form>`,
    (m) => $("#delForm", m).addEventListener("submit", (e) => {
      e.preventDefault();
      if ($("#delType", m).value.trim().toUpperCase() !== "DELETE") { toast("Type DELETE to confirm.", "error"); return; }
      run($("#delGo", m), async () => { await api.deleteAccount(); modal.close(); location.hash = "/"; toast("Your account has been deleted. Take care!"); });
    }));
  }

  // "Download on the App Store" badge (Apple's official artwork). Not shown inside the iPhone app itself.
  const isNativeApp = () => !!window.Capacitor?.isNativePlatform?.();
  function appStoreBadge(cls = "") {
    if (!CFG.APP_STORE_URL || isNativeApp()) return "";
    return html`<a class="app-badge ${cls}" href="${CFG.APP_STORE_URL}" target="_blank" rel="noopener"><img src="icons/app-store-badge.svg" alt="Download on the App Store" width="150" height="50"></a>`;
  }

  async function pageWelcome() {
    document.body.classList.add("signed-out");
    const demo = api.mode === "demo";
    // A good first guess for the country picker, from the device's time zone (the member can change it).
    let tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { /* older browser */ }
    const guessCC = tz === "Europe/Bucharest" ? "RO"
      : /^America\/(Toronto|Vancouver|Montreal|Edmonton|Winnipeg|Halifax|Regina|St_Johns|Moncton|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay)/.test(tz) ? "CA" : "US";
    // Two friendly illustrated members (drawn here, not photos of real people).
    // The two members and the bottles they swap come from the weekly artist theme (js/theme-art.js).
    const T = window.SwapfumeTheme || {};
    const PERSON_SVG = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="4"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></svg>`;
    const AVATAR_L = raw(T.avatarLeft || PERSON_SVG), AVATAR_R = raw(T.avatarRight || PERSON_SVG);
    const ROSE_BOTTLE = raw(T.bottleLeft || val(bottleSvg({ brand: "a", name: "c" }, "full")));
    const VANILLA_BOTTLE = raw(T.bottleRight || val(bottleSvg({ brand: "b", name: "x" }, "decant")));
    setView(html`<section class="welcome circle">
      <div class="w-top">
        <span class="wordmark"><img src="icons/icon.svg" alt="" class="wordmark-mark">Swapfume<span class="wordmark-tag">Sharing is caring</span></span>
        <button type="button" class="btn secondary small" id="jumpIn">Sign in</button>
      </div>
      <div class="w-hero hero">
        <span class="w-pill" data-in>A perfume swap community</span>
        <h1 data-in>Swap the scents <em>you love.</em></h1>
        <p class="lead" data-in>Trade samples, decants and bottles with fellow perfume lovers. No money, ever — just generosity and good packing.</p>
        <div class="row w-cta" data-in><button type="button" class="btn" id="jumpUp">Create account</button>${appStoreBadge("hero-badge")}</div>
        <div class="w-loop" aria-hidden="true">
          <svg class="orbit" viewBox="0 0 420 200" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="2 9">
            <path d="M70 88 C150 14 270 14 350 88" stroke="var(--teal-deco)"/><path d="M350 112 C270 186 150 186 70 112" stroke="var(--accent-fill)"/>
          </svg>
          <span class="w-who l">${AVATAR_L}</span><span class="w-who r">${AVATAR_R}</span>
          <span class="w-tok t1">${ROSE_BOTTLE}</span><span class="w-tok t2">${VANILLA_BOTTLE}</span>
        </div>
      </div>
      <ol class="w-steps">
        <li data-in><h3>List your shelf</h3><p>List what you have, what you'd trade, and what you're hunting for.</p></li>
        <li data-in><h3>Get matched</h3><p>We find people who have what you want <i>and</i> want what you have.</p></li>
        <li data-in><h3>Swap with confidence</h3><p>Addresses stay private until both of you accept the swap.</p><p>Reviews and a completed-swap count help you trade with confidence.</p></li>
      </ol>
      ${missionBlock()}
      <div class="w-join" id="join">
        <div>
          <h2>Join the circle</h2>
          <p class="muted">Open in ${Util.openCountriesText()}. Matches and meetups are in your own country, and you can make friends anywhere.</p>
          <button type="button" class="btn secondary small" id="askCountry">${GLOBE} Add my country</button>
          <div id="askHost" hidden>${countryRequestForm()}</div>
        </div>
      <div class="card" id="authCard">
        <div id="inviteHost"></div>
        ${(CFG.OAUTH_PROVIDERS || []).length ? html`<div class="oauth">${(CFG.OAUTH_PROVIDERS || []).map((pr) => html`<button type="button" class="btn secondary block oauth-btn" data-oauth="${pr}">${raw(OAUTH_ICON[pr] || "")}<span>Continue with ${pr === "apple" ? "Apple" : pr === "google" ? "Google" : pr}</span></button>`)}
          <p class="small muted" style="margin:4px 0 0;text-align:center">You'll confirm you're ${CFG.MIN_AGE}+ on the next screen.</p><div class="or"><span>or with email</span></div></div>` : ""}
        <div class="tabs" role="tablist"><button role="tab" aria-selected="true" data-tab="in">Sign in</button><button role="tab" aria-selected="false" data-tab="up">Create account</button></div>
        <form id="authForm">
          <div class="field" id="nameField" hidden><label for="dn">Display name</label><input id="dn" type="text" maxlength="40" autocomplete="nickname" placeholder="What should people call you?"></div>
          <div class="field"><label for="em">Email</label><input id="em" type="email" required autocomplete="email"></div>
          <div class="field"><label for="pw">Password</label><input id="pw" type="password" required minlength="8" autocomplete="current-password"><p class="hint" id="pwHint" hidden>At least 8 characters.</p></div>
          <div class="field" id="ccField" hidden><label for="cc">Country you live in</label><select id="cc">${Util.COUNTRIES.map((c) => html`<option value="${c.code}" ${c.code === guessCC ? raw("selected") : ""}>${c.name}</option>`)}</select>
            <p class="hint">You'll see matches and meetups in your country.</p></div>
          <div class="field" id="dobField" hidden><label for="dob">Date of birth</label><input id="dob" type="date" min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}" autocomplete="bday"><p class="hint">Swapfume is for people ${CFG.MIN_AGE} and older. We keep only a yes/no — never your birthday.</p></div>
          <div class="field"><button class="btn block" id="authBtn">Sign in</button></div>
          <p class="small" id="forgotRow" style="margin:0"><a href="#/forgot">Forgot password?</a> · <a href="#/confirm-email">Resend confirmation email</a></p>
          <p class="small muted" id="agreeRow" hidden style="margin:0">By creating an account you agree to the <a href="#/terms">Terms of Use</a> and <a href="#/privacy">Privacy Policy</a>, and confirm you are ${CFG.MIN_AGE} or older.</p>
        </form>
        ${demo ? html`<hr class="soft"><div class="notice"><b>Demo mode.</b> Nothing leaves this browser. Create any account (e.g. you@test.com), or step in as a pretend member:</div>
          <div class="row" style="margin-top:10px" id="demoUsers">${api.demoUsers().filter((u) => u.id.startsWith("m-")).map((u) => html`<button class="btn small secondary" data-as="${u.id}">${u.display_name}${u.is_admin ? " (admin)" : ""}</button>`)}</div>` : ""}
      </div></div></section>`);
    let mode = "in";
    $$("[data-tab]").forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.tab;
      $$("[data-tab]").forEach((x) => x.setAttribute("aria-selected", x === b));
      $("#nameField").hidden = mode === "in"; $("#pwHint").hidden = mode === "in";
      $("#dobField").hidden = mode === "in"; $("#dob").required = mode === "up"; $("#ccField").hidden = mode === "in";
      $("#forgotRow").hidden = mode === "up"; $("#agreeRow").hidden = mode === "in";
      $("#authBtn").textContent = mode === "in" ? "Sign in" : "Create account";
      $("#pw").autocomplete = mode === "in" ? "current-password" : "new-password";
    }));
    $("#authForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#authBtn"), async () => {
        const email = $("#em").value, password = $("#pw").value;
        if (mode === "in") await api.signIn({ email, password });
        else {
          const birthdate = $("#dob").value;
          if (!birthdate) throw new Error("Please enter your date of birth.");
          if (!isAdult(birthdate)) throw new Error(`Sorry — you must be ${CFG.MIN_AGE} or older to join Swapfume.`);
          const r = await api.signUp({ email, password, display_name: $("#dn").value, birthdate, country_code: $("#cc").value });
          if (r.needsConfirmation) { toast("Check your email to confirm your account, then sign in."); return; }
          sessionStorage.setItem("swapfume_new", "1");
        }
      });
    });
    $$("[data-as]").forEach((b) => b.addEventListener("click", () => api.demoSwitchUser(b.dataset.as)));
    $$("[data-oauth]").forEach((b) => b.addEventListener("click", () => run(b, () => api.signInWithProvider(b.dataset.oauth))));
    const inv = pendingInvite();
    if (inv) api.invitePreview(inv).then((name) => { const h = $("#inviteHost"); if (name && h) h.innerHTML = val(html`<div class="notice rose invite-banner">💐 <b>${name}</b> invited you to Swapfume. Join and you'll be friends right away.</div>`); }).catch(() => {});
    $("#askCountry").addEventListener("click", () => { $("#askHost").hidden = false; $("#askCountry").hidden = true; $("#acCountry").focus(); });
    bindCountryRequestForm();
    // "Sign in" (top) and "Create account" (hero) jump down to the form with the right tab chosen.
    const jump = (tab, field) => {
      $(`[data-tab="${tab}"]`).click();
      $("#authCard").scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "start" });
      $(field).focus({ preventScroll: true });
    };
    $("#jumpIn").addEventListener("click", () => jump("in", "#em"));
    $("#jumpUp").addEventListener("click", () => jump("up", "#dn"));
    animateWelcome();
  }

  // ---------- Welcome-page motion (Motion library, motion.dev) ----------
  // Only runs when the visitor hasn't asked their device to reduce motion. Without the library
  // (slow network, offline app) the page simply appears as it is: nothing is ever hidden first.
  const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  function animateWelcome() {
    if (reducedMotion()) return;
    const run = (entrance) => {
      const M = window.Motion, sec = $(".welcome.circle");
      if (!M || !sec || !sec.isConnected) return;
      const ease = [0.22, 1, 0.36, 1];
      // 1. Entrance (only when the page has just appeared): text and the three steps rise in, one after another.
      if (entrance) M.animate($$("[data-in]", sec), { opacity: [0, 1], transform: ["translateY(22px)", "translateY(0px)"] }, { duration: 0.75, delay: M.stagger(0.07), ease });
      // 2. The two members pop in, then their bottles trade places along the arcs: three times, then rest.
      M.animate($$(".w-who", sec), { opacity: [0, 1], transform: ["scale(.5)", "scale(1)"] }, { delay: M.stagger(0.15, { startDelay: 0.35 }), type: "spring", stiffness: 220, damping: 14 });
      const loop = $(".w-loop", sec), x = Math.max(50, loop.offsetWidth / 2 - 100), y = loop.offsetHeight * 0.36;
      const path = (sx) => [`translate(${-sx * x}px, ${-sx * 4}px)`, `translate(0px, ${-sx * y}px)`, `translate(${sx * x}px, ${sx * 4}px)`];
      $(".w-tok.t1", sec).style.transform = path(1)[0]; $(".w-tok.t2", sec).style.transform = path(-1)[0];
      M.animate($(".w-tok.t1", sec), { transform: path(1) }, { duration: 2.2, delay: 0.9, repeat: 2, repeatType: "reverse", ease: "easeInOut" });
      M.animate($(".w-tok.t2", sec), { transform: path(-1) }, { duration: 2.2, delay: 0.9, repeat: 2, repeatType: "reverse", ease: "easeInOut" });
    };
    if (window.Motion) run(true);
    else $("#motionLib")?.addEventListener("load", () => run(false), { once: true });
  }

  // ---------- Decanting guide with supply links (Amazon Associates) ----------
  // Links appear only for countries with a tracking ID in CFG.AMAZON_TAGS; otherwise the list shows as plain text.
  const AMAZON_STORES = { US: "amazon.com", CA: "amazon.ca" };
  const DECANT_SUPPLIES = [
    ["Refillable glass atomizers (5–10 ml)", "For decants. Glass keeps the scent true; pick ones with a screw-on sprayer.", "refillable glass perfume atomizer 5ml"],
    ["Glass sample vials with sprayers (1–2 ml)", "For samples. Small enough to send several in one envelope.", "2ml glass perfume sample vials spray"],
    ["Decanting kit: mini funnels and pipettes", "Clean transfers from a splash bottle or an unscrewed atomizer.", "perfume decanting kit funnel pipette"],
    ["Spray-to-spray transfer tool", "Fills an atomizer straight from a bottle's sprayer, no unscrewing.", "perfume decant transfer tool"],
    ["Small waterproof labels", "Write the perfume, concentration and fill date on every vial.", "small waterproof labels for vials"],
    ["Mini zip bags", "One bag per vial, so a leak stays inside.", "small zip lock bags 2x3"],
    ["Small padded mailers", "Cushioned envelopes for samples and small decants.", "small bubble mailers padded envelopes"],
  ];
  function supplyLink(query) {
    const cc = state.profile?.country_code || "US", tag = (CFG.AMAZON_TAGS || {})[cc], store = AMAZON_STORES[cc];
    return tag && store ? `https://www.${store}/s?k=${encodeURIComponent(query)}&tag=${encodeURIComponent(tag)}` : "";
  }
  const hasSupplyLinks = () => !!supplyLink("x");
  const AMAZON_DISCLOSURE = "As an Amazon Associate, Swapfume earns from qualifying purchases. It doesn't change the price you pay.";
  async function pageNotifications() {
    const list = await api.listNotifications();
    const day = (d) => { const t = new Date(d), n = new Date(); const diff = (new Date(n.toDateString()) - new Date(t.toDateString())) / 864e5; return diff < 1 ? "Today" : diff < 2 ? "Yesterday" : diff < 7 ? "This week" : "Earlier"; };
    const groups = [];
    list.forEach((n) => { const g = day(n.created_at); const last = groups[groups.length - 1]; if (last && last[0] === g) last[1].push(n); else groups.push([g, [n]]); });
    const unread = list.filter((n) => !n.read_at).length;
    setView(html`<div class="narrow" style="max-width:720px;margin:0 auto">
      <div class="page-head row" style="justify-content:space-between;align-items:end"><div><div class="eyebrow">Activity</div><h1>Notifications</h1></div>
        ${unread ? html`<button class="btn small secondary" id="readAll">Mark all as read</button>` : ""}</div>
      ${list.length ? groups.map(([g, ns]) => html`<h2 class="notif-day">${g}</h2><ul class="notif-list">${ns.map((n) => { const i = notifInfo(n); return html`
        <li class="notif${n.read_at ? "" : " unread"}" data-n="${n.id}">
          <a href="${i.link}" class="notif-link" data-open="${n.id}">
            <span class="notif-av">${n.actor ? avatar(n.actor) : html`<span class="avatar">•</span>`}<span class="notif-ico" aria-hidden="true">${i.icon}</span></span>
            <span class="notif-body"><span><b>${i.who}</b> ${i.what}</span>${i.quote ? html`<span class="notif-quote">${i.quote}</span>` : ""}<span class="notif-time">${ago(n.created_at)}</span></span>
          </a>
          <button class="notif-x" data-del="${n.id}" aria-label="Remove this notification">×</button>
        </li>`; })}</ul>`)
      : html`<div class="empty"><h3>You're all caught up</h3><p>When someone messages you, comments, sends a friend request or answers a swap, it shows up here.</p></div>`}
      <p class="small muted" style="margin-top:20px">Emails about this activity: <a href="#/me">change under Me</a>.</p></div>`);
    $("#readAll")?.addEventListener("click", () => run($("#readAll"), async () => { await api.markNotificationsRead(); route(); }));
    $$("[data-open]").forEach((a) => a.addEventListener("click", () => { api.markNotificationsRead(a.dataset.open).then(refreshNotifCount).catch(() => {}); }));
    $$("[data-del]").forEach((b) => b.addEventListener("click", () => run(null, async () => { await api.deleteNotification(b.dataset.del); b.closest("li").hidden = true; refreshNotifCount(); })));
    // Seen: clear the badge a moment after the page shows (the unread ones stay highlighted until you leave).
    if (unread) setTimeout(() => { if (location.hash === "#/notifications") api.markNotificationsRead().then(refreshNotifCount).catch(() => {}); }, 1500);
  }

  async function pageSaved() {
    const [posts, friends] = await Promise.all([api.listSavedPosts(), friendMap()]);
    setView(html`<div class="page-head"><div class="eyebrow">Just for you</div><h1>Saved posts</h1><p>Posts you saved for later. Only you can see this list.</p></div>
      ${communityTabs("saved")}
      <div class="post-list" id="posts">${posts.length ? posts.map((p) => postCard(p, { friends })) : html`<div class="empty"><h3>Nothing saved yet</h3><p>Tap 🔖 Save on any post to keep it here.</p></div>`}</div>`);
    bindPosts($("#posts"));
  }
  async function pageSearch(params) {
    const q = (params?.get?.("q") || "").trim();
    const [people, posts, friends] = q.length >= 2 ? await Promise.all([api.searchPeople(q), api.searchPosts(q), friendMap()]) : [[], [], new Map()];
    setView(html`<div class="page-head"><div class="eyebrow">Find people and posts</div><h1>Search</h1></div>
      ${communityTabs("search")}
      <form class="row" id="sForm" style="gap:8px;margin-bottom:16px"><input id="sQ" type="search" class="grow" value="${q}" placeholder="A name, a perfume, a word…" aria-label="Search people and posts"><button class="btn">Search</button></form>
      ${q.length >= 2 ? html`
        <h2 class="section-title">People</h2>
        ${people.length ? html`<ul class="list card">${people.map((u) => html`<li class="friend-row">${avatar(u)}<div class="grow"><a href="#/u/${u.id}"><b>${u.display_name}</b></a><div class="small muted">${[u.city, u.country].filter(Boolean).join(", ")}</div></div>
          ${friends.get(u.id) === "friends" ? html`<span class="small muted">Friend</span>` : ""}</li>`)}</ul>` : html`<p class="muted">No members match “${q}”.</p>`}
        <h2 class="section-title">Posts</h2>
        <div class="post-list" id="posts">${posts.length ? posts.map((p) => postCard(p, { friends })) : html`<p class="muted">No posts mention “${q}”.</p>`}</div>
        <p class="small muted">Looking for a perfume? <a href="#/catalog?q=${encodeURIComponent(q)}">Search the catalog for “${q}”</a>.</p>`
      : html`<p class="muted">Type at least 2 letters.</p>`}`);
    $("#sForm").addEventListener("submit", (e) => { e.preventDefault(); go(`/search?q=${encodeURIComponent($("#sQ").value.trim())}`); });
    if (!q) $("#sQ").focus();
    if ($("#posts")) bindPosts($("#posts"));
  }

  // ---------- Groups (migration 030) ----------
  async function pageGroups() {
    const gs = await api.listGroups();
    const mine = gs.filter((g) => g.joined), rest = gs.filter((g) => !g.joined);
    const card = (g) => html`<a class="group-card card" href="#/group/${g.id}"><span class="group-emoji" aria-hidden="true">${g.emoji}</span>
      <span class="group-body"><b>${g.name}</b><span class="small muted">${g.description}</span><span class="small muted">${g.member_count} member${g.member_count === 1 ? "" : "s"}${g.joined ? " · joined" : ""}</span></span></a>`;
    setView(html`<div class="page-head"><div class="eyebrow">Find your people</div><h1>Groups</h1><p>Clubs for every taste, open to members in every country. Join a few and their posts gather in each group.</p></div>
      ${communityTabs("groups")}
      ${mine.length ? html`<h2 class="section-title">Your groups</h2><div class="group-list">${mine.map(card)}</div>` : ""}
      <div class="row between" style="margin-top:18px"><h2 class="section-title" style="margin:0">${mine.length ? "More groups" : "All groups"}</h2><a class="btn small secondary" href="#/group/new">Start a group</a></div>
      <div class="group-list" style="margin-top:10px">${rest.map(card)}</div>`);
  }
  async function pageGroup(id) {
    const [g, posts, friends] = await Promise.all([api.getGroup(id), api.listPosts({ groupId: id }), friendMap()]);
    if (!g) return setView(html`<div class="empty"><h3>Group not found</h3><a class="btn secondary" href="#/groups">All groups</a></div>`);
    setView(html`<a href="#/groups" class="btn ghost small">&larr; Groups</a>
      <div class="group-head card"><span class="group-emoji big" aria-hidden="true">${g.emoji}</span>
        <div class="grow"><h1 style="margin:0">${g.name}</h1><p class="muted" style="margin:6px 0">${g.description}</p>
          <span class="small muted">${g.member_count} member${g.member_count === 1 ? "" : "s"}${g.is_official ? " · a Swapfume group" : ""}</span></div>
        <div>${g.joined ? html`<button class="btn small ghost" id="gLeave">Leave</button>` : html`<button class="btn" id="gJoin">Join</button>`}
          ${state.profile?.is_admin ? html`<button class="btn small ghost" id="gHide">${g.is_hidden ? "Unhide" : "Hide"} group</button>` : ""}</div></div>
      ${g.joined ? composer(g) : html`<p class="notice">Join the group to post here. Anyone can read along.</p>`}
      <div class="post-list" id="posts">${posts.length ? posts.map((p) => postCard(p, { friends }))
        : html`<div class="empty"><h3>No posts yet</h3><p>${g.joined ? "Start the conversation!" : "Join and start the conversation!"}</p></div>`}</div>`);
    $("#gJoin")?.addEventListener("click", () => run($("#gJoin"), async () => { await api.joinGroup(g.id, true); toast(`Welcome to ${g.name}!`); route(); }));
    $("#gLeave")?.addEventListener("click", () => run($("#gLeave"), async () => { await api.joinGroup(g.id, false); route(); }));
    $("#gHide")?.addEventListener("click", () => run($("#gHide"), async () => { await api.setGroupHidden(g.id, !g.is_hidden); route(); }));
    if (g.joined) bindComposer(() => route(), g.id);
    bindPosts($("#posts"));
  }
  function pageGroupNew() {
    setView(html`<a href="#/groups" class="btn ghost small">&larr; Groups</a>
      <div class="page-head" style="margin-top:8px"><h1>Start a group</h1><p>A club for a taste, a style or a place. You can start up to 2.</p></div>
      <form class="card" id="gForm">
        <div class="row" style="gap:12px;align-items:flex-end"><div class="field" style="width:90px"><label for="gEmoji">Emoji</label><input id="gEmoji" maxlength="8" value="🫧"></div>
          <div class="field grow"><label for="gName">Name</label><input id="gName" maxlength="60" required placeholder="e.g. Rose lovers"></div></div>
        <div class="field"><label for="gDesc">What's it about?</label><textarea id="gDesc" rows="3" maxlength="500" placeholder="Who is this group for?"></textarea></div>
        <button class="btn" id="gGo">Create group</button></form>`);
    $("#gForm").addEventListener("submit", (e) => { e.preventDefault(); run($("#gGo"), async () => { const id = await api.createGroup({ name: $("#gName").value, description: $("#gDesc").value, emoji: $("#gEmoji").value }); toast("Group created!"); go(`/group/${id}`); }); });
  }

  // ---------- Tracking numbers and claims (migration 033) ----------
  const CLAIM_KIND = { not_arrived: "Didn't arrive", damaged: "Arrived damaged", not_as_described: "Not as described" };
  function trackLink(t) {
    const v = String(t || "").replace(/\s+/g, "");
    if (/^1Z[0-9A-Z]{16}$/i.test(v)) return `https://www.ups.com/track?tracknum=${v}`;
    if (/^(94|93|92|95)\d{18,20}$/.test(v) || /^[A-Z]{2}\d{9}US$/i.test(v)) return `https://tools.usps.com/go/TrackConfirmAction?tLabels=${v}`;
    if (/^\d{12}$|^\d{15}$/.test(v)) return `https://www.fedex.com/fedextrack/?trknbr=${v}`;
    if (/^[A-Z]{2}\d{9}CA$/i.test(v) || /^\d{16}$/.test(v)) return `https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=${v}`;
    return `https://www.google.com/search?q=${encodeURIComponent("track package " + t)}`;
  }
  async function mountShipping(s, info, on) {
    const host = $("#shipHost"); if (!host) return;
    const claims = await api.listClaims({ swapId: s.id });
    const mine = info.iAmP ? s.proposer_tracking : s.recipient_tracking, theirs = info.iAmP ? s.recipient_tracking : s.proposer_tracking;
    const giverOnly = info.gift && info.iAmP;
    const waitedWeek = info.their.shipped && new Date(info.their.shipped) < Date.now() - 7 * 864e5;
    const canClaim = !giverOnly && (info.their.shipped || info.my.received);
    const myOpen = claims.find((c) => c.opened_by === state.uid && c.status === "open");
    host.innerHTML = val(html`<div class="card"><h3>📦 Shipping</h3>
      ${info.my.shipped && !(info.gift && !info.iAmP) ? html`<form class="row" id="trkForm" style="gap:8px"><label for="trkIn" class="visually-hidden">Your tracking number</label>
        <input id="trkIn" class="grow" maxlength="60" value="${mine || ""}" placeholder="Your tracking number (optional)"><button class="btn small">${mine ? "Update" : "Add"}</button></form>
        ${mine ? html`<p class="small muted" style="margin:6px 0 0">${on} can follow your package: <a href="${trackLink(mine)}" target="_blank" rel="noopener">${mine}</a></p>` : ""}` : ""}
      ${theirs ? html`<p style="margin:10px 0 0">${on}'s tracking: <a href="${trackLink(theirs)}" target="_blank" rel="noopener"><b>${theirs}</b> ↗</a></p>`
        : info.their.shipped ? html`<p class="small muted" style="margin:10px 0 0">${on} shipped ${fmtDate(info.their.shipped)} without a tracking number.</p>` : ""}
      ${claims.map((c) => html`<div class="notice ${c.status === "open" ? "rose" : "ok"}" style="margin-top:12px"><b>${c.status === "open" ? "Claim open" : "Claim closed"}: ${CLAIM_KIND[c.kind]}</b>
        <div class="small">${c.opened_by === state.uid ? "You opened it" : `${c.opener?.display_name || on} opened it`} ${fmtDate(c.created_at)}. ${c.status === "open" ? "An admin will look at it and talk to you both. Keep talking in the messages below." : html`<b>Resolution:</b> ${c.resolution || "(no note)"}`}</div>
        ${c.status === "open" && c.opened_by === state.uid ? html`<button class="linklike small" data-withdraw="${c.id}">It's sorted, close my claim</button>` : ""}</div>`)}
      ${canClaim && !myOpen ? html`<details class="claim-box" style="margin-top:12px"><summary class="small">Something went wrong?</summary>
        <form id="claimForm" class="stack" style="margin-top:8px">
          <label class="radio-card"><input type="radio" name="ck" value="not_arrived" ${info.my.received || !waitedWeek ? raw("disabled") : raw("checked")}><span><b>It didn't arrive</b><br><span class="small muted">${info.my.received ? "You marked it as received." : waitedWeek ? "It was shipped more than 7 days ago." : "Available 7 days after it was shipped. Most packages arrive within a week."}</span></span></label>
          <label class="radio-card"><input type="radio" name="ck" value="damaged" ${info.my.received || !waitedWeek ? raw("checked") : ""}><span><b>It arrived damaged</b><br><span class="small muted">Leaked, broken or crushed.</span></span></label>
          <label class="radio-card"><input type="radio" name="ck" value="not_as_described"><span><b>Not as described</b><br><span class="small muted">A different perfume, much less than listed, or not what was agreed.</span></span></label>
          <textarea id="claimTxt" rows="3" maxlength="1000" placeholder="What happened? Photos help: you can send them in the messages below."></textarea>
          <p class="hint" style="margin:0">${on} and the Swapfume admins are told. First, try sending ${on} a message: most problems are a delay or a mix-up.</p>
          <button class="btn small secondary" id="claimGo">Open a claim</button></form></details>` : ""}
    </div>`);
    $("#trkForm")?.addEventListener("submit", (e) => { e.preventDefault(); run($("#trkForm button"), async () => { await api.setTracking(s.id, $("#trkIn").value); toast($("#trkIn").value.trim() ? `Saved. ${on} can follow it now.` : "Tracking number removed."); route(); }); });
    $("#claimForm")?.addEventListener("submit", (e) => { e.preventDefault(); run($("#claimGo"), async () => { await api.openClaim(s.id, $("input[name=ck]:checked", host)?.value, $("#claimTxt").value); toast("Claim opened. An admin will be in touch."); route(); }); });
    $$("[data-withdraw]", host).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.resolveClaim(b.dataset.withdraw, "Closed by the member who opened it: sorted out between them."); route(); })));
  }

  // ---------- Pass-arounds and giveaways (migration 029) ----------
  const CIRCLE_KIND = { passaround: ["Pass-around", "teal"], giveaway: ["Giveaway", "rose"] };
  function circleCard(c) {
    const [label, tone] = CIRCLE_KIND[c.kind];
    const open = c.status === "open" && (!c.ends_at || c.ends_at > new Date().toISOString());
    const state_ = c.status === "running" ? "On its way" : c.status === "done" ? (c.kind === "giveaway" ? "Drawn" : "Back home") : c.status === "cancelled" ? "Cancelled" : open ? "Open" : "Closed";
    const spots = c.kind === "passaround" ? `${c.count} of ${c.spots} spots` : `${c.spots} sample${c.spots > 1 ? "s" : ""} · ${c.count} entr${c.count === 1 ? "y" : "ies"}`;
    return html`<a class="circle-card card" href="#/circle/${c.id}">
      <span class="circle-art">${raw(val(bottleSvg(c.perfume, c.size)))}</span>
      <span class="circle-body"><span class="row" style="gap:6px"><span class="pill ${tone}">${label}</span><span class="pill ${open ? "ok" : "grey"}">${state_}</span>${c.won ? html`<span class="pill gold">You won!</span>` : c.joined ? html`<span class="pill gold">You're in</span>` : ""}</span>
        <b class="circle-title">${c.title}</b>
        <span class="small muted">${pTitle(c.perfume)} · ${c.amount || ({ sample: "Sample", decant: "Decant", full: "Full bottle" })[c.size]}</span>
        <span class="small muted">Hosted by ${c.host?.display_name || "a member"} · ${spots}${c.ends_at && open ? ` · closes ${fmtDate(c.ends_at)}` : ""}</span></span></a>`;
  }
  async function pageCircles(params) {
    const tab = params?.get?.("tab") === "mine" ? "mine" : "open";
    const all = await api.listCircles();
    const list = tab === "mine" ? all.filter((c) => c.host_id === state.uid || c.joined) : all.filter((c) => c.status === "open" || c.status === "running");
    setView(html`<div class="page-head"><div class="eyebrow">Generosity is the whole point</div><h1>Pass-arounds &amp; giveaways</h1>
        <p>Try a bottle without buying it: join a <b>pass-around</b>, where one bottle travels from member to member and each person takes a little. Or enter a <b>giveaway</b> of free samples. No money, ever.</p></div>
      ${communityTabs("circles")}
      <div class="row" style="justify-content:space-between;margin:14px 0">
        <div class="tabs" role="tablist"><a role="tab" class="tablink" href="#/circles" aria-selected="${tab === "open"}">Open now</a><a role="tab" class="tablink" href="#/circles?tab=mine" aria-selected="${tab === "mine"}">Mine</a></div>
        <a class="btn" href="#/circle/new">Start one</a></div>
      ${list.length ? html`<div class="circle-list">${list.map(circleCard)}</div>`
        : html`<div class="empty"><h3>${tab === "mine" ? "Nothing yet" : "Nothing open right now"}</h3><p>Have a bottle you love? Send it on a pass-around, or give away a few samples to new members.</p><a class="btn secondary" href="#/circle/new">Start one</a></div>`}`);
  }
  async function pageCircleNew() {
    let perfume = null;
    const inWeek = new Date(Date.now() + 7 * 864e5); inWeek.setMinutes(0, 0, 0);
    const local = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
    setView(html`<a href="#/circles" class="btn ghost small">&larr; Pass-arounds &amp; giveaways</a>
      <div class="page-head" style="margin-top:8px"><h1>Start a pass-around or giveaway</h1></div>
      <form class="card" id="cForm">
        <fieldset class="choice"><legend>What kind?</legend>
          <label class="radio-card"><input type="radio" name="kind" value="passaround" checked><span><b>Pass-around</b><br><span class="small muted">One bottle travels from member to member, then comes home to you. Each person takes a little into their own vial.</span></span></label>
          <label class="radio-card"><input type="radio" name="kind" value="giveaway"><span><b>Giveaway</b><br><span class="small muted">Give free samples away. Members enter, Swapfume draws the winners, and you send each one a gift.</span></span></label>
        </fieldset>
        <div class="field"><label>Perfume</label><div id="cPick"></div><p class="hint" id="cPicked">Search the catalog.</p></div>
        <div class="field"><label for="cTitle">Title</label><input id="cTitle" maxlength="100" required placeholder="e.g. Smoky woods pass-around"></div>
        <div class="field"><label for="cDesc">Details <span class="muted">(optional)</span></label><textarea id="cDesc" rows="4" maxlength="1500" placeholder="How much to take, how quickly to send it on, how you'll pack it…"></textarea></div>
        <div class="row" style="gap:12px;flex-wrap:wrap">
          <div class="field"><label for="cSize">What travels</label><select id="cSize"><option value="full">Full bottle</option><option value="decant">Decant</option><option value="sample">Sample</option></select></div>
          <div class="field"><label for="cAmount" id="cAmountL">Each person takes</label><input id="cAmount" maxlength="60" value="up to 2 ml"></div>
          <div class="field"><label for="cSpots" id="cSpotsL">How many people</label><input id="cSpots" type="number" min="2" max="20" value="6"></div>
          <div class="field" id="cEndsF" hidden><label for="cEnds">Entries close</label><input id="cEnds" type="datetime-local" value="${local(inWeek)}"></div>
        </div>
        <p class="hint" id="cRule">Members need their shipping address saved to join. When you start, the route is fixed in joining order, and each person only ever sees the <b>next</b> person's address.</p>
        <button class="btn" id="cGo">Publish</button>
      </form>`);
    perfumePicker($("#cPick"), (p) => { perfume = p; $("#cPicked").textContent = `Picked: ${pTitle(p)}`; if (!$("#cTitle").value) $("#cTitle").value = `${p.name} ${kind() === "giveaway" ? "giveaway" : "pass-around"}`; });
    const kind = () => $("input[name=kind]:checked").value;
    const sync = () => {
      const g = kind() === "giveaway";
      $("#cEndsF").hidden = !g; $("#cAmountL").textContent = g ? "Each winner gets" : "Each person takes";
      $("#cSpotsL").textContent = g ? "How many samples" : "How many people";
      $("#cSpots").min = g ? 1 : 2; $("#cSpots").max = g ? 50 : 20;
      if (g && $("#cAmount").value === "up to 2 ml") $("#cAmount").value = "2 ml sample";
      if (!g && $("#cAmount").value === "2 ml sample") $("#cAmount").value = "up to 2 ml";
      if (g && $("#cSize").value === "full") $("#cSize").value = "sample";
      $("#cRule").hidden = g;
    };
    $$("input[name=kind]").forEach((r) => r.addEventListener("change", sync));
    $("#cForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#cGo"), async () => {
        if (!perfume) throw new Error("Pick the perfume first.");
        const id = await api.createCircle({ kind: kind(), title: $("#cTitle").value, description: $("#cDesc").value, perfumeId: perfume.id,
          size: $("#cSize").value, amount: $("#cAmount").value, spots: $("#cSpots").value, endsAt: kind() === "giveaway" ? $("#cEnds").value : null });
        toast("Published! 🫶"); go(`/circle/${id}`);
      });
    });
  }
  async function pageCircle(id) {
    const c = await api.getCircle(id);
    if (!c) return setView(html`<div class="empty"><h3>Not found</h3><a class="btn secondary" href="#/circles">Pass-arounds &amp; giveaways</a></div>`);
    const host = c.host_id === state.uid, g = c.kind === "giveaway";
    const people = c.members.filter((m) => m.user_id !== c.host_id);
    const route_ = [...c.members].filter((m) => m.position != null).sort((a, b) => a.position - b.position);
    const open = c.status === "open" && (!c.ends_at || c.ends_at > new Date().toISOString());
    const holder = c.status === "running" ? c.members.find((m) => m.position === c.current_pos) : null;
    const nextPos = route_.find((m) => m.position > (c.current_pos ?? 0))?.position ?? 0;
    const nextUp = c.status === "running" ? c.members.find((m) => m.position === nextPos) : null;
    const iHold = holder?.user_id === state.uid, iAmNext = nextUp?.user_id === state.uid && holder?.sent_at;
    const [label, tone] = CIRCLE_KIND[c.kind];
    setView(html`<a href="#/circles" class="btn ghost small">&larr; Pass-arounds &amp; giveaways</a>
      <div class="page-head" style="margin-top:8px"><span class="pill ${tone}">${label}</span><h1>${c.title}</h1>
        <p class="muted">${raw(val(html`<a href="#/perfume/${c.perfume?.id}">${pTitle(c.perfume)}</a>`))} · ${c.amount || ""} · hosted by <a href="#/u/${c.host_id}">${c.host?.display_name || "a member"}</a></p></div>
      <div class="circle-layout">
        <div class="card">
          ${c.description ? html`<p style="white-space:pre-wrap;margin-top:0">${c.description}</p>` : ""}
          ${c.status === "cancelled" ? html`<div class="notice">The host cancelled this.</div>` : ""}
          ${g ? html`
            <p>${c.spots} free sample${c.spots > 1 ? "s" : ""} · ${people.length} entr${people.length === 1 ? "y" : "ies"}${c.ends_at ? ` · ${open ? "entries close" : "closed"} ${fmtTime(c.ends_at)}` : ""}</p>
            ${c.status === "done" ? html`<h3>Winners 🎁</h3><ul class="plain">${people.filter((m) => m.won).map((m) => html`<li>${avatar(m.user, "sm")} <a href="#/u/${m.user_id}">${m.user?.display_name}</a>${host ? html` · <a class="btn small" href="#/gift/${m.user_id}">Send their gift</a>` : ""}</li>`)}</ul>
              ${c.me?.won ? html`<div class="notice ok">You won! ${c.host?.display_name} will send you a gift on Swapfume. Accept it when it arrives in Swaps.</div>` : ""}` : ""}
            ${!host && open ? (c.me ? html`<p class="notice ok">You're entered. Good luck! 🍀</p><button class="btn ghost small" data-join="0">Withdraw my entry</button>` : html`<button class="btn" data-join="1">Enter the giveaway</button>`) : ""}
            ${host && c.status === "open" ? html`<button class="btn" id="cDraw" ${people.length ? "" : raw("disabled")}>Draw ${c.spots} winner${c.spots > 1 ? "s" : ""} now</button>` : ""}`
          : html`
            <p>${people.length} of ${c.spots} spots taken${c.status === "running" ? " · on its way" : c.status === "done" ? " · back home 🏡" : ""}</p>
            ${!host && open ? (c.me ? html`<p class="notice ok">You're on the list. The host starts it once enough people join.</p><button class="btn ghost small" data-join="0">Leave</button>`
              : people.length < c.spots ? html`<button class="btn" data-join="1">Join the pass-around</button><p class="hint">You'll need your shipping address saved under Me.</p>` : html`<p class="notice">It's full.</p>`) : ""}
            ${host && c.status === "open" ? html`<button class="btn" id="cStart" ${people.length ? "" : raw("disabled")}>Start it: fix the route</button><p class="hint">The route follows joining order and ends back with you.</p>` : ""}
            ${iHold ? html`<div class="notice teal"><b>You have the bottle.</b> ${holder.sent_at ? "You marked it as sent." : html`Take ${c.amount || "your share"}, pack it well, and post it to the next person.`}
              <div id="cAddr" class="addr"></div>${holder.sent_at ? "" : html`<button class="btn small" id="cSent">I've sent it</button>`}</div>` : ""}
            ${iAmNext ? html`<div class="notice teal"><b>It's on its way to you!</b> <button class="btn small" id="cGot">It arrived</button></div>` : ""}`}
          ${host && ["open", "running"].includes(c.status) ? html`<p style="margin-top:18px"><button class="linklike" id="cCancel">Cancel this ${g ? "giveaway" : "pass-around"}</button></p>` : ""}
        </div>
        <div class="card">
          <h3 style="margin-top:0">${g ? "Entries" : c.status === "open" ? "Who's joining" : "The route"}</h3>
          ${!g && route_.length ? html`<ol class="route">${route_.map((m) => html`<li class="${m.position === c.current_pos && c.status === "running" ? "here" : ""} ${m.received_at || m.position === 0 ? "done" : ""}">
              ${avatar(m.user, "sm")} <a href="#/u/${m.user_id}">${m.user_id === state.uid ? "You" : m.user?.display_name}</a>${m.position === 0 ? html` <span class="small muted">(host)</span>` : ""}
              ${m.position === c.current_pos && c.status === "running" ? html` <span class="pill teal">has it now</span>` : m.received_at ? html` <span class="small muted">✓ ${fmtDate(m.received_at)}</span>` : ""}</li>`)}
              <li class="${c.status === "done" ? "done" : ""}">🏡 <span class="small muted">Back to ${c.host?.display_name}</span></li></ol>`
          : people.length ? html`<ul class="plain">${people.map((m) => html`<li>${avatar(m.user, "sm")} <a href="#/u/${m.user_id}">${m.user_id === state.uid ? "You" : m.user?.display_name}</a>${m.won ? " 🎁" : ""}</li>`)}</ul>`
          : html`<p class="muted">No one yet. Be the first!</p>`}
        </div>
      </div>`);
    const act = (sel, fn, msg) => $(sel)?.addEventListener("click", () => run($(sel), async () => { await fn(); if (msg) toast(msg); route(); }));
    $$("[data-join]").forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.joinCircle(c.id, b.dataset.join === "1"); toast(b.dataset.join === "1" ? (g ? "You're entered! 🍀" : "You're on the list!") : "Done."); route(); })));
    act("#cStart", () => api.startPassaround(c.id), "Started! Everyone on the route was told.");
    act("#cSent", () => api.circleSent(c.id), "Marked as sent. The next person was told.");
    act("#cGot", () => api.circleReceived(c.id), "Enjoy! Take your share, then pass it on.");
    act("#cDraw", async () => { const n = await api.drawGiveaway(c.id); toast(`${n} winner${n > 1 ? "s" : ""} drawn! Now send them their gifts.`); });
    $("#cCancel")?.addEventListener("click", () => { if (confirm("Cancel this? Everyone who joined will be told.")) run(null, async () => { await api.cancelCircle(c.id); route(); }); });
    if (iHold && !holder.sent_at && $("#cAddr")) api.circleNextAddress(c.id).then((a) => {
      $("#cAddr").innerHTML = val(a ? html`<p class="small" style="margin:10px 0 6px">Send it to <b>${a.display_name}</b>:</p><pre class="addr-box">${a.full_name || ""}\n${a.address || "They haven't saved an address yet. Message them on Swapfume."}</pre>` : "");
    }).catch(() => {});
  }

  // ---------- Our mission ----------
  // Shown on the welcome page and as its own page (#/mission), in the founder's own voice.
  function missionBlock(full) {
    const ICONS = {
      try: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9.5" y="2.5" width="5" height="4" rx="1"/><path d="M10 6.5v3.2c-2.2.9-3.5 2.9-3.5 5.3v3.5A3 3 0 0 0 9.5 21.5h5a3 3 0 0 0 3-3V15c0-2.4-1.3-4.4-3.5-5.3V6.5"/><path d="M8.5 15h7"/></svg>`,
      shelf: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20.5h18"/><rect x="5" y="11" width="4" height="9.5" rx="1.5"/><rect x="10.5" y="8" width="3.5" height="12.5" rx="1.5"/><rect x="15.5" y="13" width="3.5" height="7.5" rx="1.5"/><path d="M6.2 11V9.2M12.2 8V6M17.2 13v-1.6"/></svg>`,
      gift: `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="9" width="17" height="4" rx="1"/><path d="M5 13v7.5h14V13M12 9v11.5"/><path d="M12 9C10.5 5 6.5 5 7 7.5 7.4 9 12 9 12 9zM12 9c1.5-4 5.5-4 5-1.5C16.6 9 12 9 12 9z"/></svg>`
    };
    return html`<section class="mission${full ? " full" : ""}" aria-labelledby="missionTitle">
      <div class="mission-head" data-in>
        <span class="eyebrow">Our mission</span>
        <h2 id="missionTitle">Make the world smell better, <em>without the cost.</em></h2>
        <p class="lead">I started Swapfume because fragrance should be a joy you discover on your own skin, not something you're talked into buying.</p>
      </div>
      <div class="mission-pillars">
        <article data-in><span class="m-ico">${raw(ICONS.try)}</span><h3>Try it before you fall for it</h3>
          <p>Too many beautiful, expensive bottles are bought blind, just because an influencer called them a must-have. Here, a few drops from a fellow perfume lover come first. Wear it for a day, live with it for a week, and let your own nose decide.</p></article>
        <article data-in><span class="m-ico">${raw(ICONS.shelf)}</span><h3>A shelf of favorites, not a warehouse</h3>
          <p>Happiness doesn't live in hundreds of half-used bottles. A small collection you truly love is worth more than a wall of impulse buys. Swapfume is my quiet stand against perfume consumerism: share what you have, and keep what you cherish.</p></article>
        <article data-in><span class="m-ico">${raw(ICONS.gift)}</span><h3>Generosity is the whole point</h3>
          <p>Some of the loveliest discoveries arrive as a tiny vial from someone who simply wanted to share. I'm always more than happy to gift small samples, and I hope Swapfume makes that kind of kindness easy for everyone.</p></article>
      </div>
      <p class="mission-sign" data-in>Less buying, more sharing. Let's make the world smell better, together.</p>
    </section>`;
  }
  function pageMission() {
    setView(html`<div class="narrow" style="max-width:960px;margin:0 auto">${missionBlock(true)}
      <p style="text-align:center;margin-top:28px"><a class="btn" href="#/">${state.uid ? "Back to Swapfume" : "Join the circle"}</a></p></div>`);
  }

  function pageDecanting() {
    const links = hasSupplyLinks();
    setView(html`<div class="narrow" style="max-width:720px;margin:0 auto">
      <div class="page-head"><div class="eyebrow">Guide</div><h1>Decant and ship like a pro</h1>
        <p>Sharing a few millilitres is the heart of Swapfume. Here's how to make clean decants that arrive safely.</p></div>
      <div class="card"><h3>Making a decant</h3>
        <ol class="guide-steps">
          <li><b>Start clean.</b> Use new or washed and fully dried vials. Leftover alcohol or water changes the scent.</li>
          <li><b>Transfer slowly.</b> Spray straight into an atomizer with a transfer tool, or use a small funnel or pipette. Work over a paper towel.</li>
          <li><b>Don't overfill.</b> Leave a little air at the top so the sprayer seals and nothing leaks when pressure changes in transit.</li>
          <li><b>Label it.</b> Perfume name, concentration and the date you filled it.</li>
          <li><b>Describe it honestly.</b> List the real amount and say if it came from a partly used bottle.</li>
        </ol></div>
      <div class="card"><h3>Packing and shipping</h3>
        <ul class="tips">
          <li>Tape the sprayer cap shut and put each vial in its own small zip bag.</li>
          <li>Cushion glass so it can't knock together: bubble wrap or a padded mailer.</li>
          <li>Perfume is flammable. Ship it the way your carrier allows for perfume (in the US, by ground only).</li>
          <li>Sending to another country? Check your carrier's and both countries' rules first: many postal services don't accept perfume in international mail.</li>
        </ul></div>
      <div class="card"><h3>Helpful supplies</h3>
        <p class="small muted">${links ? "Links open Amazon in a new tab." : "What's worth having on hand."}</p>
        <ul class="supply-list">${DECANT_SUPPLIES.map(([name, why, q]) => {
          const u = supplyLink(q);
          return html`<li>${u ? html`<a href="${u}" target="_blank" rel="sponsored noopener noreferrer"><b>${name}</b> ↗</a>` : html`<b>${name}</b>`}<span class="small muted">${why}</span></li>`;
        })}</ul>
        ${links ? html`<p class="hint" style="margin-top:12px">${AMAZON_DISCLOSURE}</p>` : ""}
      </div>
      <p style="margin-top:16px"><a href="${state.uid ? "#/collection" : "#/"}">← Back to Swapfume</a></p>
    </div>`);
  }

  // "Add my country": anyone outside the open countries joins a waitlist (migration 016).
  const GLOBE = raw(`<svg class="ico-inline" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 12h17M12 3.5c2.6 2.4 2.6 14.6 0 17M12 3.5c-2.6 2.4-2.6 14.6 0 17" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`);
  function countryRequestForm() {
    return html`<form class="card ask-country" id="askForm">
      <h3>${GLOBE} Add my country</h3>
      <p class="small muted">Swapfume is open in ${Util.openCountriesText()}. Tell us where you are — the countries with the most requests open next. We'll email you once when Swapfume opens there, nothing else.</p>
      <div class="two field"><div><label for="acCountry">Your country</label><input id="acCountry" type="text" required minlength="2" maxlength="60" autocomplete="country-name" placeholder="e.g. United Kingdom"></div>
        <div><label for="acEmail">Email</label><input id="acEmail" type="email" required maxlength="200" autocomplete="email" value="${state.uid ? "" : ""}"></div></div>
      <p class="small muted" style="margin-top:0">See our <a href="#/privacy">Privacy Policy</a>.</p>
      <button class="btn" id="acSend">Add my country</button>
    </form>`;
  }
  function bindCountryRequestForm() {
    const f = $("#askForm"); if (!f) return;
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = $("#acCountry").value.trim();
      run($("#acSend"), async () => {
        await api.requestCountry($("#acEmail").value, name);
        f.innerHTML = val(html`<h3>Thank you! 💐</h3><p class="small muted" style="margin:0">We'll let you know when Swapfume opens in ${name}. Tell your perfume friends there to add it too!</p>`);
      });
    });
  }
  function pageAddCountry() {
    setView(html`<div class="narrow" style="max-width:640px;margin:0 auto">${countryRequestForm()}<p><a href="#/">← Back to Swapfume</a></p></div>`);
    bindCountryRequestForm();
  }

  // ---- iPhone push notifications (migration 036) ----
  // Only inside the iPhone app. We never ask at launch: the member taps "Turn on notifications".
  // Once allowed, the phone re-registers on every start (Apple can change the address).
  const pushPlugin = () => (isNativeApp() && (window.Capacitor?.Plugins?.PushNotifications || window.Capacitor?.registerPlugin?.("PushNotifications"))) || null;
  let pushListening = false;
  async function pushStatus() {
    const P = pushPlugin(); if (!P) return "unavailable";
    try { return (await P.checkPermissions()).receive; } catch (e) { return "unavailable"; }
  }
  async function startPush(ask = false) {
    const P = pushPlugin(); if (!P || !state.uid) return "unavailable";
    let st = await pushStatus();
    if (st !== "granted" && ask) { try { st = (await P.requestPermissions()).receive; } catch (e) { return "unavailable"; } }
    if (st !== "granted") return st;
    if (!pushListening) {
      pushListening = true;
      P.addListener("registration", (t) => { api.registerPushToken(t.value).catch((e) => bootLog("push token not saved: " + e.message)); });
      P.addListener("registrationError", (e) => bootLog("push registration failed: " + e.error));
      P.addListener("pushNotificationActionPerformed", (a) => { const link = a?.notification?.data?.link; if (typeof link === "string" && link.startsWith("#/")) location.hash = link; });
    }
    try { await P.register(); } catch (e) { bootLog("push register failed: " + e.message); }
    return "granted";
  }
  const PUSH_CARD = () => html`<div class="card push-card" id="pushCard"><div class="row between" style="gap:12px;flex-wrap:wrap"><div><b>🔔 Never miss a request</b><p class="small muted" style="margin:4px 0 0">Get a notification when someone messages you, proposes a swap or asks you for a gift.</p></div><button class="btn small" id="pushOn">Turn on notifications</button></div></div>`;
  function bindPushCard() {
    $("#pushOn")?.addEventListener("click", () => run($("#pushOn"), async () => {
      const st = await startPush(true);
      if (st === "granted") { toast("Notifications are on 🔔"); $("#pushCard")?.remove(); }
      else toast("Notifications are off. You can turn them on in the iPhone Settings app → Swapfume → Notifications.");
    }));
  }

  // People worth meeting, for members with few friends (suggest_members, migration 036).
  function peopleCard(people) {
    if (!people.length) return "";
    const why = (x) => x.shared ? `${x.shared} perfume${x.shared > 1 ? "s" : ""} in common` : x.swaps ? `${x.swaps} swap${x.swaps > 1 ? "s" : ""} completed` : x.posts ? "Posts in the community" : "New member";
    return html`<section class="people-card"><h2>People to meet</h2><p class="small muted">Members in ${myCountry().the} with similar taste. Add a few friends and your Feed comes alive.</p>
      <div class="people-row">${people.map((x) => html`<div class="card person"><a href="#/u/${x.user.id}" class="person-link">${avatar(x.user)}<b>${x.user.display_name}</b></a><span class="small muted">${x.user.city || ""}</span><span class="small">${why(x)}</span>
        <button class="btn small secondary" data-meet="${x.user.id}">${ADD_FRIEND}<span>Add friend</span></button></div>`)}</div></section>`;
  }
  function bindPeopleCard() {
    $$("[data-meet]").forEach((b) => b.addEventListener("click", () => run(b, async () => {
      const r = await api.sendFriendRequest(b.dataset.meet);
      b.outerHTML = val(html`<span class="pill ok">${r === "friends" ? "Friends 🎉" : "Request sent"}</span>`); refreshSwapDot();
    })));
  }

  async function pageHome() {
    const uid = state.uid;
    const [mine, myWishes, address] = await Promise.all([api.listItems({ ownerId: uid }), api.listWishes({ userId: uid }), api.getMyAddress()]);
    const myTradeable = mine.filter((i) => i.tradeable && !i.is_hidden);
    const wantIds = myWishes.map((w) => w.perfume_id);
    const haveIds = [...new Set(myTradeable.map((i) => i.perfume_id))];
    const [theyHave, theyWant, fr, pushSt] = await Promise.all([
      api.listItems({ tradeableOnly: true, perfumeIds: wantIds, excludeOwnerId: uid, country: myCC() }),
      api.listWishes({ perfumeIds: haveIds, excludeUserId: uid, country: myCC() }),
      api.listFriendships?.().catch(() => []) || [], pushStatus()
    ]);
    const fewFriends = fr.filter((f) => f.status === "friends").length < 3;
    const toMeet = fewFriends ? await api.suggestMembers(6).catch(() => []) : [];
    const people = new Map();
    const person = (u) => { if (!people.has(u.id)) people.set(u.id, { user: u, has: [], wants: [] }); return people.get(u.id); };
    theyHave.forEach((i) => i.owner && person(i.owner).has.push(i));
    theyWant.forEach((w) => w.user && person(w.user).wants.push(w));
    const all = [...people.values()];
    const perfect = all.filter((x) => x.has.length && x.wants.length).sort((a, b) => b.has.length + b.wants.length - a.has.length - a.wants.length);
    const hasOnly = all.filter((x) => x.has.length && !x.wants.length);
    const wantsOnly = all.filter((x) => !x.has.length && x.wants.length);
    const [stats, dist, myLoc, meetups] = await Promise.all([api.getStats(all.map((x) => x.user.id)), api.memberDistances(all.map((x) => x.user.id)).catch(() => ({})), api.getMyLocation().catch(() => null),
      api.listEvents({ country: myCC() }).catch(() => [])]);
    const p = state.profile;
    const nextMeetups = meetups.filter((e) => e.status === "active").slice(0, 2);
    // Nearby people first within each group.
    const near = (x) => (dist[x.user.id] != null && dist[x.user.id] <= NEAR_MILES ? 1 : 0);
    [perfect, hasOnly, wantsOnly].forEach((list) => list.sort((a, b) => near(b) - near(a)));

    const steps = [
      [!!(p.city || p.country), "Add your city and a short bio", "#/me"],
      [!!address, "Add your shipping address (kept private)", "#/me"],
      [!!myLoc, `Add your ${myCountry().postal} to find swappers nearby (kept private)`, "#/me"],
      [mine.length > 0, "Add a perfume you have", "#/collection"],
      [myWishes.length > 0, "Add a perfume you want", "#/collection?tab=want"]
    ];
    const todo = steps.filter((s) => !s[0]);

    const matchCard = (x, kind) => {
      const myMatching = (perfId) => myTradeable.filter((i) => i.perfume_id === perfId);
      return html`<article class="card match">
        <div class="match-head">${avatar(x.user)}<div class="grow"><a class="name" href="#/u/${x.user.id}">${x.user.display_name}</a><div class="row small muted">${place(x.user)} ${distanceBadge(dist[x.user.id])} ${trust(stats[x.user.id])}</div></div>
          ${kind === "perfect" ? html`<span class="pill rose">Two-way match</span>` : ""}</div>
        ${near(x) ? html`<p class="small near-hint">${PIN} You're about ${distText(dist[x.user.id])} apart — you could meet up to swap instead of shipping.</p>` : ""}
        <div class="match-sides">
          ${x.has.length ? html`<div class="side"><h4>They have, you want</h4><ul>${x.has.map((i) => html`<li><b>${i.perfume.name}</b> <span class="muted">${i.perfume.brand} · ${SIZE_LABEL[i.size]}${i.volume_ml ? " " + +i.volume_ml + " ml" : ""}</span> <a class="small ask-gift-link" href="#/ask/${i.id}">${GIFT_ICON} Ask as a gift</a></li>`)}</ul></div>` : ""}
          ${x.wants.length ? html`<div class="side"><h4>They want, you have</h4><ul>${x.wants.map((w) => html`<li><b>${w.perfume.name}</b> <span class="muted">${w.perfume.brand} · your ${myMatching(w.perfume_id).map((i) => SIZE_LABEL[i.size].toLowerCase()).join(", ")}</span></li>`)}</ul></div>` : ""}
        </div>
        <div class="row">${x.has.length ? html`<a class="btn" href="#/propose/${x.user.id}">Propose a swap</a>` : html`<a class="btn secondary" href="#/u/${x.user.id}">See their collection</a>`}${x.wants.length ? html`<a class="btn secondary gift-btn" href="#/gift/${x.user.id}">${GIFT_ICON}<span>Give a gift</span></a>` : ""}</div>
      </article>`;
    };

    setView(html`
      <div class="page-head"><div class="eyebrow">Hello, ${p.display_name}</div><h1>Your matches</h1><p>People who have what you want — and, best of all, want what you have.</p>
        <p class="small muted match-note">These are suggestions only: nobody has been contacted yet. Propose a swap, offer a gift, or ask for one as a gift.</p></div>
      ${pushSt === "prompt" || pushSt === "prompt-with-rationale" ? PUSH_CARD() : ""}
      ${todo.length ? html`<div class="card"><h3>Getting started</h3><ul class="list">${steps.map(([done, text, href]) => html`<li class="row between"><span>${done ? html`<span class="pill ok">Done</span>` : html`<span class="pill">To do</span>`} ${text}</span>${done ? "" : html`<a class="btn small secondary" href="${href}">Go</a>`}</li>`)}</ul></div>` : ""}
      ${peopleCard(toMeet)}
      <h2>Two-way matches</h2>
      ${perfect.length ? html`<div class="stack">${perfect.map((x) => matchCard(x, "perfect"))}</div>`
        : html`<div class="empty"><h3>No two-way matches yet</h3><p>Add more to your wishlist and mark bottles as “open to trade” — matches appear here automatically.</p><a class="btn secondary" href="#/collection">Update my collection</a></div>`}
      ${hasOnly.length ? html`<h2>Has something you want</h2><p class="muted">They haven't listed anything of yours on their wishlist, but you can still ask.</p><div class="stack">${hasOnly.map((x) => matchCard(x, "has"))}</div>` : ""}
      ${wantsOnly.length ? html`<h2>Wants something you have</h2><div class="stack">${wantsOnly.map((x) => matchCard(x, "wants"))}</div>` : ""}
      <h2>Community meetups</h2>
      ${nextMeetups.length ? html`<div class="meetup-list">${nextMeetups.map(meetupCard)}</div><p><a href="#/meetups">See all meetups →</a></p>`
        : html`<div class="card"><p style="margin:0">Meet perfume lovers near you to share, decant and swap — no money, ever. <a href="#/meetup/new">Organize the first meetup</a> or <a href="#/meetups">see past ones</a>.</p></div>`}
    `);
    bindPushCard(); bindPeopleCard();
  }

  async function pageBrowse(params) {
    const q = params.get("q") || "", size = params.get("size") || "";
    setView(html`<div class="page-head"><h1>Browse trades</h1><p>Everything members are open to swapping right now.</p></div>
      ${browseTabs("trades")}
      <form id="bf" class="row" role="search" style="margin-bottom:16px">
        <input type="search" name="q" value="${q}" placeholder="Search brand or perfume" aria-label="Search trades" style="flex:1;min-width:200px">
        <div class="seg" role="group" aria-label="Size">${[["", "All"], ["sample", "Samples"], ["decant", "Decants"], ["full", "Bottles"]].map(([v, l]) => html`<button type="button" data-size="${v}" aria-pressed="${size === v}">${l}</button>`)}</div>
      </form><div id="results"><div class="spinner"></div></div>
      <form class="card find-member" id="fmForm" role="search" style="margin-top:24px">
        <h3 style="margin-top:0">Find a member</h3>
        <p class="small muted" style="margin-top:0">Know someone on Swapfume? Type their full display name.</p>
        <div class="row" style="flex-wrap:nowrap"><input id="fmName" type="search" minlength="2" maxlength="40" required placeholder="Their display name" aria-label="Member's display name" style="flex:1"><button class="btn" id="fmGo">Find</button></div>
        <div id="fmOut" aria-live="polite"></div>
      </form>`);
    $("#fmForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#fmGo"), async () => {
        const found = await api.findMembers($("#fmName").value);
        $("#fmOut").innerHTML = val(found.length ? html`<ul class="list" style="margin-top:12px">${found.map((m) => html`<li><a class="row" style="gap:10px;align-items:center;text-decoration:none;color:inherit" href="#/u/${m.id}">${avatar(m)}<span><b>${m.display_name}</b>${place(m) ? html` <span class="small muted">· ${place(m)}</span>` : ""}</span></a></li>`)}</ul>`
          : html`<p class="small muted" style="margin:12px 0 0">No member with that exact name. Check the spelling — it has to be their full display name.</p>`);
      });
    });
    const submit = (sz = size) => go(`/browse?${new URLSearchParams({ ...($("#bf [name=q]").value ? { q: $("#bf [name=q]").value } : {}), ...(sz ? { size: sz } : {}) })}`);
    $("#bf").addEventListener("submit", (e) => { e.preventDefault(); submit(); });
    $$("[data-size]").forEach((b) => b.addEventListener("click", () => submit(b.dataset.size)));
    let items;
    if (q) {
      const ps = await api.searchCatalog(q, { limit: 200 });
      items = await api.listItems({ tradeableOnly: true, perfumeIds: ps.map((p) => p.id), excludeOwnerId: state.uid, country: myCC() });
    } else items = await api.listItems({ tradeableOnly: true, excludeOwnerId: state.uid, country: myCC(), limit: 120 });
    if (size) items = items.filter((i) => i.size === size);
    $("#results").innerHTML = val(items.length ? html`<div class="grid">${items.map((i) => itemTile(i, { owner: true }))}</div>`
      : html`<div class="empty"><h3>Nothing here yet</h3><p>${q ? "No one is trading that right now. Add it to your wishlist and you'll see it in Matches when someone lists it." : "No listings yet."}</p><a class="btn secondary" href="#/collection?tab=want">Go to my wishlist</a></div>`);
  }

  function browseTabs(active) {
    return html`<div class="tabs" role="tablist"><a role="tab" class="tablink" href="#/browse" aria-selected="${active === "trades"}">Trades</a><a role="tab" class="tablink" href="#/catalog" aria-selected="${active === "catalog"}">Catalog &amp; reviews</a></div>`;
  }

  // The full perfume catalog: search (brand, name, perfumer), sort by name or rating, filter by perfumer.
  async function pageCatalog(params) {
    const q = params.get("q") || "", sort = params.get("sort") === "rating" ? "rating" : "name", perfumer = params.get("perfumer") || "";
    setView(html`<div class="page-head"><h1>${perfumer ? html`More by ${perfumer}` : "The catalog"}</h1><p>${perfumer ? "Perfumes this perfumer (“nose”) created, as far as our catalog knows." : "Every perfume in Swapfume, with members' ratings. Search by brand, name or perfumer."}</p></div>
      ${browseTabs("catalog")}
      <form id="cf" class="row" role="search" style="margin-bottom:12px">
        <input type="search" name="q" value="${q}" placeholder="Brand, perfume or perfumer" aria-label="Search the catalog" style="flex:1;min-width:200px">
        <div class="seg" role="group" aria-label="Sort">${[["name", "A–Z"], ["rating", "Top rated"]].map(([v, l]) => html`<button type="button" data-sort="${v}" aria-pressed="${sort === v}">${l}</button>`)}</div>
      </form>
      ${perfumer ? html`<p class="small"><span class="pill">Perfumer: ${perfumer}</span> <a href="#/catalog${q ? "?q=" + encodeURIComponent(q) : ""}">Clear</a></p>` : ""}
      <div id="cres"><div class="spinner"></div></div>`);
    const go2 = (o) => { const sp = new URLSearchParams(); const nq = o.q ?? $("#cf [name=q]").value; if (nq) sp.set("q", nq); if ((o.sort ?? sort) === "rating") sp.set("sort", "rating"); if (perfumer) sp.set("perfumer", perfumer); go(`/catalog?${sp}`); };
    $("#cf").addEventListener("submit", (e) => { e.preventDefault(); go2({}); });
    $$("[data-sort]").forEach((b) => b.addEventListener("click", () => go2({ sort: b.dataset.sort })));
    const LIMIT = 120;
    const list = await api.searchCatalog(q, { limit: LIMIT, sort, perfumer });
    $("#cres").innerHTML = val(list.length ? html`<p class="small muted">${list.length === LIMIT ? `First ${LIMIT} results — search to narrow down.` : `${list.length} perfume${list.length === 1 ? "" : "s"}`}</p>
      <ul class="list card catalog-list">${list.map((p) => html`<li class="row" style="flex-wrap:nowrap;gap:12px"><div class="mini-bottle">${p.image_url || p.member_photo_url ? html`<img src="${p.image_url || p.member_photo_url}" alt="" loading="lazy">` : bottleSvg(p, "full")}</div>
        <div class="grow"><div class="brand">${p.brand}</div><a class="pname" href="#/perfume/${p.id}">${p.name}</a> <span class="muted small">${p.concentration}${p.year ? " · " + p.year : ""}</span>
          <div class="row small" style="gap:8px;margin-top:2px">${ratingBadge(p)}${familyChip(p)}${classicChip(p)}${p.perfumers?.length ? html`<span class="muted">by ${perfumerLinks(p)}</span>` : ""}</div></div></li>`)}</ul>`
      : html`<div class="empty"><h3>No match</h3><p>Not in the catalog yet? Suggest it and an admin will add it.</p><a class="btn secondary" href="#/request?name=${encodeURIComponent(q)}">Suggest a perfume</a></div>`);
  }

  // ---------- Share your swap shelf on Facebook, Instagram or Reddit: ready-made text + picture ----------
  // Facebook and Instagram don't let other sites pre-fill a post, so we copy the text for the member to paste
  // and make a picture they can attach (or share straight from the phone's share sheet).
  // Reddit does accept a pre-filled title and text, so that one opens ready to post.
  const FB_ICON = raw(`<svg class="fb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8.5V6.8c0-.8.5-1 1-1h2V2.2h-2.8C11.1 2.2 10.4 4.5 10.4 6v2.5H8V12h2.4v9.8H14V12h2.7l.4-3.5z"/></svg>`);
  const IG_ICON = raw(`<svg class="fb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7.3a4.7 4.7 0 1 0 0 9.4 4.7 4.7 0 0 0 0-9.4zm0 7.7a3 3 0 1 1 0-6 3 3 0 0 1 0 6zm4.9-8.9a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2zM21.9 7.1c-.1-1.6-.4-3-1.6-4.2S17.6 1.3 16 1.2C14.3 1.1 9.7 1.1 8 1.2c-1.6.1-3 .4-4.2 1.6S2.2 5.5 2.1 7.1C2 8.8 2 13.2 2.1 14.9c.1 1.6.4 3 1.6 4.2s2.6 1.5 4.2 1.6c1.7.1 6.3.1 8 0 1.6-.1 3-.4 4.2-1.6s1.5-2.6 1.6-4.2c.1-1.7.1-6.1 0-7.8zm-2.2 9.6a3.2 3.2 0 0 1-1.8 1.8c-1.3.5-4.3.4-5.9.4s-4.6.1-5.9-.4a3.2 3.2 0 0 1-1.8-1.8c-.5-1.3-.4-4.3-.4-5.7s-.1-4.4.4-5.7A3.2 3.2 0 0 1 6.1 3.5C7.4 3 10.4 3.1 12 3.1s4.6-.1 5.9.4a3.2 3.2 0 0 1 1.8 1.8c.5 1.3.4 4.3.4 5.7s.1 4.4-.4 5.7z"/></svg>`);
  const RD_ICON = raw(`<svg class="fb-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M22 12.1a2.2 2.2 0 0 0-3.7-1.6 10.7 10.7 0 0 0-5.8-1.8l1-4.6 3.2.7a1.6 1.6 0 1 0 .2-1l-3.6-.8a.5.5 0 0 0-.6.4l-1.1 5.3a10.8 10.8 0 0 0-5.9 1.8 2.2 2.2 0 1 0-2.4 3.6 4.3 4.3 0 0 0 0 .6c0 3.3 3.8 5.9 8.6 5.9s8.6-2.6 8.6-5.9a4.3 4.3 0 0 0 0-.6 2.2 2.2 0 0 0 1.5-2zM7.5 13.6a1.5 1.5 0 1 1 3 0 1.5 1.5 0 0 1-3 0zm8.4 4c-1 .9-2.7 1.1-3.9 1.1s-2.9-.2-3.9-1.1a.4.4 0 0 1 .6-.6c.7.7 2 .9 3.3.9s2.6-.2 3.3-.9a.4.4 0 0 1 .6.6zm-.4-2.5a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z"/></svg>`);
  const SITE_URL = CFG.PUBLIC_SITE_URL || "https://swapfume.com/";
  // "Buy a sample" pointer for when nobody is swapping a perfume (see BUY_SAMPLE_* in js/config.js).
  function buyUrl(p) {
    const q = `${p.brand} ${p.name} sample decant`;
    return CFG.BUY_SAMPLE_URL ? CFG.BUY_SAMPLE_URL.replace("{q}", encodeURIComponent(q)) : "https://www.google.com/search?q=" + encodeURIComponent(q);
  }
  const buyLabel = () => CFG.BUY_SAMPLE_SHOP ? `Find a sample at ${CFG.BUY_SAMPLE_SHOP}` : "Search for a sample to buy";
  const buyNote = () => CFG.BUY_SAMPLE_AFFILIATE ? `Swapfume may earn a small commission from ${CFG.BUY_SAMPLE_SHOP || "this shop"}, at no cost to you.` : `This opens ${CFG.BUY_SAMPLE_SHOP || "a web search"}. Swapfume isn't part of any purchase.`;
  function buyHint(p) {
    return html`<div class="notice buy-hint"><div class="grow"><b>Not available to swap right now.</b> Add it to your wishlist and you'll see it in Matches when someone lists it. Can't wait?
      <div style="margin-top:8px"><a class="btn small secondary" href="${buyUrl(p)}" target="_blank" rel="noopener sponsored">${buyLabel()} ↗</a></div>
      <p class="hint" style="margin:6px 0 0">${buyNote()}</p></div></div>`;
  }
  const GIFT_ICON = raw(`<svg class="gift-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-1.5-3-5-3.5-5-1.2C7 8 9.5 8 12 8zm0 0c1.5-3 5-3.5 5-1.2C17 8 14.5 8 12 8z"/></svg>`);
  const NETWORKS = {
    facebook: { label: "Facebook", icon: FB_ICON },
    instagram: { label: "Instagram", icon: IG_ICON },
    reddit: { label: "Reddit", icon: RD_ICON }
  };
  const FAMILY_TAG = { floral: "floralperfume", woody: "woodyfragrance", amber: "amberfragrance", citrus: "citrusfragrance", fresh: "freshfragrance", aquatic: "aquaticfragrance", green: "greenfragrance", fruity: "fruityfragrance", gourmand: "gourmandfragrance", musky: "muskfragrance", leather: "leatherfragrance", aromatic: "aromaticfragrance", chypre: "chypre", "fougère": "fougere" };

  function postLine(i) {
    const p = i.perfume || {};
    const bits = [(i.quantity ?? 1) > 1 ? `${i.quantity} × ${SIZE_LABEL[i.size].toLowerCase()}` : SIZE_LABEL[i.size], i.volume_ml ? `${+i.volume_ml} ml` : "", i.fill_pct != null && i.fill_pct < 100 ? `about ${i.fill_pct}% left` : ""].filter(Boolean);
    return `${p.brand} ${p.name}${p.concentration ? ` (${p.concentration})` : ""}${bits.length ? " · " + bits.join(", ") : ""}`;
  }
  const me = () => state.profile?.display_name || "me";
  function postTitle(items, kind = "shelf") {
    return kind === "wishlist" ? `[${myCC()}] ISO / looking for: ${items.slice(0, 3).map((i) => pTitle(i.perfume)).join(", ")}${items.length > 3 ? " and more" : ""} (swap only, no money)`
      : `[${myCC()}] Swap shelf: ${items.length} perfume${items.length === 1 ? "" : "s"} to swap or gift (no money)`;
  }
  // A wishlist post: "I'm looking for these — have one to swap?"
  function wishText(wishes, net = "facebook") {
    const list = wishes.slice(0, 20), more = wishes.length - list.length;
    const lines = net === "reddit"
      ? ["Hi all! I'm looking for these perfumes (samples, decants or bottles), swap only, no money:", "", ...list.map((w) => "- " + pTitle(w.perfume)), ...(more > 0 ? [`- …and ${more} more`] : [])]
      : [net === "instagram" ? "On my wishlist 💭" : "💭 Looking for these, any size: sample, decant or bottle", "Swap only, never money.", "", ...list.map((w) => "🌸 " + pTitle(w.perfume)), ...(more > 0 ? [`…and ${more} more`] : [])];
    if (net === "reddit") lines.push("", `In ${myCountry().the}. I'm “${me()}” on Swapfume (${SITE_URL}), a free swap community, or just comment / DM me here.`);
    else if (net === "instagram") lines.push("", `Have one to swap? Find me on Swapfume, I'm “${me()}” 💌 swapfume.com`, "", ["#perfumeswap", "#fragranceswap", "#perfumewishlist", "#perfumecommunity", "#fragrancecommunity", "#swapfume"].join(" "));
    else lines.push("", `Have one to spare? Let's swap! Find me on Swapfume as “${me()}” 💌 ${SITE_URL}`);
    return lines.join("\n");
  }
  function postText(items, wishes, withWishes, net = "facebook") {
    const wishList = withWishes && wishes.length ? wishes.slice(0, 15) : [];
    const more = wishes.length > 15 ? wishes.length - 15 : 0;
    if (net === "reddit") {
      // Reddit uses Markdown: "- " for bullets, ** for bold. Plain and factual reads best there.
      const lines = ["Hi all! I'm swapping or gifting perfume (never for money). Here's what I have:", "", ...items.map((i) => "- " + postLine(i).replace(" · ", " — "))];
      if (wishList.length) lines.push("", "**On my wishlist:**", "", ...wishList.map((w) => "- " + pTitle(w.perfume)), ...(more ? [`- …and ${more} more`] : []));
      lines.push("", `In ${myCountry().the}. I'm “${me()}” on Swapfume (${SITE_URL}), a free swap community, or just comment / DM me here.`);
      return lines.join("\n");
    }
    if (net === "instagram") {
      // Links aren't clickable in Instagram captions, so the site is written out; hashtags help people find it.
      const fams = [...new Set(items.map((i) => FAMILY_TAG[i.perfume?.family]).filter(Boolean))].slice(0, 4);
      const lines = ["My scent wardrobe is open for swapping or gifting ✨", "Swap or gift, never money.", "", ...items.map((i) => "🌸 " + postLine(i))];
      if (wishList.length) lines.push("", "Dreaming of:", ...wishList.map((w) => "💭 " + pTitle(w.perfume)), ...(more ? [`…and ${more} more`] : []));
      lines.push("", `Swap with me on Swapfume, I'm “${me()}” 💌 swapfume.com`, "",
        ["#perfumeswap", "#fragranceswap", "#perfumecommunity", "#fragrancecommunity", "#perfumecollection", "#scentoftheday", "#swapfume", ...fams.map((t) => "#" + t)].join(" "));
      return lines.join("\n");
    }
    const lines = ["✨ My scent wardrobe is open for swapping or gifting ✨", "Swap or gift, never money. Here's what's waiting for a new home:", "", ...items.map((i) => "🌸 " + postLine(i))];
    if (wishList.length) lines.push("", "On my wishlist, in case you have one to spare:", ...wishList.map((w) => "💭 " + pTitle(w.perfume)), ...(more ? [`…and ${more} more`] : []));
    lines.push("", `Fancy a swap or a gift? Find me on Swapfume as “${me()}” 💌 ${SITE_URL}`);
    return lines.join("\n");
  }

  // Picture styles for shared posts, one per kind of perfume. Colours and drawings change; layout stays.
  const POST_STYLES = {
    floral:   { label: "Floral", families: ["floral"], bg: ["#FDF3F3", "#F6DCE2"], blooms: ["rgba(226,140,160,.45)", "rgba(240,190,200,.45)", "rgba(200,120,150,.25)", "rgba(250,215,200,.4)"],
                ink: "#2A211E", muted: "#6B5D57", accent: "#A8445E", gold: "#A0782C", glass: ["rgba(168,68,94,.30)", "rgba(240,180,195,.32)", "rgba(168,68,94,.42)"], juice: ["rgba(240,170,190,.6)", "rgba(206,110,140,.6)"], motif: "flowers" },
    woody:    { label: "Woody & leather", families: ["woody", "leather", "chypre"], bg: ["#F7EFE4", "#E6D3BC"], blooms: ["rgba(170,120,70,.35)", "rgba(200,160,110,.35)", "rgba(120,80,50,.2)", "rgba(220,190,150,.4)"],
                ink: "#2B1F17", muted: "#68584A", accent: "#7A4B2A", gold: "#8E6A2A", glass: ["rgba(122,75,42,.32)", "rgba(210,170,120,.3)", "rgba(122,75,42,.45)"], juice: ["rgba(190,130,70,.6)", "rgba(130,80,40,.65)"], motif: "leaves" },
    amber:    { label: "Amber & oud", families: ["amber", "musky"], dark: true, bg: ["#2A1618", "#140B0D"], blooms: ["rgba(190,120,50,.35)", "rgba(150,50,60,.35)", "rgba(220,160,80,.18)", "rgba(120,40,50,.3)"],
                ink: "#F6E7D2", muted: "#CDB79E", accent: "#E7B562", gold: "#D9AE62", glass: ["rgba(231,181,98,.22)", "rgba(255,220,160,.18)", "rgba(231,181,98,.32)"], juice: ["rgba(220,140,50,.7)", "rgba(150,60,30,.75)"], motif: "smoke" },
    fresh:    { label: "Fresh & citrus", families: ["citrus", "fresh", "green", "aromatic", "fougère"], bg: ["#FBFAEE", "#E5F0DC"], blooms: ["rgba(240,210,90,.42)", "rgba(150,200,130,.38)", "rgba(250,230,140,.4)", "rgba(180,220,170,.35)"],
                ink: "#1F2A20", muted: "#56604F", accent: "#4D7A3A", gold: "#B08A1E", glass: ["rgba(77,122,58,.26)", "rgba(220,240,190,.35)", "rgba(77,122,58,.38)"], juice: ["rgba(245,215,100,.6)", "rgba(200,190,70,.6)"], motif: "citrus" },
    aquatic:  { label: "Aquatic", families: ["aquatic"], bg: ["#F2F8FB", "#D5E8F1"], blooms: ["rgba(120,180,215,.42)", "rgba(170,215,230,.42)", "rgba(80,140,190,.22)", "rgba(200,230,240,.45)"],
                ink: "#18283A", muted: "#4E6070", accent: "#2E6A92", gold: "#8E7A4A", glass: ["rgba(46,106,146,.26)", "rgba(200,230,245,.35)", "rgba(46,106,146,.38)"], juice: ["rgba(140,200,230,.6)", "rgba(70,140,190,.6)"], motif: "waves" },
    fruity:   { label: "Fruity", families: ["fruity"], bg: ["#FFF4EE", "#FADADB"], blooms: ["rgba(240,120,110,.38)", "rgba(250,170,120,.38)", "rgba(190,60,90,.22)", "rgba(255,200,170,.4)"],
                ink: "#2C1A1C", muted: "#6E5556", accent: "#B23A4A", gold: "#A0782C", glass: ["rgba(178,58,74,.28)", "rgba(255,190,180,.32)", "rgba(178,58,74,.4)"], juice: ["rgba(240,120,120,.6)", "rgba(180,40,70,.6)"], motif: "berries" },
    gourmand: { label: "Gourmand", families: ["gourmand"], bg: ["#FBF2E6", "#EED8BE"], blooms: ["rgba(200,140,80,.38)", "rgba(240,200,150,.42)", "rgba(140,80,50,.2)", "rgba(250,225,190,.45)"],
                ink: "#2E1E14", muted: "#6A5442", accent: "#8A4F2A", gold: "#A0782C", glass: ["rgba(138,79,42,.28)", "rgba(240,210,170,.32)", "rgba(138,79,42,.4)"], juice: ["rgba(220,160,90,.62)", "rgba(150,90,45,.62)"], motif: "vanilla" },
    classic:  { label: "Swapfume classic", families: [], bg: ["#FCF6EF", "#F4E3DF"], blooms: ["rgba(214,150,160,.42)", "rgba(222,186,128,.34)", "rgba(196,128,150,.22)", "rgba(240,200,170,.35)"],
                ink: "#2A211E", muted: "#6B5D57", accent: "#8C3B4A", gold: "#A0782C", glass: ["rgba(140,59,74,.30)", "rgba(230,170,180,.30)", "rgba(140,59,74,.42)"], juice: ["rgba(214,160,92,.55)", "rgba(180,110,70,.6)"], motif: "petals" }
  };
  // The style that best matches what someone lists (and wishes for): most common family wins.
  function suggestedStyle(items, wishes = []) {
    const score = {};
    [...items.map((i) => [i.perfume, 2]), ...wishes.map((w) => [w.perfume, 1])].forEach(([p, w]) => {
      const key = Object.keys(POST_STYLES).find((k) => POST_STYLES[k].families.includes(p?.family));
      if (key) score[key] = (score[key] || 0) + w;
    });
    return Object.keys(score).sort((a, b) => score[b] - score[a])[0] || "classic";
  }

  async function postImage(items, styleKey = "classic", kind = "shelf") {
    const S = POST_STYLES[styleKey] || POST_STYLES.classic;
    const W = 1080, H = 1080, PAD = 92;
    try { await Promise.all([document.fonts.load('600 80px "Cormorant Garamond"'), document.fonts.load('italic 500 80px "Cormorant Garamond"'), document.fonts.load('500 34px "Jost"'), document.fonts.load('400 30px "Jost"')]); } catch {}
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d");
    const serif = '"Cormorant Garamond", Georgia, serif', sans = 'Jost, "Helvetica Neue", Arial, sans-serif';
    // Seeded randomness so the same shelf always gets the same picture.
    let seed = items.reduce((s, i) => s + String(i.perfume_id || i.id).length * 7 + (i.volume_ml || 1), 17);
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);

    // Background with soft blooms of colour, like scent in the air.
    const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, S.bg[0]); bg.addColorStop(1, S.bg[1]);
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    const bloom = (x, y, r, col) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, col); rg.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = rg; g.fillRect(x - r, y - r, r * 2, r * 2); };
    bloom(900, 170, 420, S.blooms[0]); bloom(140, 980, 460, S.blooms[1]); bloom(1000, 900, 300, S.blooms[2]); bloom(220, 120, 260, S.blooms[3]);

    // ---- Drawings for each style, kept to the edges so the text stays clear ----
    const spots = [[700, 70], [1010, 420], [56, 560], [990, 660], [620, 1000], [44, 300], [1020, 1010], [1035, 210], [470, 60], [40, 830]];
    const leafShape = (x, y, s, rot, col, stretch = 1) => { g.save(); g.translate(x, y); g.rotate(rot); g.scale(1, stretch); g.fillStyle = col; g.beginPath();
      g.moveTo(0, -s); g.bezierCurveTo(s * .9, -s * .6, s * .7, s * .6, 0, s); g.bezierCurveTo(-s * .7, s * .6, -s * .9, -s * .6, 0, -s); g.fill();
      g.strokeStyle = "rgba(255,255,255,.45)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -s * .75); g.quadraticCurveTo(s * .12, 0, 0, s * .8); g.stroke(); g.restore(); };
    const flower = (x, y, r, col, mid) => { g.save(); g.translate(x, y); g.rotate(rnd() * 6.28);
      for (let k = 0; k < 5; k++) { g.rotate(Math.PI * 2 / 5); g.fillStyle = col; g.beginPath(); g.ellipse(0, -r * .55, r * .38, r * .6, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = mid; g.beginPath(); g.arc(0, 0, r * .2, 0, Math.PI * 2); g.fill(); g.restore(); };
    const sparkle = (x, y, s, col) => { g.save(); g.translate(x, y); g.fillStyle = col; g.beginPath();
      g.moveTo(0, -s); g.quadraticCurveTo(0, 0, s, 0); g.quadraticCurveTo(0, 0, 0, s); g.quadraticCurveTo(0, 0, -s, 0); g.quadraticCurveTo(0, 0, 0, -s); g.fill(); g.restore(); };
    const motifs = {
      petals() { const cols = ["rgba(196,110,128,.55)", "rgba(222,150,160,.5)", "rgba(200,160,96,.45)", "rgba(170,90,110,.4)"];
        spots.slice(0, 8).forEach(([x, y], k) => leafShape(x + rnd() * 30, y + rnd() * 30, 14 + rnd() * 12, rnd() * 6.28, cols[k % 4])); },
      flowers() { const cols = ["rgba(226,120,150,.6)", "rgba(245,170,190,.65)", "rgba(200,90,130,.5)", "rgba(250,205,215,.8)"];
        spots.forEach(([x, y], k) => { if (k % 3 === 2) leafShape(x, y, 14, rnd() * 6.28, "rgba(214,120,140,.45)"); else flower(x + rnd() * 20, y + rnd() * 20, 30 + rnd() * 22, cols[k % 4], "rgba(240,200,110,.9)"); }); },
      leaves() { g.strokeStyle = "rgba(122,75,42,.10)"; g.lineWidth = 2;
        for (let k = 0; k < 9; k++) { const y0 = 40 + k * 120; g.beginPath(); g.moveTo(0, y0); g.bezierCurveTo(300, y0 + 40, 700, y0 - 40, W, y0 + 20); g.stroke(); }
        const cols = ["rgba(150,100,50,.55)", "rgba(110,120,60,.5)", "rgba(180,120,60,.5)", "rgba(120,80,45,.5)"];
        spots.forEach(([x, y], k) => leafShape(x + rnd() * 20, y + rnd() * 20, 22 + rnd() * 14, rnd() * 6.28, cols[k % 4], 1.6)); },
      smoke() { g.lineCap = "round";
        for (let k = 0; k < 7; k++) { const x0 = 60 + rnd() * 960; g.strokeStyle = `rgba(231,181,98,${.08 + rnd() * .12})`; g.lineWidth = 2 + rnd() * 3; g.beginPath(); g.moveTo(x0, H);
          g.bezierCurveTo(x0 - 120 + rnd() * 240, H * .7, x0 - 160 + rnd() * 320, H * .4, x0 - 80 + rnd() * 160, H * .05); g.stroke(); }
        for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(240,200,120,${.2 + rnd() * .5})`; g.beginPath(); g.arc(rnd() * W, rnd() * H, .8 + rnd() * 2.2, 0, Math.PI * 2); g.fill(); }
        spots.slice(0, 5).forEach(([x, y]) => sparkle(x, y, 8 + rnd() * 8, "rgba(240,205,130,.7)")); },
      citrus() { spots.forEach(([x, y], k) => {
          if (k % 2) { leafShape(x, y, 22, rnd() * 6.28, "rgba(95,150,70,.5)", 1.5); return; }
          const r = 32 + rnd() * 18, col = k % 4 === 0 ? [230, 190, 40] : [240, 150, 50];
          g.save(); g.translate(x, y); g.rotate(rnd() * 6.28);
          g.fillStyle = `rgba(${col},.75)`; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
          g.fillStyle = "rgba(255,250,225,.85)"; g.beginPath(); g.arc(0, 0, r * .86, 0, Math.PI * 2); g.fill();
          g.fillStyle = `rgba(${col},.55)`; for (let s = 0; s < 8; s++) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r * .78, s * Math.PI / 4 + .06, (s + 1) * Math.PI / 4 - .06); g.closePath(); g.fill(); }
          g.restore(); }); },
      waves() { g.lineWidth = 2.5;
        for (let k = 0; k < 6; k++) { const y0 = 700 + k * 52; g.strokeStyle = `rgba(46,106,146,${.08 + k * .02})`; g.beginPath();
          for (let x = 0; x <= W; x += 10) g.lineTo(x, y0 + Math.sin(x / 70 + k) * 12); g.stroke(); }
        for (let k = 0; k < 22; k++) { const [x, y] = spots[k % spots.length]; g.strokeStyle = "rgba(70,140,190,.45)"; g.lineWidth = 1.5; g.beginPath();
          g.arc(x + rnd() * 70 - 35, y + rnd() * 70 - 35, 4 + rnd() * 12, 0, Math.PI * 2); g.stroke(); } },
      berries() { spots.forEach(([x, y], k) => {
          if (k % 3 === 2) { leafShape(x, y, 18, rnd() * 6.28, "rgba(100,150,80,.5)", 1.4); return; }
          const col = k % 2 ? "rgba(190,40,70,.75)" : "rgba(120,40,90,.7)";
          for (let b = 0; b < 3; b++) { const bx = x + Math.cos(b * 2.1) * 18, by = y + Math.sin(b * 2.1) * 18;
            g.fillStyle = col; g.beginPath(); g.arc(bx, by, 16, 0, Math.PI * 2); g.fill();
            g.fillStyle = "rgba(255,255,255,.5)"; g.beginPath(); g.arc(bx - 5, by - 5, 4, 0, Math.PI * 2); g.fill(); } }); },
      vanilla() { g.lineCap = "round";
        spots.forEach(([x, y], k) => {
          if (k % 2) { flower(x, y, 26, "rgba(250,236,200,.9)", "rgba(220,180,90,.9)"); return; }
          g.strokeStyle = "rgba(70,40,25,.6)"; g.lineWidth = 6; g.beginPath(); const a = rnd() * 6.28;
          g.moveTo(x - Math.cos(a) * 60, y - Math.sin(a) * 60); g.quadraticCurveTo(x + 15, y - 15, x + Math.cos(a) * 60, y + Math.sin(a) * 60); g.stroke(); });
        for (let k = 0; k < 16; k++) { const [x, y] = spots[k % spots.length]; sparkle(x + rnd() * 90 - 45, y + rnd() * 90 - 45, 4 + rnd() * 5, "rgba(255,250,235,.95)"); } }
    };
    g.save(); motifs[S.motif](); g.restore();

    // Perfume bottle with scent wisps, top right.
    g.save(); g.translate(850, 345); g.scale(1.22, 1.22);
    g.strokeStyle = S.gold; g.globalAlpha = .6; g.lineWidth = 2.2; g.lineCap = "round";
    for (let k = 0; k < 3; k++) { const ox = -8 + k * 14; g.beginPath(); g.moveTo(ox, -150);
      g.bezierCurveTo(ox - 40, -190 - k * 10, ox + 50, -220, ox - 10 + k * 8, -262 - k * 18);
      g.bezierCurveTo(ox - 50, -290 - k * 10, ox + 30, -300, ox + 6, -320 - k * 6); g.globalAlpha = .6 - k * .15; g.stroke(); }
    g.globalAlpha = 1;
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const glass = g.createLinearGradient(-85, 0, 85, 0); glass.addColorStop(0, S.glass[0]); glass.addColorStop(.45, S.glass[1]); glass.addColorStop(1, S.glass[2]);
    rr(-85, -90, 170, 200, 34); g.fillStyle = glass; g.fill(); g.strokeStyle = S.glass[2]; g.lineWidth = 2.5; g.stroke();
    g.save(); rr(-85, -90, 170, 200, 34); g.clip();
    const juice = g.createLinearGradient(0, -20, 0, 110); juice.addColorStop(0, S.juice[0]); juice.addColorStop(1, S.juice[1]);
    g.fillStyle = juice; g.fillRect(-90, -10, 180, 130); g.restore();
    g.fillStyle = "rgba(255,255,255,.55)"; rr(-62, -72, 16, 140, 8); g.fill();
    g.fillStyle = S.dark ? "rgba(30,16,18,.85)" : "rgba(252,246,239,.9)"; rr(-52, 10, 104, 52, 6); g.fill(); g.strokeStyle = S.gold; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = S.accent; g.font = `italic 500 26px ${serif}`; g.textAlign = "center"; g.fillText("Swap", 0, 44);
    g.fillStyle = S.glass[2]; g.fillRect(-18, -112, 36, 24);
    const gold = g.createLinearGradient(-36, 0, 36, 0); gold.addColorStop(0, "#9A7230"); gold.addColorStop(.5, "#E3C27A"); gold.addColorStop(1, "#8E6A2A");
    g.fillStyle = gold; rr(-36, -172, 72, 62, 10); g.fill();
    g.fillStyle = "rgba(255,255,255,.35)"; g.fillRect(-24, -166, 8, 50);
    g.restore();

    // Header
    g.textAlign = "left"; g.textBaseline = "alphabetic";
    g.fillStyle = S.gold; g.font = `500 24px ${sans}`;
    g.fillText("S W A P F U M E", PAD, 132);
    const name = state.profile?.display_name || "My";
    g.fillStyle = S.ink; let fs = 88; g.font = `italic 500 ${fs}px ${serif}`;
    const t1 = `${name}'s`;
    while (g.measureText(t1).width > 640 && fs > 50) { fs -= 4; g.font = `italic 500 ${fs}px ${serif}`; }
    g.fillText(t1, PAD, 228);
    g.font = `600 ${fs}px ${serif}`; g.fillText(kind === "wishlist" ? "wishlist" : "scent wardrobe", PAD, 228 + fs * .95);
    const fy = 228 + fs * .95 + 40;
    g.strokeStyle = S.gold; g.lineWidth = 1.6; g.beginPath(); g.moveTo(PAD, fy); g.lineTo(PAD + 120, fy); g.stroke();
    g.fillStyle = S.gold; g.save(); g.translate(PAD + 136, fy); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore();
    g.beginPath(); g.moveTo(PAD + 152, fy); g.lineTo(PAD + 272, fy); g.stroke();
    g.fillStyle = S.muted; g.font = `italic 500 34px ${serif}`; g.fillText(kind === "wishlist" ? "looking to swap for" : "to swap or gift", PAD + 300, fy + 10);

    // The list
    const fit = (text, max) => { if (g.measureText(text).width <= max) return text; while (text.length > 1 && g.measureText(text + "…").width > max) text = text.slice(0, -1); return text.trimEnd() + "…"; };
    const maxRows = 6, rows = items.slice(0, items.length > maxRows ? maxRows - 1 : maxRows);
    const slots = rows.length + (items.length > rows.length ? 1 : 0);
    const top = fy + 100, avail = H - 190 - top, rowH = Math.min(110, avail / slots);
    let y = top + Math.max(0, (avail - rowH * slots) / 2);
    const maxW = W - PAD * 2 - 50;
    for (const i of rows) {
      const p = i.perfume || {};
      g.fillStyle = S.accent; g.font = `400 26px ${serif}`; g.fillText("✦", PAD, y - 4);
      g.fillStyle = S.gold; g.font = `500 19px ${sans}`;
      g.fillText(fit((p.brand || "").toUpperCase().split("").join(" "), maxW), PAD + 42, y - 34);
      g.fillStyle = S.ink; g.font = `italic 500 42px ${serif}`;
      const nm = fit(p.name || "", maxW * .62); g.fillText(nm, PAD + 42, y + 4);
      const nw = g.measureText(nm).width;
      g.fillStyle = S.muted; g.font = `400 22px ${sans}`;
      g.fillText(fit([p.concentration, SIZE_LABEL[i.size], i.volume_ml ? `${+i.volume_ml} ml` : ""].filter(Boolean).join(" · "), maxW - nw - 24), PAD + 42 + nw + 22, y - 2);
      y += rowH;
    }
    if (items.length > rows.length) { g.fillStyle = S.accent; g.font = `italic 500 34px ${serif}`; g.fillText(`…and ${items.length - rows.length} more ${kind === "wishlist" ? "on my list" : "to discover"}`, PAD + 42, y - 6); }

    // Footer
    g.strokeStyle = S.gold; g.globalAlpha = .5; g.lineWidth = 1; g.beginPath(); g.moveTo(PAD, H - 140); g.lineTo(W - PAD, H - 140); g.stroke(); g.globalAlpha = 1;
    g.fillStyle = S.ink; g.font = `600 40px ${serif}`; g.fillText("swapfume.com", PAD, H - 82);
    g.fillStyle = S.accent; g.font = `italic 500 30px ${serif}`; g.textAlign = "right";
    g.fillText("Swap the scents you love", W - PAD, H - 84);
    return new Promise((res) => c.toBlob((b) => res({ blob: b, url: c.toDataURL("image/png") }), "image/png"));
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      const t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
      document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand("copy"); } catch {} t.remove(); return ok;
    }
  }

  // kind "shelf": what I offer (items = my open-to-trade listings). kind "wishlist": what I'm looking for.
  async function sharePostDialog(items, wishes, startNet = "facebook", kind = "shelf") {
    if (kind === "wishlist") items = wishes.map((w) => ({ id: w.id, perfume_id: w.perfume_id, perfume: w.perfume }));
    const suggested = suggestedStyle(items, wishes);
    let style = suggested, net = startNet;
    let img = await postImage(items, style, kind);
    const toFile = (im) => im.blob ? new File([im.blob], "swapfume-swap-shelf.png", { type: "image/png" }) : null;
    let file = toFile(img);
    const canShareFile = !!(file && navigator.canShare?.({ files: [file] }));
    const HOW = {
      facebook: "Facebook doesn't let apps fill in a post for you, so copy the text and paste it in, then add the picture.",
      instagram: canShareFile ? "Tap Share picture, pick Instagram, then paste the caption (it's copied for you)." : "Instagram posts are made in the Instagram app. Save the picture, send it to your phone, then post it with the caption below.",
      reddit: "Reddit opens with your title and text already filled in. Pick a perfume or swap community, and check its rules first: many ask for a set title format or don't allow swap posts."
    };
    openModal(html`<div class="dlg share-dlg"><h3>${kind === "wishlist" ? "Share your wishlist" : "Share your swap shelf"}</h3>
      <div class="tabs net-tabs" role="tablist">${Object.entries(NETWORKS).map(([k, n]) => html`<button role="tab" data-net="${k}" aria-selected="${k === net}">${n.icon}<span>${n.label}</span></button>`)}</div>
      <p class="muted small" id="netHow"></p>
      <div id="picBox">
        <fieldset class="style-pick"><legend>Picture style</legend>
          ${Object.entries(POST_STYLES).map(([k, st]) => html`<label class="style-chip" style="--a:${st.bg[0]};--b:${st.accent}"><input type="radio" name="postStyle" value="${k}" ${k === style ? raw("checked") : ""}><span>${st.label}${k === suggested && k !== "classic" ? html` <em>· your taste</em>` : ""}</span></label>`)}
        </fieldset>
        <img class="share-preview" id="postPic" src="${img.url}" alt="Picture listing your perfumes open to trade">
      </div>
      <div class="field" id="titleField" hidden><label for="postTitle">Title</label><input id="postTitle" type="text" maxlength="300"></div>
      <div class="field"><label for="postText" id="postTextLabel">Post text</label><textarea id="postText" rows="8"></textarea></div>
      ${wishes.length && kind !== "wishlist" ? html`<label class="switch small"><input type="checkbox" id="postWishes"> Also list what I'm hoping to find</label>` : ""}
      <p class="hint">Only share what you're happy to make public. Never post your address. Swaps stay perfume-for-perfume, so no prices.</p>
      <div class="dlg-actions" id="netActions"></div></div>`, (m) => {
      const ta = $("#postText", m), cb = $("#postWishes", m), tt = $("#postTitle", m);
      let edited = false; ta.addEventListener("input", () => { edited = true; });
      const fillText = () => { ta.value = kind === "wishlist" ? wishText(wishes, net) : postText(items, wishes, cb?.checked, net); edited = false; };
      const savePic = () => { const a = document.createElement("a"); a.href = img.url; a.download = "swapfume-swap-shelf.png"; document.body.appendChild(a); a.click(); a.remove(); };
      const label = () => NETWORKS[net].label;
      const draw = () => {
        $$("[data-net]", m).forEach((b) => b.setAttribute("aria-selected", b.dataset.net === net));
        $("#netHow", m).textContent = HOW[net];
        $("#titleField", m).hidden = net !== "reddit";
        $("#postTextLabel", m).textContent = net === "instagram" ? "Caption (you can edit it)" : net === "reddit" ? "Text (you can edit it)" : "Post text (you can edit it)";
        if (net === "reddit" && !tt.value) tt.value = postTitle(items, kind);
        const n = NETWORKS[net];
        $("#netActions", m).innerHTML = val(html`<button class="btn ghost" data-close>Close</button>
          ${net === "reddit" ? html`<button class="btn secondary" id="postSave">Save picture</button><button class="btn" id="postGo">${n.icon}<span>Open Reddit</span></button>`
            : canShareFile ? html`<button class="btn secondary" id="postCopy">Copy text</button><button class="btn" id="postShare">${n.icon}<span>Share picture…</span></button>`
            : html`<button class="btn secondary" id="postSave">Save picture</button><button class="btn secondary" id="postCopy">Copy text</button><button class="btn" id="postGo">${n.icon}<span>Copy & open ${n.label}</span></button>`}`);
        $("[data-close]", $("#netActions", m)).addEventListener("click", () => modal.close());
        const copyB = $("#postCopy", m);
        if (copyB) copyB.addEventListener("click", async () => toast(await copyText(ta.value) ? `Text copied. Paste it into your ${label()} post.` : "Couldn't copy. Select the text and copy it yourself."));
        const saveB = $("#postSave", m);
        if (saveB) saveB.addEventListener("click", () => { savePic(); toast(`Picture saved. Add it to your ${label()} post.`); });
        const goB = $("#postGo", m);
        if (goB) goB.addEventListener("click", async () => {
          if (net === "reddit") {
            const body = ta.value.length > 3500 ? ta.value.slice(0, 3500) + "…" : ta.value;
            window.open("https://www.reddit.com/submit?type=TEXT&title=" + encodeURIComponent(tt.value) + "&text=" + encodeURIComponent(body), "_blank", "noopener");
            toast("Reddit opened with your post filled in. To add the picture, save it and post it in the comments or as an image post.");
            return;
          }
          const ok = await copyText(ta.value);
          window.open(net === "facebook" ? "https://www.facebook.com/sharer/sharer.php?u=" + encodeURIComponent(SITE_URL) : "https://www.instagram.com/", "_blank", "noopener");
          toast(ok ? `Text copied. Paste it into your ${label()} post, then add the saved picture.` : `${label()} opened. Copy the text from here and paste it in.`);
        });
        const sh = $("#postShare", m);
        if (sh) sh.addEventListener("click", async () => {
          const ok = await copyText(ta.value);
          if (ok) toast(`Text copied. Pick ${label()}, then paste the text into your post.`);
          try { await navigator.share({ files: [file], text: ta.value, title: "My Swapfume swap shelf" }); }
          catch (e) { if (e?.name !== "AbortError") toast("Couldn't open sharing. Try Copy text instead.", "error"); }
        });
      };
      fillText(); draw();
      // Start on the chosen network tab rather than the first style chip.
      const curTab = $(`[data-net="${net}"]`, m); if (curTab) curTab.focus({ focusVisible: false });
      $$("[data-net]", m).forEach((b) => b.addEventListener("click", () => {
        if (b.dataset.net === net) return;
        if (edited && !confirm("Switching will replace your edited text with a new one for " + NETWORKS[b.dataset.net].label + ". Continue?")) return;
        net = b.dataset.net; fillText(); draw();
      }));
      if (cb) cb.addEventListener("change", fillText);
      $$("[name=postStyle]", m).forEach((r) => r.addEventListener("change", async () => {
        style = r.value; const pic = $("#postPic", m); pic.style.opacity = ".5";
        img = await postImage(items, style, kind); file = toFile(img); pic.src = img.url; pic.style.opacity = "";
      }));
    });
  }

  async function pageCollection(params) {
    const tab = params.get("tab") === "want" ? "want" : "have";
    const [items, wishes] = await Promise.all([api.listItems({ ownerId: state.uid }), api.listWishes({ userId: state.uid })]);
    setView(html`<div class="page-head"><h1>My collection</h1><p>What you own, what you'd trade, and what you're hoping to find.</p></div>
      <div class="tabs" role="tablist"><button role="tab" data-t="have" aria-selected="${tab === "have"}">I have (${items.length})</button><button role="tab" data-t="want" aria-selected="${tab === "want"}">I want (${wishes.length})</button></div>
      <div id="tabBody"></div>`);
    $$("[data-t]").forEach((b) => b.addEventListener("click", () => go(`/collection${b.dataset.t === "want" ? "?tab=want" : ""}`)));
    const body = $("#tabBody");
    if (tab === "have") {
      const openItems = items.filter((i) => i.tradeable && !i.is_hidden);
      body.innerHTML = val(html`<div class="row between" style="margin-bottom:14px"><p class="small" style="margin:0">${availableText(items) ? html`<b>Available to swap:</b> ${availableText(items)}` : html`<span class="muted">Nothing open to trade yet</span>`}</p>
          <div class="row" style="gap:8px"><button class="btn" id="addItem">Add a perfume</button><a class="btn secondary" href="#/collection/import">Paste a list or photo</a></div></div>
        ${openItems.length ? html`<div class="share-row"><span class="muted small">Share what you're trading:</span>${Object.entries(NETWORKS).map(([k, n]) => html`<button class="btn small secondary net-btn" data-share="${k}">${n.icon}<span>${n.label}</span></button>`)}</div>` : ""}
        ${items.length ? html`<div class="grid">${items.map((i) => itemTile(i, { mine: true }))}</div>` : html`<div class="empty"><h3>Your shelf is empty</h3><p>Add the samples, decants and bottles you own. Mark the ones you'd trade.</p></div>`}`);
      $("#addItem").addEventListener("click", () => itemForm(null));
      $$("[data-share]", body).forEach((b) => b.addEventListener("click", () => run(b, async () => sharePostDialog(openItems, wishes, b.dataset.share))));
      $$("[data-edit]", body).forEach((b) => b.addEventListener("click", () => itemForm(items.find((i) => i.id == b.dataset.edit))));
      $$("[data-toggle]", body).forEach((b) => b.addEventListener("click", () => run(b, async () => {
        const i = items.find((x) => x.id == b.dataset.toggle); await api.updateItem(i.id, { tradeable: !i.tradeable }); route();
      })));
    } else {
      const counts = await api.listItems({ tradeableOnly: true, perfumeIds: wishes.map((w) => w.perfume_id), excludeOwnerId: state.uid, country: myCC() });
      body.innerHTML = val(html`<div class="field"><label>Add to wishlist</label><div id="wishPick"></div></div>
        ${wishes.length ? html`<div class="share-row"><span class="muted small">Share what you're looking for:</span>${Object.entries(NETWORKS).map(([k, n]) => html`<button class="btn small secondary net-btn" data-wshare="${k}">${n.icon}<span>${n.label}</span></button>`)}</div>` : ""}
        ${wishes.length ? html`<ul class="list card" style="margin-top:16px">${wishes.map((w) => {
          const n = counts.filter((i) => i.perfume_id === w.perfume_id).length;
          return html`<li class="row between"><div><div class="brand">${w.perfume.brand}</div><a class="pname" href="#/perfume/${w.perfume.id}">${w.perfume.name}</a> <span class="muted small">${w.perfume.concentration}</span> ${familyChip(w.perfume)}
            <div class="small">${n ? html`<a href="#/perfume/${w.perfume.id}">Available to swap</a>` : html`<span class="muted">No one is trading it yet</span> · <a href="${buyUrl(w.perfume)}" target="_blank" rel="noopener sponsored">${CFG.BUY_SAMPLE_SHOP ? `Find a sample at ${CFG.BUY_SAMPLE_SHOP}` : "Search for a sample"} ↗</a>`}</div></div>
            <button class="btn small ghost" data-unwish="${w.id}" aria-label="Remove ${pTitle(w.perfume)} from wishlist">Remove</button></li>`;
        })}</ul>` : html`<div class="empty" style="margin-top:16px"><h3>What are you hoping to smell?</h3><p>Search above to add perfumes to your wishlist.</p></div>`}`);
      perfumePicker($("#wishPick"), (p) => run(null, async () => { await api.addWish(p.id); toast(`Added ${p.name} to your wishlist.`); route(); }));
      $$("[data-unwish]", body).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.removeWish(b.dataset.unwish); route(); })));
      $$("[data-wshare]", body).forEach((b) => b.addEventListener("click", () => run(b, async () => sharePostDialog([], wishes, b.dataset.wshare, "wishlist"))));
    }
  }

  // One member photo, big, with who shared it and what you can do with it.
  function memberPhotoDialog(p, g) {
    if (!g) return;
    const mine = g.user_id === state.uid, admin = !!state.profile?.is_admin, who = g.user?.display_name || "a member";
    openModal(html`<div class="dlg photo-dlg"><img class="photo-big" src="${g.image_url}" alt="${pTitle(p)}, photo by ${who}">
      <p class="small muted" style="margin:10px 0 0">Photo by ${g.user ? html`<a href="#/u/${g.user_id}" data-close>${who}</a>` : who} · ${fmtDate(g.created_at)} · from ${g.source === "post" ? "a post" : "a listing"}${g.is_hidden ? " · hidden" : ""}</p>
      <div class="dlg-actions">${mine || admin ? html`<button class="btn small danger" id="phDel">Remove photo</button>` : ""}
        ${admin && !mine ? html`<button class="btn small secondary" id="phHide">${g.is_hidden ? "Unhide" : "Hide"}</button>` : ""}
        ${mine ? "" : html`<button class="btn small ghost" id="phRep">Report</button>`}<button class="btn small secondary" data-close>Close</button></div></div>`,
    (m) => {
      const del = $("#phDel", m);
      if (del) del.addEventListener("click", async () => {
        if (!(await confirmBox("Remove this photo?", "It disappears from this perfume's photos. The listing or post it came from is not changed.", "Remove"))) return;
        run(null, async () => { await api.deletePerfumePhoto(g.id); toast("Photo removed."); route(); });
      });
      const hide = $("#phHide", m);
      if (hide) hide.addEventListener("click", () => run(hide, async () => { await api.setPerfumePhotoHidden(g.id, !g.is_hidden); modal.close(); toast(g.is_hidden ? "Photo visible again." : "Photo hidden."); route(); }));
      const rep = $("#phRep", m);
      if (rep) rep.addEventListener("click", () => reportDialog({ targetUserId: g.user_id, targetPerfumePhotoId: g.id, what: "this photo" }));
    });
  }

  async function pagePerfume(id, params) {
    const p = await api.getPerfume(id);
    if (!p) return setView(html`<div class="empty"><h3>Perfume not found</h3></div>`);
    const [items, wishes, mineW, gallery, myPhoto] = await Promise.all([
      api.listItems({ tradeableOnly: true, perfumeIds: [p.id], excludeOwnerId: state.uid, country: myCC() }),
      api.listWishes({ perfumeIds: [p.id], country: myCC() }), api.listWishes({ userId: state.uid }), api.listPerfumePhotos(p.id).catch(() => []),
      api.myPendingPhoto(p.id).catch(() => null)]);
    const onMyList = mineW.find((w) => w.perfume_id === p.id);
    const isAdmin = !!state.profile?.is_admin;
    // Picture: admin-set catalog photo (with rights) > newest member photo (migration 024) > drawn bottle.
    const memberPhoto = gallery.find((g) => !g.is_hidden);
    let pic, caption = "";
    if (p.image_url) { pic = html`<img src="${p.image_url}" alt="${pTitle(p)}">`; caption = p.image_credit ? (/^photo\b/i.test(p.image_credit) ? p.image_credit : `Photo: ${p.image_credit}`) : "Catalog photo"; }
    else if (memberPhoto) { pic = html`<img src="${memberPhoto.image_url}" alt="A member's bottle of ${pTitle(p)}">`; caption = `Member photo by ${memberPhoto.user?.display_name || "a member"}`; }
    else { pic = bottleSvg(p, "full"); caption = "Illustration"; }
    setView(html`<div class="card perfume-hero">
        <div class="hero-side"><figure class="hero-pic" style="--tint:${tint(p)}">${pic}<figcaption>${caption}</figcaption></figure>
          ${myPhoto ? html`<p class="small muted center" style="margin:6px 0 0">Your photo is waiting for an admin to approve it.</p>`
            : p.status === "approved" ? html`<button class="btn small ${p.image_url ? "ghost" : "secondary"} photo-cta" id="addPhoto">${CAMERA}<span>${p.image_url || memberPhoto ? "Suggest a better photo" : "Be the first to add a photo"}</span></button>` : ""}</div>
        <div><div class="brand">${p.brand}</div><h1 style="margin:2px 0">${p.name}</h1>
          <p class="muted" style="margin:0 0 8px">${p.concentration} · ${p.year || "Year unknown"}${p.status !== "approved" ? " · awaiting approval" : ""}</p>
          ${p.perfumers?.length ? html`<p style="margin:0 0 6px">Perfumer: ${perfumerLinks(p)}</p>` : ""}
          <div class="row" style="gap:6px">${ratingBadge(p)}${familyChip(p)}${classicChip(p)}</div>
          <div class="row" style="margin-top:12px"><button class="btn" id="iHave">I have this</button>${onMyList ? html`<span class="pill rose">On your wishlist</span>` : html`<button class="btn secondary" id="iWant">I want this</button>`}</div></div></div>
      ${gallery.length ? html`<section class="card photo-gallery" aria-labelledby="galH"><h3 id="galH" style="margin-top:0">Member photos <span class="muted small">(${gallery.length})</span></h3>
        <div class="gal">${gallery.slice(0, 12).map((g, k) => html`<button type="button" class="gal-thumb ${g.is_hidden ? "is-hidden" : ""}" data-gal="${k}" aria-label="Open photo by ${g.user?.display_name || "a member"}"><img src="${g.image_url}" alt="" loading="lazy">${g.is_hidden ? html`<span class="pill warn">Hidden</span>` : ""}</button>`)}</div>
        <p class="hint" style="margin-bottom:0">Real bottles from members' listings and posts.</p></section>` : ""}
      <div class="card"><div class="row between"><h3 style="margin:0">Notes</h3><button class="btn small ghost" id="suggestNotes">Suggest a correction</button></div>
        ${notesOf(p).length ? notesPyramid(p) : html`<p class="muted"><b>Details coming soon.</b> Know this one? Suggest its notes or perfumer.</p>`}
        <p class="hint">Notes are community-maintained and may be approximate.</p></div>
      ${isAdmin ? html`<form class="card" id="yearForm"><h3>Release year <span class="pill gold">Admin</span></h3>
        <p class="muted small">Leave empty if unknown. Years before 2000 mark the perfume as a Classic. Only keep those if it's iconic and still sold.</p>
        <div class="row"><input id="yearIn" type="number" min="1700" max="2100" inputmode="numeric" value="${p.year ?? ""}" aria-label="Release year" style="max-width:140px"><button class="btn small" id="yearSave">Save year</button></div></form>` : ""}
      ${isAdmin ? html`<div class="card"><div class="row between"><h3 style="margin:0">Duplicate? <span class="pill gold">Admin</span></h3><button class="btn small secondary" id="findDup">Find look-alikes</button></div><div id="dupBox"></div></div>` : ""}
      ${isAdmin ? html`<div class="card"><h3>Catalog photo <span class="pill gold">Admin</span></h3>
        <p class="muted small">Only use a photo you took yourself or have permission to use. Never copy brand or shop product photos.</p>
        <form id="imgForm"><div class="field"><input type="file" id="imgFile" accept="image/*" aria-label="Catalog photo file"></div>
          <div class="field"><label for="imgCredit">Credit</label><input id="imgCredit" type="text" maxlength="200" placeholder="e.g. Photo by Margaux"></div>
          <div class="field"><label class="switch"><input type="checkbox" id="imgRights" required> I have the rights to use this photo</label></div>
          <div class="row"><button class="btn small" id="imgSave">Set catalog photo</button>${p.image_url ? html`<button type="button" class="btn small secondary" id="imgRemove">Remove catalog photo</button>` : ""}</div></form></div>` : ""}
      <div id="prBox"><div class="spinner"></div></div>
      <h2>Open to trade</h2>
      ${items.length ? html`<div class="grid">${items.map((i) => itemTile(i, { owner: true }))}</div>` : p.status === "approved" ? buyHint(p) : html`<p class="muted">No one is trading this right now.</p>`}
      ${wishes.length ? html`<h2>Wanted by</h2>
      <p>${wishes.map((w, k) => html`${k ? ", " : ""}<a href="#/u/${w.user.id}">${w.user.display_name}</a>`)}</p>` : ""}`);
    $("#iHave").addEventListener("click", () => itemForm(null, p));
    const iw = $("#iWant"); if (iw) iw.addEventListener("click", () => run(iw, async () => { await api.addWish(p.id); toast("Added to your wishlist."); route(); }));
    $("#suggestNotes").addEventListener("click", () => notesDialog(p));
    const ap = $("#addPhoto"); if (ap) ap.addEventListener("click", () => photoSuggestDialog(p));
    $$("[data-gal]").forEach((b) => b.addEventListener("click", () => memberPhotoDialog(p, gallery[+b.dataset.gal])));
    perfumeReviews(p, $("#prBox"), { focus: params?.get("review") === "1" });
    const yf = $("#yearForm");
    if (yf) yf.addEventListener("submit", (e) => { e.preventDefault(); run($("#yearSave"), async () => { await api.setPerfumeYear(p.id, $("#yearIn").value); toast("Year saved."); route(); }); });
    const fd = $("#findDup");
    if (fd) fd.addEventListener("click", () => run(fd, async () => {
      const sim = (await api.similarPerfumes(p.brand, p.name, p.id)).filter((x) => x.status === "approved");
      $("#dupBox").innerHTML = val(sim.length ? html`<ul class="dup-list">${sim.map((x) => html`<li><a href="#/perfume/${x.id}">${x.brand} · ${x.name}</a> <span class="muted small">${x.concentration || ""}</span>
          <div class="row" style="margin-top:4px"><button class="btn small" data-into="${x.id}">Merge this page into it</button><button class="btn small secondary" data-from="${x.id}">Merge it into this page</button></div></li>`)}</ul>`
        : html`<p class="muted small">No look-alikes found.</p>`);
      $$("[data-into]", $("#dupBox")).forEach((b) => b.addEventListener("click", () => { const x = sim.find((s) => s.id === Number(b.dataset.into)); mergeDialog(p, x, () => go(`/perfume/${x.id}`)); }));
      $$("[data-from]", $("#dupBox")).forEach((b) => b.addEventListener("click", () => { const x = sim.find((s) => s.id === Number(b.dataset.from)); mergeDialog(x, p, route); }));
    }));
    const f = $("#imgForm");
    if (f) {
      f.addEventListener("submit", (e) => { e.preventDefault(); run($("#imgSave"), async () => {
        const file = $("#imgFile").files[0]; if (!file) { toast("Choose a photo first.", "error"); return; }
        await api.setPerfumeImage(p.id, file, $("#imgCredit").value); toast("Catalog photo set."); route(); }); });
      const rm = $("#imgRemove"); if (rm) rm.addEventListener("click", () => run(rm, async () => { await api.setPerfumeImage(p.id, null, ""); toast("Catalog photo removed."); route(); }));
    }
  }

  // ---------- Perfume reviews (stars + quick tags) ----------
  const TAGS = {
    longevity: [["weak", "Weak"], ["moderate", "Moderate"], ["long-lasting", "Long-lasting"], ["beast", "Beast mode"]],
    sillage: [["intimate", "Intimate"], ["moderate", "Moderate"], ["strong", "Strong"]],
    seasons: [["spring", "Spring"], ["summer", "Summer"], ["fall", "Fall"], ["winter", "Winter"]],
    daytimes: [["day", "Day"], ["night", "Night"]]
  };
  const tagLabel = (kind, v) => (TAGS[kind].find((t) => t[0] === v) || [v, v])[1];
  function tagSummary(rs) {
    if (!rs.length) return "";
    const count = (kind, multi) => TAGS[kind].map(([v, l]) => [l, rs.filter((r) => multi ? (r[kind] || []).includes(v) : r[kind] === v).length]).filter((x) => x[1]);
    const voters = (kind, multi) => rs.filter((r) => multi ? (r[kind] || []).length : r[kind]).length;
    const block = (title, kind, multi) => {
      const c = count(kind, multi), n = voters(kind, multi);
      if (!n) return "";
      return html`<div class="tagsum"><div class="small muted">${title}</div>${c.map(([l, k]) => html`<div class="bar-row"><span>${l}</span><span class="bar"><span style="width:${Math.round((k / n) * 100)}%"></span></span><span class="small muted">${k}</span></div>`)}</div>`;
    };
    return html`<div class="tagsums">${block("Longevity", "longevity")}${block("Sillage (how far it projects)", "sillage")}${block("Best seasons", "seasons", true)}${block("Day or night", "daytimes", true)}</div>`;
  }
  async function perfumeReviews(p, box, { focus = false } = {}) {
    const all = await api.listPerfumeReviews(p.id);
    const mine = all.find((r) => r.user_id === state.uid);
    const visible = all.filter((r) => !r.is_hidden);
    const others = all.filter((r) => r !== mine);
    let showAll = false;
    const opt = (kind, cur) => TAGS[kind].map(([v, l]) => html`<option value="${v}" ${cur === v ? raw("selected") : ""}>${l}</option>`);
    const checks = (kind, cur) => TAGS[kind].map(([v, l]) => html`<label class="chk"><input type="checkbox" name="${kind}" value="${v}" ${(cur || []).includes(v) ? raw("checked") : ""}> ${l}</label>`);
    const reviewLi = (r) => html`<li class="${r.is_hidden ? "is-hidden" : ""}"><div class="row between"><span><span class="stars" aria-label="${r.rating} out of 5 stars">${starsText(r.rating)}</span> <b>${r.author ? html`<a href="#/u/${r.author.id}">${r.author.display_name}</a>` : "Former member"}</b>${r.demo ? html` <span class="pill grey" title="Sample review that exists only in demo mode">Demo review</span>` : ""}${r.is_hidden ? html` <span class="pill warn">Hidden by admin</span>` : ""}</span><span class="small muted">${fmtDate(r.created_at)}</span></div>
        ${[r.longevity && tagLabel("longevity", r.longevity), r.sillage && tagLabel("sillage", r.sillage) + " sillage", ...(r.seasons || []).map((x) => tagLabel("seasons", x)), ...(r.daytimes || []).map((x) => tagLabel("daytimes", x))].filter(Boolean).length
          ? html`<div class="row" style="gap:6px;margin-top:4px">${[r.longevity && tagLabel("longevity", r.longevity), r.sillage && tagLabel("sillage", r.sillage) + " sillage", ...(r.seasons || []).map((x) => tagLabel("seasons", x)), ...(r.daytimes || []).map((x) => tagLabel("daytimes", x))].filter(Boolean).map((t) => html`<span class="note">${t}</span>`)}</div>` : ""}
        ${r.body ? html`<p style="margin:6px 0 0">${r.body}</p>` : ""}
        ${r.user_id !== state.uid ? html`<div class="row small" style="margin-top:6px;gap:6px"><button class="btn small ghost" data-help="${r.id}" data-on="${!r.voted}" aria-pressed="${!!r.voted}">${r.voted ? "✓ Helpful" : "Helpful"}${r.helpful_count ? ` (${r.helpful_count})` : ""}</button>
          <button class="btn small ghost" data-repr="${r.id}" data-author="${r.user_id || ""}">Report</button>
          ${state.profile?.is_admin ? html`<button class="btn small ghost" data-hider="${r.id}" data-h="${!r.is_hidden}">${r.is_hidden ? "Unhide" : "Hide"} <span class="pill gold">Admin</span></button>` : ""}</div>`
          : r.helpful_count ? html`<div class="small muted" style="margin-top:4px">${r.helpful_count} found this helpful</div>` : ""}</li>`;
    const draw = (editing) => {
      const listed = showAll ? others : others.slice(0, 8);
      box.innerHTML = val(html`<div class="card"><div class="row between"><h3 style="margin:0">Member reviews</h3>${p.rating_count ? html`<span class="rating-lg"><span class="stars">★</span> ${(+p.rating_avg).toFixed(1)} <span class="muted small">from ${p.rating_count} rating${p.rating_count === 1 ? "" : "s"}</span></span>` : ""}</div>
        ${visible.length ? tagSummary(visible) : html`<p class="muted">No reviews yet — be the first to say how it wears.</p>`}
        ${mine && !editing ? html`<hr class="soft"><div class="small muted">Your review</div><ul class="list">${reviewLi(mine)}</ul><div class="row"><button class="btn small secondary" id="prEdit">Edit</button><button class="btn small ghost" id="prDel">Delete</button></div>`
          : html`<hr class="soft"><form id="prForm"><h4 style="margin:0 0 6px">${mine ? "Edit your review" : "Rate this perfume"}</h4>
            <div class="star-input" role="radiogroup" aria-label="Your rating">${[5, 4, 3, 2, 1].map((n) => html`<input type="radio" name="prRating" id="pr${n}" value="${n}" ${mine?.rating === n ? raw("checked") : ""}><label for="pr${n}" title="${n} star${n > 1 ? "s" : ""}" aria-label="${n} star${n > 1 ? "s" : ""}">★</label>`)}</div>
            <div class="two field"><div><label for="prLon">Longevity</label><select id="prLon"><option value="">—</option>${opt("longevity", mine?.longevity)}</select></div>
              <div><label for="prSil">Sillage</label><select id="prSil"><option value="">—</option>${opt("sillage", mine?.sillage)}</select></div></div>
            <div class="field"><div class="small muted">Best for</div><div class="row" style="gap:10px">${checks("seasons", mine?.seasons)}${checks("daytimes", mine?.daytimes)}</div></div>
            <div class="field"><label for="prBody">Your thoughts <span class="muted">(optional)</span></label><textarea id="prBody" maxlength="1000" placeholder="How does it open, how does it dry down, who would love it?">${mine?.body || ""}</textarea></div>
            <div class="row"><button class="btn small" id="prSave">${mine ? "Save changes" : "Post review"}</button>${mine ? html`<button type="button" class="btn small ghost" id="prCancel">Cancel</button>` : ""}</div></form>`}
        ${others.length ? html`<hr class="soft"><ul class="list">${listed.map(reviewLi)}</ul>${!showAll && others.length > listed.length ? html`<button class="btn small ghost" id="prMore">Show all ${others.length} reviews</button>` : ""}` : ""}
        <p class="hint">Reviews are members' personal impressions. Report anything rude, off-topic or selling.</p></div>`);
      const b = (sel, fn) => { const el = $(sel, box); if (el) el.addEventListener("click", fn); };
      b("#prEdit", () => draw(true)); b("#prCancel", () => draw(false)); b("#prMore", () => { showAll = true; draw(editing); });
      b("#prDel", async () => { if (await confirmBox("Delete your review?", "Your stars and text will be removed.", "Delete")) run(null, async () => { await api.deletePerfumeReview(mine.id); toast("Review deleted."); route(); }); });
      const f = $("#prForm", box);
      if (f) f.addEventListener("submit", (e) => {
        e.preventDefault();
        const fd = new FormData(f), rating = fd.get("prRating");
        if (!rating) { toast("Pick a star rating.", "error"); return; }
        run($("#prSave", box), async () => {
          await api.savePerfumeReview({ perfumeId: p.id, rating, body: $("#prBody", box).value, longevity: $("#prLon", box).value, sillage: $("#prSil", box).value, seasons: fd.getAll("seasons"), daytimes: fd.getAll("daytimes") });
          toast(mine ? "Review updated." : "Thanks for your review!");
          if (/[?&]review=1/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search + location.hash.replace(/[?&]review=1/, ""));
          route();
        });
      });
      $$("[data-help]", box).forEach((x) => x.addEventListener("click", () => run(x, async () => { await api.voteHelpful(x.dataset.help, x.dataset.on === "true"); perfumeReviews(p, box); })));
      $$("[data-repr]", box).forEach((x) => x.addEventListener("click", () => reportDialog({ targetUserId: x.dataset.author || null, targetPerfumeReviewId: x.dataset.repr, what: "this review" })));
      $$("[data-hider]", box).forEach((x) => x.addEventListener("click", () => run(x, async () => { await api.setPerfumeReviewHidden(x.dataset.hider, x.dataset.h === "true"); route(); })));
    };
    // Coming from "Write a review": open the form (or your review, ready to edit) and bring it into view.
    draw(focus && !!mine);
    if (focus) setTimeout(() => { const f = $("#prForm", box); (f || box).scrollIntoView({ behavior: "smooth", block: "center" }); const first = $("[name=prRating]", box); if (first) first.focus({ preventScroll: true }); }, 60);
  }

  function notesDialog(p) {
    const join = (a) => (a || []).join(", ");
    openModal(html`<form class="dlg" id="nForm"><h3>Suggest details for ${p.name}</h3>
      <p class="muted small">Separate notes with commas. An admin checks every suggestion before it changes the catalog.</p>
      <div class="field"><label for="nFam">Scent family</label><select id="nFam"><option value="">Not sure</option>${window.SCENT_FAMILIES.map((f) => html`<option ${p.family === f ? raw("selected") : ""}>${f}</option>`)}</select></div>
      <div class="field"><label for="nTop">Top notes</label><input id="nTop" type="text" value="${join(p.notes_top)}"></div>
      <div class="field"><label for="nHeart">Heart notes</label><input id="nHeart" type="text" value="${join(p.notes_heart)}"></div>
      <div class="field"><label for="nBase">Base notes</label><input id="nBase" type="text" value="${join(p.notes_base)}"></div>
      <div class="field"><label for="nNose">Perfumer(s)</label><input id="nNose" type="text" value="${join(p.perfumers)}" placeholder="e.g. Francis Kurkdjian"></div>
      <div class="field"><label for="nWhy">Why? <span class="muted">(optional)</span></label><input id="nWhy" type="text" maxlength="500" placeholder="e.g. The brand's own description lists…"></div>
      <div class="dlg-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn" id="nSend">Send suggestion</button></div></form>`,
    (m) => $("#nForm", m).addEventListener("submit", (e) => {
      e.preventDefault();
      const split = (v) => v.split(",").map((x) => x.trim()).filter(Boolean);
      run($("#nSend", m), async () => {
        await api.suggestNotes({ perfumeId: p.id, family: $("#nFam", m).value, top: split($("#nTop", m).value), heart: split($("#nHeart", m).value), base: split($("#nBase", m).value), perfumers: split($("#nNose", m).value), comment: $("#nWhy", m).value });
        modal.close(); toast("Thanks! An admin will review your suggestion.");
      });
    }));
  }

  async function pageRequest(params) {
    const brands = await api.catalogBrands().catch(() => []);
    const CONCS = ["Eau de Parfum", "Eau de Toilette", "Parfum", "Extrait de Parfum", "Eau de Cologne", "Perfume Oil / Attar", "Other / not sure"];
    setView(html`<div class="page-head"><h1>Suggest a perfume</h1><p>Can't find it in the catalog? Suggest it — an admin checks every request so the catalog stays tidy.</p></div>
      <form class="card" id="reqForm">
        <div class="two"><div><label for="rb">Brand</label><input id="rb" type="text" required maxlength="80" list="brandList" autocomplete="off" value="${params.get("brand") || ""}">
          <datalist id="brandList">${brands.map((b) => html`<option value="${b}"></option>`)}</datalist></div>
        <div><label for="rn">Perfume name</label><input id="rn" type="text" required maxlength="120" autocomplete="off" value="${params.get("name") || ""}"></div></div>
        <div id="similar" class="field" aria-live="polite"></div>
        <div class="field"><label for="rc">Concentration</label><select id="rc">${CONCS.map((c) => html`<option>${c}</option>`)}</select></div>
        <p class="hint" id="tidy"></p>
        <p class="hint">An admin checks the details (like the release year) before it's added to the catalog.</p>
        <div class="field"><button class="btn" id="reqBtn">Send suggestion</button></div>
      </form>`);
    let last = null, seq = 0, timer = null;
    const lookup = async () => {
      const b = $("#rb").value.trim(), n = $("#rn").value.trim(), my = ++seq;
      if (!n) { $("#similar").innerHTML = ""; $("#tidy").innerHTML = ""; last = null; return; }
      let r; try { r = await api.perfumeLookup(b, n); } catch { return; }
      if (my !== seq || !$("#similar")) return;
      last = r;
      if (r.concentration && CONCS.includes(r.concentration)) $("#rc").value = r.concentration;
      const tidied = b && (r.brand !== b.replace(/\s+/g, " ") || r.name !== n.replace(/\s+/g, " "));
      $("#tidy").innerHTML = val(tidied ? html`It will be saved as <b>${r.brand}</b> · <b>${r.name}</b>${r.concentration ? ` · ${r.concentration}` : ""}.` : "");
      const sim = r.similar || [];
      $("#similar").innerHTML = val(sim.length ? html`<div class="notice"><b>Is it one of these?</b> Tap yours instead of suggesting it again.
        <ul class="dup-list">${sim.map((x) => html`<li>${x.status === "approved"
          ? html`<a href="#/perfume/${x.id}">${x.brand} · ${x.name}</a> <span class="muted small">${x.concentration || ""}</span>`
          : html`<span>${x.brand} · ${x.name}</span> <span class="muted small">${x.concentration || ""}</span> <span class="pill grey">Waiting for approval</span>`}</li>`)}</ul>
        <span class="small muted">Not there? Send your suggestion below.</span></div>` : "");
    };
    const soon = () => { clearTimeout(timer); timer = setTimeout(lookup, 300); };
    $("#rb").addEventListener("input", soon); $("#rn").addEventListener("input", soon); lookup();
    $("#reqForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#reqBtn"), async () => {
        const conc = $("#rc").value === "Other / not sure" ? "" : $("#rc").value;
        const close = await api.perfumeLookup($("#rb").value, $("#rn").value).then((r) => (r.similar || []).filter((x) => x.score >= 0.75)).catch(() => []);
        if (close.length && !(await confirmBox("Already in the catalog?", `It looks a lot like ${close.slice(0, 3).map((x) => `${x.brand} ${x.name}${x.concentration ? ` (${x.concentration})` : ""}`).join(", ")}. Send yours anyway?`, "Yes, it's different"))) return;
        const r = await api.requestPerfume({ brand: $("#rb").value, name: $("#rn").value, concentration: conc, year: null });
        if (r.result === "exists") { toast("That one is already in the catalog."); go(`/perfume/${r.id}`); }
        else if (r.result === "already_requested") { toast("Someone already suggested it — it's waiting for approval."); }
        else { toast("Thanks! It will appear once an admin approves it."); go("/collection"); }
      });
    });
  }

  // ---------- Merging duplicate perfumes (admin) ----------
  function mergeDialog(dup, keep, done) {
    const sameName = Util.normText(dup.name) === Util.normText(keep.name) && dup.name === keep.name;
    openModal(html`<form class="dlg" id="mgForm"><h3>Merge duplicate</h3>
      <p>Merge <b>${dup.brand} ${dup.name}</b>${dup.concentration ? ` (${dup.concentration})` : ""} into <b>${keep.brand} ${keep.name}</b>${keep.concentration ? ` (${keep.concentration})` : ""}?</p>
      <p class="muted small">Members' collections, wishlists, swaps and reviews move over. Missing notes, perfumers, photo and year are copied. Then the duplicate is deleted. This can't be undone.</p>
      ${sameName ? "" : html`<fieldset class="field"><legend>Name to keep</legend>
        <label class="switch"><input type="radio" name="mgName" value="keep" checked> ${keep.name}</label>
        <label class="switch"><input type="radio" name="mgName" value="dup"> ${dup.name}</label></fieldset>`}
      <div class="dlg-actions"><button type="button" class="btn secondary" data-close>Cancel</button><button class="btn" id="mgGo">Merge</button></div></form>`,
    (m) => $("#mgForm", m).addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#mgGo", m), async () => {
        const useDup = $("[name=mgName]:checked", m)?.value === "dup";
        const r = await api.mergePerfumes(dup.id, keep.id, useDup);
        modal.close();
        const moved = [[r.items, "collection item"], [r.wishlists, "wishlist entry"], [r.swaps, "swap item"], [r.reviews, "review"]].filter(([n]) => n).map(([n, w]) => `${n} ${w}${n === 1 ? "" : "s"}`);
        toast(`Merged.${moved.length ? " Moved " + moved.join(", ") + "." : ""}`);
        done && done();
      });
    }));
  }

  async function pageUser(id) {
    const p = await api.getProfile(id);
    if (!p) return setView(html`<div class="empty"><h3>Member not found</h3></div>`);
    const isMe = id === state.uid;
    const [items, wishes, reviews, stats, blocks, dist, area, fstat, posts] = await Promise.all([api.listItems({ ownerId: id }), api.listWishes({ userId: id }), api.listReviews({ revieweeId: id }), api.getStats([id]), isMe ? [] : api.listBlocks(), isMe ? {} : api.memberDistances([id]).catch(() => ({})), api.memberArea(id).catch(() => null),
      isMe ? "me" : api.friendStatus(id).catch(() => "none"), api.listPosts({ authorId: id, limit: 5 }).catch(() => [])]);
    const iBlocked = blocks.some((b) => b.blocked_id === id);
    const shown = isMe ? items : items.filter((i) => i.tradeable);
    const miles = dist[id];
    // Friends and swaps can cross borders (migration 025); swapping abroad shows a shipping-rules reminder.
    const otherCountry = !isMe && isAbroad(p);
    const canSwap = !p.is_banned && !iBlocked;
    const canFriend = !isMe && !p.is_banned && !iBlocked;
    const friendBtn = !canFriend ? "" : fstat === "friends" ? html`<button class="btn secondary" id="unfriend">✓ Friends</button>`
      : fstat === "sent" ? html`<button class="btn secondary" id="unfriend">Request sent · Cancel</button>`
      : fstat === "received" ? html`<button class="btn" id="addFriend">${ADD_FRIEND}<span>Accept friend request</span></button>`
      : html`<button class="btn secondary" id="addFriend">${ADD_FRIEND}<span>Add friend</span></button>`;
    setView(html`<div class="card"><div class="profile-top"><div class="profile-head">${avatar(p, "lg")}<div><h1>${p.display_name}${fstat === "friends" ? html` <span class="friend-tag">Friend</span>` : ""}</h1><div class="muted row" style="gap:8px">${place(p) || "Location not set"} ${distanceBadge(miles)}</div><div style="margin-top:6px">${trust(stats[id])}</div></div></div>
        ${iBlocked ? "" : areaMap(area, p.city)}</div>
        ${!iBlocked && miles != null && miles <= NEAR_MILES ? html`<div class="notice ok" style="margin-top:12px">${PIN} You're about ${distText(miles)} apart. When you propose a swap you can choose <b>Meet in person</b> instead of shipping.</div>` : ""}
        ${p.is_banned ? html`<div class="notice rose" style="margin-top:12px">This account has been suspended.</div>` : ""}
        ${otherCountry ? html`<div class="notice" style="margin-top:12px">${GLOBE} ${p.display_name} lives in ${Util.country(p.country_code).the}. You can be friends wherever you live. If you'd like to swap, remember that shipping perfume between countries has rules: you'll see a reminder when you propose.</div>` : ""}
        ${p.bio ? html`<p style="margin-top:14px">${p.bio}</p>` : ""}
        ${!iBlocked && availableText(items) ? html`<p class="small" style="margin-top:10px"><b>Available to swap:</b> ${availableText(items)}</p>` : ""}
        ${iBlocked ? html`<div class="notice" style="margin-top:12px">You blocked ${p.display_name}. You don't see each other's listings or wishlists, and neither of you can propose a swap. They aren't told.</div>` : ""}
        <div class="row" style="margin-top:12px">${isMe ? html`<a class="btn secondary" href="#/me">Edit profile</a>` : html`${canSwap && items.some((i) => i.tradeable) ? html`<a class="btn" href="#/propose/${id}">Propose a swap</a>` : ""}${canSwap ? html`<a class="btn secondary gift-btn" href="#/gift/${id}">${GIFT_ICON}<span>Give a gift</span></a>` : ""}${friendBtn}<button class="btn ghost" id="repUser">Report</button>${iBlocked ? html`<button class="btn ghost" id="unblockUser">Unblock</button>` : html`<button class="btn ghost" id="blockUser">Block</button>`}${state.profile?.is_admin && p.avatar_url ? html`<button class="btn ghost" id="clearAvatar">Remove profile photo <span class="pill gold">Admin</span></button>` : ""}`}</div></div>
      ${iBlocked ? "" : html`<h2>${isMe ? "Collection" : "Open to trade"}</h2>
      ${shown.length ? html`<div class="grid">${shown.map((i) => html`<div>${itemTile(i)}${isMe ? "" : html`<button class="btn small ghost" data-repitem="${i.id}" style="margin-top:4px">Report listing</button>`}</div>`)}</div>` : html`<p class="muted">Nothing listed for trade right now.</p>`}
      <h2>Wishlist</h2>
      ${wishes.length ? html`<div class="row">${wishes.map((w) => html`<a class="pill" href="#/perfume/${w.perfume.id}">${pTitle(w.perfume)}</a>`)}</div>` : html`<p class="muted">Empty.</p>`}
      ${posts.length ? html`<h2>Recent posts</h2><div class="post-list" id="posts">${posts.map((x) => postCard(x))}</div>` : ""}`}
      <h2>Reviews</h2>
      ${reviews.length ? html`<ul class="list card">${reviews.map((r) => html`<li><div class="row between"><span class="stars" aria-label="${r.rating} out of 5 stars">${starsText(r.rating)}</span><span class="small muted">${r.reviewer?.display_name || "Former member"} · ${fmtDate(r.created_at)}</span></div>${r.comment ? html`<p style="margin:4px 0 0">${r.comment}</p>` : ""}</li>`)}</ul>` : html`<p class="muted">No reviews yet. Reviews can only be left by swap partners after a completed swap.</p>`}`);
    const ru = $("#repUser"); if (ru) ru.addEventListener("click", () => reportDialog({ targetUserId: id, what: p.display_name }));
    if ($("#posts")) bindPosts($("#posts"));
    const af = $("#addFriend");
    if (af) af.addEventListener("click", () => run(af, async () => { const r = await api.sendFriendRequest(id); toast(r === "friends" ? `You and ${p.display_name} are now friends! 🎉` : "Friend request sent."); route(); refreshSwapDot(); }));
    const uf = $("#unfriend");
    if (uf) uf.addEventListener("click", async () => {
      if (fstat === "friends" && !(await confirmBox(`Remove ${p.display_name} as a friend?`, "You'll stop seeing each other's posts in your Feeds. They aren't told.", "Remove"))) return;
      run(uf, async () => { await api.removeFriend(id); route(); });
    });
    const ca = $("#clearAvatar");
    if (ca) ca.addEventListener("click", async () => { if (await confirmBox(`Remove ${p.display_name}'s profile photo?`, "Use this for photos that break the rules. They can upload a new one.", "Remove")) run(null, async () => { await api.adminClearAvatar(id); toast("Profile photo removed."); route(); }); });
    const bu = $("#blockUser");
    if (bu) bu.addEventListener("click", async () => {
      if (!(await confirmBox(`Block ${p.display_name}?`, "You won't see each other's listings or wishlists, and neither of you can propose a swap. Open proposals between you are withdrawn; swaps already accepted carry on so packages can arrive. They aren't told. You can unblock any time from Me.", "Block"))) return;
      run(null, async () => { await api.blockUser(id); toast(`${p.display_name} is blocked.`); route(); refreshSwapDot(); });
    });
    const ub = $("#unblockUser"); if (ub) ub.addEventListener("click", () => run(ub, async () => { await api.unblockUser(id); toast("Unblocked."); route(); }));
    $$("[data-repitem]").forEach((b) => b.addEventListener("click", () => reportDialog({ targetUserId: id, targetItemId: b.dataset.repitem, what: "this listing" })));
  }

  // { itemId: how many } from the "How many?" pickers in a proposal form.
  function pickedQty(fd) {
    const q = {};
    for (const [k, v] of fd.entries()) if (k.startsWith("qty-")) q[k.slice(4)] = Number(v) || 1;
    return q;
  }

  async function pagePropose(otherId, _params, gift = false) {
    if (otherId === state.uid) return go("/collection");
    const [other, theirs, mine, myW, theirW, address, stats, dist, myLoc] = await Promise.all([
      api.getProfile(otherId), api.listItems({ ownerId: otherId, tradeableOnly: true }), api.listItems({ ownerId: state.uid }),
      api.listWishes({ userId: state.uid }), api.listWishes({ userId: otherId }), api.getMyAddress(), api.getStats([otherId, state.uid]),
      api.memberDistances([otherId]).catch(() => ({})), api.getMyLocation().catch(() => null)]);
    const miles = dist[otherId], canMeet = miles != null && miles <= NEAR_MILES;
    if (!other) return setView(html`<div class="empty"><h3>Member not found</h3></div>`);
    if ((await api.listBlocks()).some((b) => b.blocked_id === otherId)) return setView(html`<div class="empty"><h3>You blocked ${other.display_name}</h3><p>Unblock them from their profile to swap again.</p><a class="btn secondary" href="#/u/${otherId}">Their profile</a></div>`);
    if (gift) return giftPage(other, mine, theirW, canMeet, miles, myLoc);
    const myT = mine.filter((i) => i.tradeable && !i.is_hidden);
    const wantSet = new Set(myW.map((w) => w.perfume_id)), theyWantSet = new Set(theirW.map((w) => w.perfume_id));
    const newbie = !stats[otherId]?.completed_swaps || !stats[state.uid]?.completed_swaps;
    setView(html`<div class="page-head"><div class="eyebrow">New proposal</div><h1>Swap with ${other.display_name}</h1><p>Pick what you'd like from them, and what you'll give. Tick <b>as many items as you like on each side</b> — several samples for one rare decant is perfectly fine. They can accept or decline.</p></div>
      ${newbie ? html`<div class="notice" style="margin-top:10px"><b>Tip for first swaps:</b> start with samples or decants before trading full bottles. It builds trust on both sides.</div>` : ""}
      <form id="pf">
        ${isAbroad(other) ? abroadNote(other, { tick: true }) : ""}
        <h2>How will you swap?</h2>
        <div class="method-pick" role="radiogroup" aria-label="How will you swap">
          <label class="method"><input type="radio" name="method" value="mail" checked><span><b>Ship by mail</b><span class="small muted">Addresses are shared once you both accept.</span></span></label>
          <label class="method ${canMeet ? "" : "off"}"><input type="radio" name="method" value="meetup" ${canMeet ? "" : raw("disabled")}><span><b>${PIN} Meet in person</b><span class="small muted">${canMeet ? `You're about ${distText(miles)} apart. No addresses shared — you agree on a public place.` : !myLoc ? html`Add your ${myCountry().postal} under <a href="#/me">Me</a> to see if you're within ${nearText()}.` : `Only for members ${nearText()} or less apart.`}</span></span></label>
        </div>
        <div id="addrNote">${!address ? html`<div class="notice rose" style="margin-top:12px">Shipping by mail needs your address. It stays private until both of you accept. <a href="#/me">Add it now</a></div>` : ""}</div>
        <div id="meetNote" hidden><div class="notice ok" style="margin-top:12px"><b>Meeting safely</b>${SAFETY_TIPS}</div></div>
        <h2>You'd receive</h2>
        ${theirs.length ? html`<div class="grid">${theirs.map((i) => itemTile(i, { select: "their", checked: wantSet.has(i.perfume_id) }))}</div>` : html`<p class="muted">They have nothing open to trade right now.</p>`}
        <h2>You'd give</h2>
        ${myT.length ? html`<div class="grid">${myT.map((i) => itemTile(i, { select: "mine", checked: theyWantSet.has(i.perfume_id) }))}</div>` : html`<div class="empty"><p>You have nothing marked “open to trade”.</p><a class="btn secondary" href="#/collection">Go to my collection</a></div>`}
        <div class="swap-summary" id="swapSum" aria-live="polite"></div>
        <div class="field" style="margin-top:20px"><label for="msg">A note for ${other.display_name} <span class="muted">(optional)</span></label><textarea id="msg" maxlength="600" placeholder="Hi! I'd love to try this. I'm offering a few samples for your decant since it's a rarer one…"></textarea></div>
        <div class="field"><button class="btn" id="sendProp" ${!theirs.length || !myT.length ? raw("disabled") : ""}>Send proposal</button></div>
      </form>`);
    bindSelectable(view);
    const method = () => (new FormData($("#pf")).get("method") || "mail");
    const refresh = () => {
      const fd = new FormData($("#pf")), q = pickedQty(fd), count = (ids) => ids.reduce((t, i) => t + (q[i] || 1), 0);
      const give = count(fd.getAll("mine")), get = count(fd.getAll("their")), meet = method() === "meetup";
      $("#swapSum").innerHTML = val(html`<span>You give <b>${give}</b> item${give === 1 ? "" : "s"}</span><span aria-hidden="true">⇄</span><span>You get <b>${get}</b> item${get === 1 ? "" : "s"}</span>
        ${give > 1 && get === 1 ? html`<span class="small muted">Several for one — great for a rarer or pricier perfume.</span>` : ""}`);
      $("#addrNote").hidden = meet; $("#meetNote").hidden = !meet;
      $("#sendProp").disabled = !theirs.length || !myT.length || !give || !get || (!meet && !address);
    };
    $$("#pf input, #pf select").forEach((i) => i.addEventListener("change", refresh));
    refresh();
    $("#pf").addEventListener("submit", (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      run($("#sendProp"), async () => {
        const id = await api.proposeSwap({ recipientId: otherId, myItemIds: fd.getAll("mine"), theirItemIds: fd.getAll("their"), message: $("#msg").value, method: method(), qty: pickedQty(fd) });
        api.notifySwap(id);
        toast("Proposal sent."); go(`/swap/${id}`);
      });
    });
  }

  // Give perfume with nothing asked back. Only the giver ships; only the receiver's address is shared.
  function giftPage(other, mine, theirW, canMeet, miles, myLoc) {
    const myT = mine.filter((i) => i.tradeable && !i.is_hidden);
    const theyWantSet = new Set(theirW.map((w) => w.perfume_id));
    setView(html`<div class="page-head"><div class="eyebrow">${GIFT_ICON} A gift</div><h1>Give a gift to ${other.display_name}</h1><p>Pick what you'd like to give. Nothing is asked in return. ${other.display_name} can accept or decline.</p></div>
      <form id="pf">
        ${isAbroad(other) ? abroadNote(other, { tick: true }) : ""}
        <h2>How will you give it?</h2>
        <div class="method-pick" role="radiogroup" aria-label="How will you give it">
          <label class="method"><input type="radio" name="method" value="mail" checked><span><b>Ship by mail</b><span class="small muted">If they accept, you'll see their address. They won't see yours.</span></span></label>
          <label class="method ${canMeet ? "" : "off"}"><input type="radio" name="method" value="meetup" ${canMeet ? "" : raw("disabled")}><span><b>${PIN} Meet in person</b><span class="small muted">${canMeet ? `You're about ${distText(miles)} apart. No addresses shared — you agree on a public place.` : !myLoc ? html`Add your ${myCountry().postal} under <a href="#/me">Me</a> to see if you're within ${nearText()}.` : `Only for members ${nearText()} or less apart.`}</span></span></label>
        </div>
        <div id="meetNote" hidden><div class="notice ok" style="margin-top:12px"><b>Meeting safely</b>${SAFETY_TIPS}</div></div>
        <h2>You'd give</h2>
        ${myT.length ? html`<div class="grid">${myT.map((i) => itemTile(i, { select: "mine", checked: theyWantSet.has(i.perfume_id) }))}</div>` : html`<div class="empty"><p>You have nothing marked “open to trade”. Mark a perfume as open to trade to give it.</p><a class="btn secondary" href="#/collection">Go to my collection</a></div>`}
        <div class="swap-summary" id="swapSum" aria-live="polite"></div>
        <div class="field" style="margin-top:20px"><label for="msg">A note for ${other.display_name} <span class="muted">(optional)</span></label><textarea id="msg" maxlength="600" placeholder="I think you'll love this one, enjoy!"></textarea></div>
        <div class="field"><button class="btn" id="sendProp" disabled>Offer gift</button></div>
      </form>`);
    bindSelectable(view);
    const method = () => (new FormData($("#pf")).get("method") || "mail");
    const refresh = () => {
      const fd = new FormData($("#pf")), q = pickedQty(fd), give = fd.getAll("mine").reduce((t, i) => t + (q[i] || 1), 0);
      $("#swapSum").innerHTML = val(html`<span>You give <b>${give}</b> item${give === 1 ? "" : "s"}</span><span aria-hidden="true">${GIFT_ICON}</span><span>Nothing asked in return</span>`);
      $("#meetNote").hidden = method() !== "meetup";
      $("#sendProp").disabled = !give;
    };
    $$("#pf input, #pf select").forEach((i) => i.addEventListener("change", refresh));
    refresh();
    $("#pf").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#sendProp"), async () => {
        const fd = new FormData(e.target);
        const id = await api.offerGift({ recipientId: other.id, myItemIds: fd.getAll("mine"), message: $("#msg").value, method: method(), qty: pickedQty(fd) });
        api.notifySwap(id);
        toast("Gift offered. How lovely!"); go(`/swap/${id}`);
      });
    });
  }

  // Ask someone for one of their open-to-trade perfumes as a gift (migration 035).
  // Separate from a swap (nothing is offered back) and from a match (a match is only a suggestion).
  async function pageAskGift(itemId) {
    const item = await api.getItem(itemId).catch(() => null);
    if (!item || !item.owner) return setView(html`<div class="empty"><h3>This perfume isn't available</h3><p>It may have been swapped or taken off the list.</p><a class="btn secondary" href="#/">Back to my matches</a></div>`);
    if (item.owner.id === state.uid) return go("/collection");
    const other = item.owner;
    const [address, dist, myLoc, reqs] = await Promise.all([api.getMyAddress(), api.memberDistances([other.id]).catch(() => ({})), api.getMyLocation().catch(() => null), api.listGiftRequests().catch(() => [])]);
    const miles = dist[other.id], canMeet = miles != null && miles <= NEAR_MILES;
    const already = reqs.find((r) => r.requester_id === state.uid && r.item_id === item.id && r.status === "waiting");
    const waiting = reqs.filter((r) => r.requester_id === state.uid && r.status === "waiting").length;
    const max = Math.max(1, item.quantity ?? 1);
    setView(html`${backLink()}<div class="page-head"><div class="eyebrow">${GIFT_ICON} Gift request</div><h1>Ask ${other.display_name} for a gift</h1>
        <p>You're asking ${other.display_name} to give you this, with <b>nothing offered back</b>. It's completely up to them. Want to offer something in return instead? <a href="#/propose/${other.id}">Propose a swap</a>.</p></div>
      ${already ? html`<div class="notice">You already asked for this one. <a href="#/swaps">See your requests</a></div>` : ""}
      <form id="af" class="narrow">
        ${isAbroad(other) ? abroadNote(other, { tick: true }) : ""}
        <div class="grid" style="max-width:260px">${itemTile(item)}</div>
        ${max > 1 ? html`<div class="field" style="max-width:220px"><label for="askQty">How many?</label><select id="askQty">${Array.from({ length: Math.min(max, 5) }, (_, k) => html`<option value="${k + 1}">${k + 1}</option>`)}</select></div>` : ""}
        <h2>How would you get it?</h2>
        <div class="method-pick" role="radiogroup" aria-label="How would you get it">
          <label class="method"><input type="radio" name="method" value="mail" checked><span><b>By mail</b><span class="small muted">If they say yes, they see your address. You don't see theirs.</span></span></label>
          <label class="method ${canMeet ? "" : "off"}"><input type="radio" name="method" value="meetup" ${canMeet ? "" : raw("disabled")}><span><b>${PIN} Meet in person</b><span class="small muted">${canMeet ? `You're about ${distText(miles)} apart. No addresses shared — you agree on a public place.` : !myLoc ? html`Add your ${myCountry().postal} under <a href="#/me">Me</a> to see if you're within ${nearText()}.` : `Only for members ${nearText()} or less apart.`}</span></span></label>
        </div>
        <div id="addrNote">${!address ? html`<div class="notice rose" style="margin-top:12px">Asking by mail needs your address. It stays private, and they only see it if they say yes. <a href="#/me">Add it now</a></div>` : ""}</div>
        <div class="field" style="margin-top:20px"><label for="msg">A note for ${other.display_name} <span class="muted">(optional, but it helps)</span></label><textarea id="msg" maxlength="600" placeholder="Hi! I've wanted to try this for ages. Would you spare a little? Happy to pay it forward to someone else."></textarea></div>
        <p class="small muted">If they say no, you won't get a notification: your request just shows “Not this time”. You can have up to 3 requests waiting at once${waiting ? html` (you have ${waiting} now)` : ""}.</p>
        <div class="field"><button class="btn" id="sendAsk" ${already ? raw("disabled") : ""}>${GIFT_ICON}<span>Ask as a gift</span></button></div>
      </form>`);
    const method = () => (new FormData($("#af")).get("method") || "mail");
    const refresh = () => { const meet = method() === "meetup"; $("#addrNote").hidden = meet; $("#sendAsk").disabled = !!already || (!meet && !address); };
    $$("#af input").forEach((i) => i.addEventListener("change", refresh)); refresh();
    $("#af").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#sendAsk"), async () => {
        await api.requestGift({ itemId: item.id, qty: Number($("#askQty")?.value || 1), message: $("#msg").value, method: method() });
        toast(`Asked ${other.display_name}. You'll hear if they say yes.`); go("/swaps");
      });
    });
  }

  // One gift request, as a row on the Swaps page: for the owner (answer it) or the asker (status).
  function giftRequestRow(r) {
    const forMe = r.owner_id === state.uid, other = forMe ? r.requester : r.owner, name = other?.display_name || "Former member";
    const what = html`<b>${r.perfume?.name || "A perfume"}</b> <span class="muted">${r.perfume?.brand || ""} · ${r.quantity > 1 ? `${r.quantity} × ` : ""}${SIZE_LABEL[r.size] || r.size}${r.volume_ml ? ` ${+r.volume_ml} ml` : ""}</span>`;
    const state_ = r.status === "accepted" ? html`<a class="pill ok" href="#/swap/${r.swap_id}">${forMe ? "You said yes · open the gift" : "Yes! · open the gift"}</a>`
      : r.status === "declined" ? html`<span class="pill grey">${forMe ? "You said no" : "Not this time"}</span>`
      : r.status === "withdrawn" ? html`<span class="pill grey">Withdrawn</span>`
      : forMe ? html`<span class="pill rose">Waiting for you</span>` : html`<span class="pill gold">Waiting for ${name}</span>`;
    return html`<li class="gift-req"><div class="row" style="align-items:flex-start;gap:12px">${avatar(other)}<div class="grow">
        <div class="title">${forMe ? html`<a href="#/u/${other?.id}">${name}</a> is asking you for a gift` : html`You asked <a href="#/u/${other?.id}">${name}</a> for a gift`}</div>
        <div class="small">${GIFT_ICON} ${what}${r.method === "meetup" ? html` · <span class="muted">${PIN} meet in person</span>` : ""}</div>
        ${r.message ? html`<p class="small" style="margin:6px 0 0;font-style:italic">“${r.message}”</p>` : ""}
        <div class="row" style="margin-top:8px;gap:8px">${state_}
          ${r.status === "waiting" && forMe ? html`<button class="btn small" data-give="${r.id}">${GIFT_ICON}<span>Give it</span></button><button class="btn small ghost" data-nogive="${r.id}">Not this time</button><a class="btn small ghost" href="#/u/${other?.id}">Their profile</a>` : ""}
          ${r.status === "waiting" && !forMe ? html`<button class="btn small ghost" data-withdraw="${r.id}">Withdraw</button>` : ""}</div>
      </div></div></li>`;
  }
  function bindGiftRequestRows(reqs) {
    $$("[data-give]").forEach((b) => b.addEventListener("click", () => run(b, async () => {
      const r = reqs.find((x) => String(x.id) === b.dataset.give);
      if (!(await confirmBox(`Give ${r?.perfume?.name || "this"} to ${r?.requester?.display_name || "them"}?`, r?.method === "meetup" ? "You'll plan where to meet. No addresses are shared." : "You'll see their address and ship it. They won't see yours. Nothing is asked in return.", "Give it"))) return;
      const swapId = await api.acceptGiftRequest(b.dataset.give);
      toast("How lovely! They'll hear the good news."); refreshSwapDot(); go(`/swap/${swapId}`);
    })));
    $$("[data-nogive]").forEach((b) => b.addEventListener("click", () => run(b, async () => {
      await api.declineGiftRequest(b.dataset.nogive); toast("Okay. They aren't notified."); refreshSwapDot(); route();
    })));
    $$("[data-withdraw]").forEach((b) => b.addEventListener("click", () => run(b, async () => {
      await api.withdrawGiftRequest(b.dataset.withdraw); toast("Request withdrawn."); route();
    })));
  }

  async function pageSwaps() {
    const [swaps, reviewed, reqs] = await Promise.all([api.listMySwaps(), myReviewedSet(), api.listGiftRequests().catch(() => [])]);
    const rows = swaps.map((s) => ({ s, info: swapInfo(s, reviewed.has(s.id)) }));
    const reqForMe = reqs.filter((r) => r.owner_id === state.uid && r.status === "waiting");
    const myReqs = reqs.filter((r) => r.requester_id === state.uid && (r.status === "waiting" || Date.now() - new Date(r.answered_at || r.created_at) < 30 * 864e5));
    const needs = rows.filter((r) => r.info.needsMe);
    const going = rows.filter((r) => !r.info.needsMe && ["proposed", "accepted"].includes(r.s.status));
    const past = rows.filter((r) => !r.info.needsMe && !["proposed", "accepted"].includes(r.s.status));
    const row = ({ s, info }) => html`<li><a class="swap-row" href="#/swap/${s.id}">${avatar(info.other)}<div class="grow">
        <div class="title">${info.name}</div>
        <div class="small muted ellipsis">${info.gift ? html`${GIFT_ICON} Gift ${info.iAmP ? "to them" : "for you"}: ${(info.iAmP ? info.give : info.get).map((x) => x.perfume?.name).join(", ")}` : html`Get ${info.get.map((x) => x.perfume?.name).join(", ")} · give ${info.give.map((x) => x.perfume?.name).join(", ")}`}</div></div>
        <span class="pill ${info.tone}">${info.label}</span></a></li>`;
    const section = (title, list) => list.length ? html`<h2>${title}</h2><ul class="list card">${list.map(row)}</ul>` : "";
    setView(html`${swapsTabs("swaps")}<div class="page-head"><h1>My swaps</h1><p>Proposals, packages on the way, and swaps waiting for a review.</p></div>
      ${reqForMe.length ? html`<h2>${GIFT_ICON} Gift requests for you</h2><p class="small muted">Members asking for one of your perfumes, with nothing offered back. Say yes only if you'd like to.</p><ul class="list card">${reqForMe.map(giftRequestRow)}</ul>` : ""}
      ${swaps.length ? html`${section("Needs you", needs)}${section("In progress", going)}`
        : !reqs.length ? html`<div class="empty"><h3>No swaps yet</h3><p>Nothing needs you right now. Find someone in your matches to propose a swap, give a gift or ask for one.</p><a class="btn" href="#/">See my matches</a></div>` : ""}
      ${myReqs.length ? html`<h2>${GIFT_ICON} Gifts you asked for</h2><ul class="list card">${myReqs.map(giftRequestRow)}</ul>` : ""}
      ${swaps.length ? section("Past", past) : ""}`);
    bindGiftRequestRows(reqs);
  }

  async function pageSwap(id) {
    let s;
    try { s = await api.getSwap(id); } catch (e) { return setView(html`<div class="empty"><h3>Swap not found</h3></div>`); }
    const [reviews, addr, stats] = await Promise.all([api.listReviews({ swapId: s.id }), api.getPartnerAddress(s.id), api.getStats([s.proposer_id, s.recipient_id])]);
    const myReview = reviews.find((r) => r.reviewer_id === state.uid), theirReview = reviews.find((r) => r.reviewer_id !== state.uid);
    const info = swapInfo(s, !!myReview);
    const o = info.other, on = info.name;
    const accepted = ["accepted", "completed"].includes(s.status);
    const st = (done, now, t, d) => html`<li class="${done ? "done" : now ? "now" : ""}"><span class="mark">${done ? raw("&#10003;") : ""}</span><div><div class="t">${t}</div>${d ? html`<div class="d">${d}</div>` : ""}</div></li>`;
    const bothShipped = info.my.shipped && info.their.shipped, bothReceived = info.my.received && info.their.received;
    const closed = ["declined", "cancelled"].includes(s.status);
    const itemsList = (list) => html`<ul class="list">${list.map((x) => html`<li class="row" style="gap:12px;flex-wrap:nowrap"><div style="width:34px;height:48px;flex:none">${bottleSvg(x.perfume, x.size)}</div><div><div class="brand">${x.perfume?.brand}</div><b class="pname" style="font-size:1.05rem">${x.perfume?.name}</b><div class="meta">${(x.quantity ?? 1) > 1 ? html`<b>${x.quantity} ×</b> ` : ""}${SIZE_LABEL[x.size]}${x.volume_ml ? " · " + +x.volume_ml + " ml" : ""}</div></div></li>`)}</ul>`;

    const meet = s.method === "meetup", gift = info.gift;
    const bothMet = info.my.received && info.their.received;
    let action = "";
    if (s.status === "proposed" && !info.iAmP && gift) action = html`<div class="row"><button class="btn" id="accept">Accept gift</button><button class="btn secondary" id="decline">No, thank you</button></div><p class="hint">${meet ? "This is a meet-up: no addresses are shared. Once you accept, you'll agree on a public place and time below." : `When you accept, ${on} sees your shipping address so they can send it. You don't send anything back.`}</p>`;
    else if (s.status === "proposed" && !info.iAmP) action = html`<div class="row"><button class="btn" id="accept">Accept swap</button><button class="btn secondary" id="decline">Decline</button></div><p class="hint">${meet ? "This is a meet-up: no addresses are shared. Once you accept, you'll agree on a public place and time below." : "When you accept, you'll both see each other's shipping address."}</p>`;
    else if (s.status === "proposed") action = html`<button class="btn secondary" id="cancel">${gift ? "Withdraw gift" : "Withdraw proposal"}</button>`;
    else if (s.status === "accepted" && meet) {
      action = !info.my.received ? html`<div class="row"><button class="btn" id="met">We met up and swapped</button></div><p class="hint">Tap this after you've met and exchanged. When you've both confirmed, the swap is complete.</p>` : "";
    }
    else if (s.status === "accepted" && gift) {
      action = info.iAmP
        ? (!info.my.shipped ? html`<div class="row"><button class="btn" id="ship">I've shipped the gift</button></div><p class="hint">Perfume is flammable: ship by ground only, cushion glass well, and seal the atomizer.</p>` : "")
        : (info.their.shipped && !info.my.received ? html`<div class="row"><button class="btn" id="recv">My gift arrived</button></div>` : "");
    }
    else if (s.status === "accepted") {
      action = html`<div class="row">${!info.my.shipped ? html`<button class="btn" id="ship">I've shipped my package</button>` : ""}
        ${info.their.shipped && !info.my.received ? html`<button class="btn" id="recv">Their package arrived</button>` : ""}</div>
        ${!info.my.shipped ? html`<p class="hint">Perfume is flammable: ship by ground only, cushion glass well, and seal the atomizer. <a href="#/decanting">Packing tips${hasSupplyLinks() ? " and supplies" : ""}</a>${o && !isAbroad(o) ? html`<br>Buy postage online: ${postageLinks(myCC())}` : ""}</p>` : ""}`;
    }
    setView(html`<a href="#/swaps" class="btn ghost small">&larr; All swaps</a>
      <div class="page-head" style="margin-top:8px"><div class="eyebrow">${gift ? "Gift offered" : "Swap started"} ${fmtDate(s.created_at)}</div><h1>With ${o ? html`<a href="#/u/${o.id}" style="color:inherit">${on}</a>` : on}</h1><div class="row">${trust(stats[o?.id])} <span class="pill ${info.tone}">${info.label}</span>${gift ? html`<span class="pill rose gift-pill">${GIFT_ICON}Gift</span>` : ""}${meet ? html`<span class="pill ok near">${PIN}Meeting in person</span>` : html`<span class="pill grey">By mail</span>`}</div></div>
      ${o && isAbroad(o) && !meet && !closed && s.status !== "completed" ? abroadNote(o) : ""}
      <div class="stack">
        ${s.message ? html`<div class="card"><div class="small muted">${info.iAmP ? "Your note" : `${on}'s note`}</div><p style="margin:4px 0 0">“${s.message}”</p></div>` : ""}
        ${gift ? html`<div class="card"><h3>${GIFT_ICON} ${info.iAmP ? `Your gift to ${on}` : `Your gift from ${on}`} <span class="pill">${s.items.length}</span></h3>${itemsList(s.items)}<p class="hint">${info.iAmP ? "Nothing is asked in return." : "Nothing to send back. Just enjoy it!"}</p>
          ${!meet && !closed && s.status !== "completed" ? html`<div class="notice label-tip" style="margin-top:10px">${info.iAmP
            ? (s.label_path ? html`<b>${on} sent a prepaid shipping label.</b> Print it, stick it on the package and drop it off where the label says (it's for ground shipping). If the carrier asks for a perfume or "Limited Quantity" mark on the box, add it. <div style="margin-top:8px"><button class="btn small" id="labelOpen">Download shipping label</button></div>`
              : html`<b>About shipping:</b> ${on} may cover it with a <b>prepaid shipping label</b>. If they add one, it appears here for you to print. Never accept money or payment apps on Swapfume.`)
            : s.label_path ? html`<b>Prepaid label added ✓</b> ${on} will print it and use it to ship your gift. <div class="row" style="margin-top:8px"><button class="btn small secondary" id="labelOpen">View label</button>${s.status === "accepted" && !info.their.shipped ? html`<button class="btn small ghost" id="labelRemove">Remove</button>` : ""}</div>`
            : s.status === "accepted" && !info.their.shipped && o && isAbroad(o) ? html`<b>About shipping:</b> ${on} is in another country. Most carriers won't take perfume across borders, so a prepaid label usually isn't possible here. Never send money: Swapfume is always money-free.`
            : s.status === "accepted" && !info.their.shipped ? html`<b>Want to cover shipping?</b> Buy a <b>prepaid shipping label</b> from the post office or a label site and add it here. ${on} just prints it and drops off the package. Never send money: Swapfume is always money-free.
              ${labelHelp(myCC(), on)}
              <div style="margin-top:8px"><label class="btn small secondary">Add a prepaid shipping label<input type="file" id="labelFile" accept="application/pdf,image/jpeg,image/png" class="visually-hidden"></label></div>
              <p class="hint" style="margin:6px 0 0">PDF, JPG or PNG, up to 5 MB. Only you and ${on} can see it.</p>`
            : html`<b>Want to say thank you?</b> Once you accept, you can add a <b>prepaid shipping label</b> here so ${on} doesn't pay for shipping.`}</div>` : ""}</div>`
          : html`<div class="card"><div class="match-sides">
          <div><h3>You receive <span class="pill">${info.get.length}</span></h3>${itemsList(info.get)}</div><div><h3>You give <span class="pill">${info.give.length}</span></h3>${itemsList(info.give)}</div></div></div>`}
        ${closed ? html`<div class="notice">${s.status === "declined" ? (gift ? "This gift was declined." : "This proposal was declined.") : (gift ? "This gift was withdrawn." : "This proposal was withdrawn.")}</div>` : gift && !meet ? html`
        <div class="card"><h3>Progress</h3><ol class="steps">
          ${st(true, false, "Gift offered", `${info.iAmP ? "You" : on} offered this gift`)}
          ${st(accepted, s.status === "proposed", "Accepted", accepted ? (info.iAmP ? `You can now see ${on}'s address` : `${on} can now see your address`) : `Waiting for ${info.iAmP ? on : "you"}`)}
          ${st(!!s.proposer_shipped_at, accepted && !s.proposer_shipped_at, "Shipped", s.proposer_shipped_at ? fmtDate(s.proposer_shipped_at) : "")}
          ${st(!!s.recipient_received_at, !!s.proposer_shipped_at && !s.recipient_received_at, "Arrived", s.recipient_received_at ? fmtDate(s.recipient_received_at) : "")}
          ${st(!!(myReview && theirReview), s.status === "completed", "Reviewed", s.status === "completed" ? `You: ${myReview ? "done" : "not yet"} · ${on}: ${theirReview ? "done" : "not yet"}` : "")}
        </ol>${action}</div>` : meet ? html`
        <div class="card"><h3>Progress</h3><ol class="steps">
          ${st(true, false, "Proposed", `${info.iAmP ? "You" : on} proposed meeting in person`)}
          ${st(accepted, s.status === "proposed", "Accepted", accepted ? "Agree on a public place and time below" : `Waiting for ${info.iAmP ? on : "you"}`)}
          ${st(bothMet, accepted && !bothMet, "Met up and swapped", accepted ? `You: ${info.my.received ? "confirmed " + fmtDate(info.my.received) : "not yet"} · ${on}: ${info.their.received ? "confirmed" : "not yet"}` : "")}
          ${st(!!(myReview && theirReview), s.status === "completed", "Reviewed", s.status === "completed" ? `You: ${myReview ? "done" : "not yet"} · ${on}: ${theirReview ? "done" : "not yet"}` : "")}
        </ol>${action}</div>
        ${s.status === "accepted" ? html`<form class="card" id="planForm"><h3>${PIN} Where and when to meet</h3>
          ${s.meet_plan ? html`<div class="meet-plan">${s.meet_plan}</div><p class="small muted">Last updated by ${s.meet_plan_by === state.uid ? "you" : on} · ${fmtDate(s.meet_plan_at)}</p>` : html`<p class="muted small">Nothing agreed yet. Suggest a busy public place, a day and a time — ${on} can change it.</p>`}
          <div class="field"><label for="planIn">${s.meet_plan ? "Change the plan" : "Suggest a plan"}</label><input id="planIn" type="text" maxlength="300" value="${s.meet_plan || ""}" placeholder="e.g. Saturday 2 pm, café at the public library on Main St"></div>
          <div class="row"><button class="btn small" id="planSave">Save plan</button></div></form>` : ""}
        ${s.status !== "completed" ? html`<div class="card"><h3>Meeting safely</h3>${SAFETY_TIPS}</div>` : ""}` : html`
        <div class="card"><h3>Progress</h3><ol class="steps">
          ${st(true, false, "Proposed", `${info.iAmP ? "You" : on} proposed this swap`)}
          ${st(accepted, s.status === "proposed", "Accepted", accepted ? "Addresses are now visible to both of you" : `Waiting for ${info.iAmP ? on : "you"}`)}
          ${st(bothShipped, accepted && !bothShipped, "Both packages shipped", accepted ? `You: ${info.my.shipped ? "shipped " + fmtDate(info.my.shipped) : "not yet"} · ${on}: ${info.their.shipped ? "shipped " + fmtDate(info.their.shipped) : "not yet"}` : "")}
          ${st(bothReceived, bothShipped && !bothReceived, "Both packages arrived", accepted ? `You: ${info.my.received ? "received" : "not yet"} · ${on}: ${info.their.received ? "received" : "not yet"}` : "")}
          ${st(!!(myReview && theirReview), s.status === "completed", "Reviewed", s.status === "completed" ? `You: ${myReview ? "done" : "not yet"} · ${on}: ${theirReview ? "done" : "not yet"}` : "")}
        </ol>${action}</div>`}
        ${accepted && o && !meet && (!gift || info.iAmP) ? html`<div class="card"><h3>Ship to</h3>${addr ? html`<div class="address">${addr.full_name}\n${addr.address}</div>` : html`<p class="muted">${on} hasn't added an address yet.</p>`}<p class="hint">Only the two of you can see each other's address, and only for accepted swaps.</p></div>` : ""}
        ${s.status === "completed" ? html`<div class="card"><h3>${myReview ? "Your review" : o ? `How was swapping with ${on}?` : "Review"}</h3>
          ${myReview ? html`<p><span class="stars">${starsText(myReview.rating)}</span> ${myReview.comment}</p>` : !o ? html`<p class="muted">${on} has left Swapfume, so this swap can't be reviewed.</p>` : html`<form id="revForm">
            <div class="star-input" role="radiogroup" aria-label="Rating">${[5, 4, 3, 2, 1].map((n) => html`<input type="radio" name="rating" id="r${n}" value="${n}" ${n === 5 ? raw("required") : ""}><label for="r${n}" title="${n} star${n > 1 ? "s" : ""}" aria-label="${n} star${n > 1 ? "s" : ""}">★</label>`)}</div>
            <div class="field"><label for="rc">Comment <span class="muted">(optional)</span></label><textarea id="rc" maxlength="600" placeholder="Packing, speed, generosity…"></textarea></div>
            <button class="btn" id="revBtn">Post review</button></form>`}
          ${theirReview ? html`<hr class="soft"><div class="small muted">${on}'s review of you</div><p><span class="stars">${starsText(theirReview.rating)}</span> ${theirReview.comment}</p>` : ""}
          <p class="hint">Tip: update your collection — mark what you gave away, add what you received.</p></div>` : ""}
        <div id="shipHost"></div>
        ${o ? html`<div class="card"><h3>${CHAT_ICON} Messages with ${on}</h3><div id="swapChat"><div class="spinner"></div></div></div>` : ""}
        <div><button class="btn ghost small" id="repSwap">Report a problem with this swap</button></div>
      </div>`);
    if (o && $("#swapChat")) api.swapThread(s.id).then((tid) => mountChat($("#swapChat"), tid)).catch((e) => { const h = $("#swapChat"); if (h) h.innerHTML = val(html`<p class="muted small">${e.message}</p>`); });
    const bind = (sel, fn) => { const b = $(sel); if (b) b.addEventListener("click", () => run(b, fn)); };
    bind("#accept", async () => { await api.respondSwap(s.id, true); toast(meet ? "Accepted! Now agree where and when to meet." : gift ? `Accepted! ${on} can now ship it to you.` : "Accepted! You can now see their address."); route(); refreshSwapDot(); });
    bind("#met", async () => { if (await confirmBox("Did you meet up and swap?", "Confirm only after you've exchanged the perfumes. When you've both confirmed, the swap is complete and you can review each other.", "Yes, we swapped")) { await api.markMet(s.id); toast("Lovely — enjoy your new scents!"); route(); refreshSwapDot(); } });
    const pf = $("#planForm");
    if (pf) pf.addEventListener("submit", (e) => { e.preventDefault(); run($("#planSave"), async () => { await api.setMeetPlan(s.id, $("#planIn").value); toast("Meeting plan saved."); route(); }); });
    const lf = $("#labelFile");
    if (lf) lf.addEventListener("change", () => { const f = lf.files[0]; if (f) run(null, async () => { await api.addGiftLabel(s.id, f); toast(`Label added. ${on} can now print it.`); route(); }); });
    const lo = $("#labelOpen");
    if (lo) lo.addEventListener("click", () => run(lo, async () => { const url = await api.giftLabelUrl(s.label_path); const a = document.createElement("a"); a.href = url; a.target = "_blank"; a.rel = "noopener"; a.download = "swapfume-shipping-label"; document.body.appendChild(a); a.click(); a.remove(); }));
    const lr = $("#labelRemove");
    if (lr) lr.addEventListener("click", () => run(lr, async () => { await api.removeGiftLabel(s.id, s.label_path); toast("Label removed."); route(); }));
    bind("#decline", async () => { if (await confirmBox(gift ? "Decline this gift?" : "Decline this swap?", `${on} will see that you declined.`, "Decline")) { await api.respondSwap(s.id, false); route(); refreshSwapDot(); } });
    bind("#cancel", async () => { if (await confirmBox("Withdraw your proposal?", "You can always propose again later.", "Withdraw")) { await api.cancelSwap(s.id); route(); } });
    bind("#ship", async () => { await api.markShipped(s.id); toast("Marked as shipped. Add a tracking number below if you have one."); route(); refreshSwapDot(); });
    if (!meet && ["accepted", "completed"].includes(s.status)) mountShipping(s, info, on).catch(() => {});
    bind("#recv", async () => { await api.markReceived(s.id); toast("Lovely — enjoy!"); route(); refreshSwapDot(); });
    bind("#repSwap", async () => reportDialog({ targetUserId: o?.id, what: `your swap with ${on}` }));
    const rf = $("#revForm");
    if (rf) rf.addEventListener("submit", (e) => {
      e.preventDefault();
      const rating = new FormData(rf).get("rating");
      if (!rating) { toast("Pick a star rating.", "error"); return; }
      run($("#revBtn"), async () => { await api.leaveReview({ swapId: s.id, revieweeId: o.id, rating, comment: $("#rc").value }); toast("Thanks for your review!"); route(); refreshSwapDot(); });
    });
  }

  async function pageMe() {
    const p = state.profile, [addr, blocks, loc, myArea] = await Promise.all([api.getMyAddress(), api.listBlocks(), api.getMyLocation().catch(() => null), api.memberArea(state.uid).catch(() => null)]);
    const C = myCountry();
    setView(html`<div class="page-head"><div class="row between" style="align-items:center;flex-wrap:nowrap;gap:12px"><h1 style="margin:0">My profile</h1><button class="btn secondary small" data-signout>Sign out</button></div>
      <p class="small muted" style="margin:4px 0 6px">Signed in as <b>${p.display_name}</b></p><p>Your name, city and bio are visible to members. Your address is private.</p></div>
      <form class="card" id="profForm"><h3>Public profile</h3>
        <div class="field avatar-edit">${avatar(p, "xl")}<div class="grow"><div class="label">Profile photo <span class="muted">(optional)</span></div>
          <div class="row" style="gap:8px;margin-top:6px"><label class="btn small secondary avatar-upload">${CAMERA}<span>${p.avatar_url ? "Change photo" : "Add a photo"}</span><input type="file" id="avFile" accept="image/*" class="visually-hidden"></label>
          ${p.avatar_url ? html`<button type="button" class="btn small ghost" id="avRemove">Remove</button>` : ""}</div>
          <p class="hint" style="margin-top:6px">Shown next to your name. A friendly face or your favourite bottle — no addresses or other people.</p></div></div>
        <div class="field"><label for="pn">Display name</label><input id="pn" type="text" required maxlength="40" value="${p.display_name}"></div>
        <div class="two field"><div><label for="pc">City</label><input id="pc" type="text" maxlength="80" value="${p.city}"></div><div><label for="pk">Country</label><select id="pk">${Util.COUNTRIES.map((c) => html`<option value="${c.code}" ${c.code === C.code ? raw("selected") : ""}>${c.name}</option>`)}</select></div></div>
        <p class="hint" style="margin-top:-6px">You see matches and meetups in your country. Friends can live anywhere. Moved? Change it here (not while a swap is open).</p>
        <div class="field"><label for="pb">Short bio</label><textarea id="pb" maxlength="500" placeholder="What you love to wear, how you pack…">${p.bio}</textarea></div>
        <div class="field row"><button class="btn" id="saveProf">Save profile</button><a class="btn ghost" href="#/u/${p.id}">View my public page</a></div></form>
      <form class="card" id="addrForm"><h3>Shipping address <span class="pill">Private</span></h3>
        <p class="muted small">Shown only to a swap partner after you've both accepted a swap. Needed before you can propose or accept.</p>
        <div class="field"><label for="an">Name on the package</label><input id="an" type="text" required maxlength="120" autocomplete="name" value="${addr?.full_name || ""}"></div>
        <div class="field"><label for="aa">Mailing address</label><textarea id="aa" required minlength="5" maxlength="500" autocomplete="street-address" placeholder="${C.addr}">${addr?.address || ""}</textarea></div>
        <div class="field"><button class="btn" id="saveAddr">Save address</button></div></form>
      <form class="card" id="zipForm"><h3>${PIN} Your area <span class="pill">Private</span></h3>
        <p class="muted small">Your ${C.postal} lets Swapfume show who's nearby and suggest meeting in person within ${nearText()}. Nobody sees your ${C.postal} — other members only see your city, roughly how far away you are (e.g. “about ${C.unit === "mi" ? "8 miles" : "12 km"}”) and a small map of your general area, never your exact spot.${C.code === "CA" ? " Only the first 3 characters are kept." : ""}</p>
        <div class="row" style="align-items:flex-end"><div style="flex:0 1 180px"><label for="zipIn">${C.postal[0].toUpperCase() + C.postal.slice(1)}</label><input id="zipIn" type="text" ${C.code === "CA" ? "" : raw('inputmode="numeric"')} maxlength="8" autocomplete="postal-code" value="${loc?.zip || ""}" placeholder="e.g. ${C.example}" required></div>
          <button class="btn" id="saveZip">${loc ? "Update" : "Save"}</button>${loc ? html`<button type="button" class="btn ghost" id="clearZip">Remove</button>` : ""}</div>
        ${myArea ? html`<div class="zip-preview"><div>${areaMap(myArea, p.city)}</div><p class="small muted">This is what members see on your profile: the general area, centred on a point blurred by several miles. Your ${C.postal} and exact location are never shown.</p></div>` : ""}</form>
      <div class="card"><h3>Emails</h3>
        <label class="switch"><input type="checkbox" id="emailNotif" ${p.email_notifications === false ? "" : raw("checked")}> Email me when someone sends me a swap proposal, a gift, or asks me for a gift</label>
        ${isNativeApp() ? html`<label class="switch"><input type="checkbox" id="pushEnabled" ${p.push_enabled === false ? "" : raw("checked")}> Send notifications to this iPhone (messages, swaps, gifts and gift requests)</label>` : ""}
        <label class="switch"><input type="checkbox" id="giftReqOpen" ${p.gift_requests_open === false ? "" : raw("checked")}> Let members ask me for a perfume as a gift (I can always say no)</label>
        <label class="switch"><input type="checkbox" id="wishAlerts" ${p.wish_alerts === false ? "" : raw("checked")}> Tell me when someone near me lists a perfume from my wishlist</label>
        <label class="switch"><input type="checkbox" id="emailActivity" ${p.email_activity === false ? "" : raw("checked")}> Email me about new messages, comments, friend requests and swap updates I haven't seen (at most one email every 30 minutes)</label>
        <p class="hint" style="margin:6px 0 0">From hello@swapfume.com, one email per proposal. Account emails (like password resets) always come.</p></div>
      <div class="card"><div class="row">${p.is_admin ? html`<a class="btn secondary" href="#/admin">Admin tools</a>` : ""}<a class="btn secondary" href="#/request">Suggest a perfume</a></div></div>
      <div class="card"><h3>Blocked members</h3>
        ${blocks.length ? html`<ul class="list">${blocks.map((b) => html`<li class="row between"><span>${avatar(b.blocked)} <a href="#/u/${b.blocked_id}">${b.blocked?.display_name || "Former member"}</a></span><button class="btn small ghost" data-unblock="${b.blocked_id}">Unblock</button></li>`)}</ul>`
          : html`<p class="muted small">Nobody. To block someone, open their profile and tap Block — you'll stop seeing each other and can't swap.</p>`}</div>
      <div class="card"><h3>Help &amp; legal</h3><div class="row"><a class="btn small secondary" href="#/support">Support</a><a class="btn small ghost" href="#/mission">Our mission</a><a class="btn small ghost" href="#/decanting">Decanting guide</a><a class="btn small ghost" href="#/terms">Terms of Use</a><a class="btn small ghost" href="#/privacy">Privacy Policy</a></div></div>
      <div class="card"><h3>Sign out</h3><p class="muted small">Sign out of Swapfume on this device. Your account, collection and swaps stay as they are.</p><button class="btn secondary" data-signout>Sign out</button></div>
      <div class="card danger-zone"><h3>Delete account</h3><p class="muted small">Permanently remove your account and your data from Swapfume.</p><button class="btn small danger" id="delAcct">Delete my account…</button></div>
      ${api.mode === "demo" ? html`<div class="card"><h3>Demo tools</h3><p class="muted small">Only in demo mode. Step into another pretend member to answer your proposal, ship, and review.</p>
        <div class="row">${api.demoUsers().filter((u) => u.id !== state.uid).map((u) => html`<button class="btn small secondary" data-as="${u.id}">${u.display_name}</button>`)}</div>
        <p style="margin-top:12px"><button class="btn small danger" id="resetDemo">Reset demo data</button></p></div>` : ""}`);
    $("#avFile").addEventListener("change", (e) => { const f = e.target.files[0]; if (f) run(null, async () => { state.profile = await api.setMyAvatar(f); toast("Profile photo saved."); route(); }); });
    const avr = $("#avRemove"); if (avr) avr.addEventListener("click", () => run(avr, async () => { state.profile = await api.setMyAvatar(null); toast("Profile photo removed."); route(); }));
    $("#profForm").addEventListener("submit", (e) => { e.preventDefault(); run($("#saveProf"), async () => {
      const cc = $("#pk").value, moved = cc !== C.code;
      if (moved && !(await confirmBox(`Move to ${Util.country(cc).name}?`, `You'll see matches and meetups in ${Util.country(cc).the}. Your saved ${C.postal} will be removed — add your new one under “Your area”.`, "Change country"))) return;
      if (moved) await api.setMyCountry(cc);
      state.profile = await api.updateProfile({ display_name: $("#pn").value, city: $("#pc").value, country: Util.country(cc).name, bio: $("#pb").value });
      toast("Profile saved."); if (moved) route(); }); });
    $("#wishAlerts")?.addEventListener("change", (e) => run(null, async () => { state.profile = await api.setWishAlerts(e.target.checked); toast(e.target.checked ? "You'll hear when a perfume you want is listed." : "Wishlist alerts are off."); }));
    $("#pushEnabled")?.addEventListener("change", (e) => run(null, async () => {
      state.profile = await api.setPushEnabled(e.target.checked);
      if (e.target.checked) { const st = await startPush(true); toast(st === "granted" ? "Notifications are on 🔔" : "Allow notifications in the iPhone Settings app → Swapfume → Notifications."); }
      else toast("Notifications are off.");
    }));
    $("#giftReqOpen")?.addEventListener("change", (e) => run(null, async () => { state.profile = await api.setGiftRequestsOpen(e.target.checked); toast(e.target.checked ? "Members can ask you for gifts again." : "Gift requests are off. Nobody can ask you for gifts."); }));
    $("#emailActivity")?.addEventListener("change", (e) => run(null, async () => { state.profile = await api.setEmailActivity(e.target.checked); toast(e.target.checked ? "You'll get an email about activity you haven't seen." : "Activity emails are off."); }));
    $("#emailNotif").addEventListener("change", (e) => run(null, async () => { state.profile = await api.setEmailNotifications(e.target.checked); toast(e.target.checked ? "You'll get an email for new proposals and gifts." : "Emails for new proposals and gifts are off."); }));
    $("#addrForm").addEventListener("submit", (e) => { e.preventDefault(); run($("#saveAddr"), async () => { await api.saveMyAddress({ full_name: $("#an").value, address: $("#aa").value }); toast("Address saved."); }); });
    $("#zipForm").addEventListener("submit", (e) => { e.preventDefault(); run($("#saveZip"), async () => { await api.setMyLocation($("#zipIn").value, C.code); toast(`${C.postal[0].toUpperCase() + C.postal.slice(1)} saved. Nearby swappers will show in your matches.`); route(); }); });
    const cz = $("#clearZip"); if (cz) cz.addEventListener("click", () => run(cz, async () => { await api.clearMyLocation(); toast(`${C.postal[0].toUpperCase() + C.postal.slice(1)} removed.`); route(); }));
    $$("[data-signout]").forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.signOut(); location.hash = "/"; toast("You're signed out."); })));
    $("#delAcct").addEventListener("click", deleteAccountDialog);
    $$("[data-unblock]").forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.unblockUser(b.dataset.unblock); toast("Unblocked."); route(); })));
    $$("[data-as]").forEach((b) => b.addEventListener("click", () => { api.demoSwitchUser(b.dataset.as); }));
    const rd = $("#resetDemo"); if (rd) rd.addEventListener("click", async () => { if (await confirmBox("Reset the demo?", "This erases every demo account, listing and swap in this browser and starts fresh.", "Reset")) api.demoReset(); });
  }

  // ---------- Admin: bulk import from CSV ----------
  // Minimal CSV reader: commas, "quoted, fields", "" for a quote, newlines inside quotes.
  function parseCsv(text) {
    const rows = []; let row = [], cell = "", q = false;
    text = text.replace(/^\uFEFF/, "");
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"') q = true;
      else if (c === ",") { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ""));
  }
  const IMPORT_COLS = ["brand", "name", "concentration", "year", "family", "notes_top", "notes_heart", "notes_base", "perfumers"];
  function csvToPerfumes(text) {
    const rows = parseCsv(text);
    if (!rows.length) throw new Error("The file is empty.");
    const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
    if (!head.includes("brand") || !head.includes("name")) throw new Error("The first row must be a header with at least “brand” and “name”.");
    const split = (v) => String(v || "").split(/[;|,]/).map((x) => x.trim()).filter(Boolean);
    return rows.slice(1).map((r) => {
      const o = {}; head.forEach((h, k) => { o[h] = (r[k] ?? "").trim(); });
      return { brand: o.brand, name: o.name, concentration: o.concentration || "", year: o.year || "", family: o.family || "",
        notes_top: split(o.notes_top), notes_heart: split(o.notes_heart), notes_base: split(o.notes_base), perfumers: split(o.perfumers) };
    });
  }
  function adminImport(ab) {
    const LABEL = { new: ["New", "ok"], added: ["Added", "ok"], exists: ["Already in catalog", "grey"], duplicate_in_file: ["Duplicate in file", "grey"], pre2000: ["Pre-2000", "warn"], invalid: ["Problem", "rose"] };
    ab.innerHTML = val(html`<div class="card"><h3>Bulk import perfumes</h3>
      <p class="muted small">Upload a CSV with a header row. Columns: <code>${IMPORT_COLS.join(", ")}</code>. Only brand and name are required. Separate several notes or perfumers inside a cell with “;”. Every row goes through the same duplicate check as member suggestions (spelling variants like “EDP” or “Al-Haramain” are caught). Nothing is added until you confirm the preview. Only import data you have the right to use.</p>
      <div class="field"><input type="file" id="csvFile" accept=".csv,text/csv" aria-label="CSV file"></div>
      <div class="field"><label class="switch"><input type="checkbox" id="csvPre"> Also import pre-2000 rows (they're marked Classic — only for iconic perfumes still sold)</label></div>
      <div class="row"><button class="btn small" id="csvPreview">Preview</button><a class="btn small ghost" id="csvTemplate" download="swapfume-import-template.csv">Download a template</a></div></div>
      <div id="csvOut"></div>`);
    $("#csvTemplate", ab).href = "data:text/csv;charset=utf-8," + encodeURIComponent(IMPORT_COLS.join(",") + "\n" + 'Example House,Example Name,Eau de Parfum,2021,woody,"bergamot; pepper",iris,"sandalwood; musk",Jane Doe\n');
    let rows = [];
    const chunks = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, k) => a.slice(k * n, k * n + n));
    const runAll = async (commit) => {
      const out = [];
      for (const [k, part] of chunks(rows, 500).entries()) (await api.importPerfumes(part, commit, $("#csvPre", ab).checked)).forEach((r) => out.push({ ...r, row: r.row + k * 500 }));
      return out;
    };
    const show = (res, committed) => {
      const tally = {}; res.forEach((r) => { tally[r.status] = (tally[r.status] || 0) + 1; });
      const ready = tally.new || 0;
      $("#csvOut", ab).innerHTML = val(html`<div class="card"><h3>${committed ? "Import finished" : "Preview"}</h3>
        <div class="row" style="gap:6px">${Object.entries(tally).map(([k, n]) => html`<span class="pill ${LABEL[k][1]}">${LABEL[k][0]}: ${n}</span>`)}</div>
        <div style="overflow-x:auto;margin-top:10px;max-height:420px;overflow-y:auto"><table class="admin"><thead><tr><th>#</th><th>Brand</th><th>Name</th><th>Conc.</th><th>Year</th><th>Status</th></tr></thead><tbody>
          ${res.slice(0, 500).map((r) => { const x = rows[r.row - 1] || {}; return html`<tr><td>${r.row + 1}</td><td>${x.brand}</td><td>${r.id ? html`<a href="#/perfume/${r.id}">${x.name}</a>` : x.name}</td><td>${x.concentration}</td><td>${x.year}</td><td><span class="pill ${LABEL[r.status][1]}">${LABEL[r.status][0]}</span> <span class="small muted">${r.message || ""}</span></td></tr>`; })}
        </tbody></table>${res.length > 500 ? html`<p class="small muted">Showing the first 500 rows.</p>` : ""}</div>
        ${!committed ? html`<div class="row" style="margin-top:10px"><button class="btn" id="csvGo" ${ready ? "" : raw("disabled")}>Add ${ready} new perfume${ready === 1 ? "" : "s"}</button></div>` : ""}</div>`);
      const goBtn = $("#csvGo", ab);
      if (goBtn) goBtn.addEventListener("click", async () => {
        if (!(await confirmBox(`Add ${ready} perfumes?`, "They go straight into the approved catalog. Rows marked “already in catalog”, “duplicate” or “problem” are skipped.", "Add them"))) return;
        run(goBtn, async () => { const r = await runAll(true); show(r, true); toast(`${r.filter((x) => x.status === "added").length} perfumes added.`); });
      });
    };
    $("#csvPreview", ab).addEventListener("click", (e) => run(e.target, async () => {
      const file = $("#csvFile", ab).files[0];
      if (!file) throw new Error("Choose a CSV file first.");
      rows = csvToPerfumes(await file.text());
      if (!rows.length) throw new Error("No rows found under the header.");
      if (rows.length > 20000) throw new Error("That's a lot — split the file into parts of 20,000 rows or fewer.");
      show(await runAll(false), false);
    }));
  }

  async function pageAdmin(params) {
    if (!state.profile.is_admin) return setView(html`<div class="empty"><h3>Admins only</h3></div>`);
    const tab = params.get("tab") || "catalog";
    setView(html`<div class="page-head"><div class="eyebrow">Admin</div><h1>Moderation</h1></div>
      <div class="tabs" role="tablist">${[["catalog", "Catalog requests"], ["dups", "Duplicates"], ["notes", "Notes corrections"], ["photos", "Photos"], ["import", "Import CSV"], ["reports", "Reports"], ["meetups", "Meetups"], ["claims", "Claims"], ["waitlist", "Country waitlist"], ["members", "Members"]].map(([k, l]) => html`<button role="tab" data-t="${k}" aria-selected="${tab === k}">${l}</button>`)}</div><div id="ab"><div class="spinner"></div></div>`);
    $$("[data-t]").forEach((b) => b.addEventListener("click", () => go(`/admin?tab=${b.dataset.t}`)));
    const ab = $("#ab");
    if (tab === "catalog") {
      const rows = await api.listPendingPerfumes();
      ab.innerHTML = val(rows.length ? html`<ul class="list card">${rows.map((p) => html`<li><div class="row between"><div><div class="brand">${p.brand}</div><b class="pname">${p.name}</b> <span class="muted small">${p.concentration || "concentration unknown"}${p.year ? " · " + p.year : ""}</span>
          <div class="small muted">Suggested by ${p.requester?.display_name || "unknown"} · ${fmtDate(p.created_at)}</div>
          ${p.year == null ? html`<div class="notice" style="margin-top:6px">Year unknown. Check it before approving.</div>`
            : p.year < 2000 ? html`<div class="notice rose" style="margin-top:6px"><b>Pre-2000</b>. Approve only if it's a classic: iconic and still sold today. Approving marks it “Classic”.</div>` : ""}
          ${p.similar?.length ? html`<div class="notice" style="margin-top:6px"><b>Possible duplicate of:</b><ul class="dup-list">${p.similar.map((x) => html`<li>${x.status === "approved" ? html`<a href="#/perfume/${x.id}">${x.brand} · ${x.name}</a>` : html`${x.brand} · ${x.name}`} <span class="muted small">${x.concentration || ""}${x.status === "approved" ? "" : " · also waiting"}</span>
            ${x.status === "approved" ? html` <button class="btn small secondary" data-mq="${p.id}" data-into="${x.id}">Merge into this</button>` : ""}</li>`)}</ul></div>` : ""}</div>
          <div class="row"><button class="btn small" data-ok="${p.id}">Approve</button><button class="btn small secondary" data-no="${p.id}">Reject</button></div></div></li>`)}</ul>` : html`<div class="empty"><p>No pending requests.</p></div>`);
      $$("[data-ok]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.reviewPerfume(b.dataset.ok, true); toast("Approved."); route(); })));
      $$("[data-no]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.reviewPerfume(b.dataset.no, false); toast("Rejected."); route(); })));
      $$("[data-mq]", ab).forEach((b) => b.addEventListener("click", () => {
        const p = rows.find((r) => r.id === Number(b.dataset.mq)), x = p.similar.find((s) => s.id === Number(b.dataset.into));
        mergeDialog(p, x, route);
      }));
    } else if (tab === "claims") {
      const rows = await api.listClaims();
      ab.innerHTML = val(html`<p class="muted small">Packages that didn't arrive, arrived damaged or not as described. Read the swap and its messages, talk to both members, then close the claim with a note they'll both see.</p>
        ${rows.length ? html`<ul class="list card">${rows.map((c) => html`<li><div class="row between" style="align-items:flex-start;gap:12px"><div class="grow">
          <span class="pill ${c.status === "open" ? "rose" : "grey"}">${c.status === "open" ? "Open" : "Resolved"}</span> <b>${CLAIM_KIND[c.kind]}</b>
          <div class="small muted">${c.opener?.display_name || "A member"} · swap <a href="#/swap/${c.swap_id}">#${c.swap_id}</a> between ${c.swap?.proposer?.display_name || "?"} and ${c.swap?.recipient?.display_name || "?"} · ${fmtDate(c.created_at)}</div>
          ${c.details ? html`<p style="margin:6px 0 0">“${c.details}”</p>` : ""}
          ${c.status === "resolved" ? html`<p class="small" style="margin:6px 0 0"><b>Resolution:</b> ${c.resolution || "(no note)"}</p>`
            : html`<div class="row" style="gap:6px;margin-top:8px"><input class="grow" data-resnote="${c.id}" maxlength="1000" placeholder="What was decided (both members see this)"><button class="btn small" data-resolve="${c.id}">Close claim</button></div>`}
          </div></div></li>`)}</ul>` : html`<div class="empty"><h3>No claims</h3><p>Nothing has gone missing. 🎉</p></div>`}`);
      $$("[data-resolve]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.resolveClaim(b.dataset.resolve, $(`[data-resnote="${b.dataset.resolve}"]`, ab).value); toast("Claim closed. Both members were told."); route(); })));
    } else if (tab === "meetups") {
      const [up, past] = await Promise.all([api.listEvents(), api.listEvents({ past: true })]);
      const rows = [...up, ...past];
      ab.innerHTML = val(html`<p class="muted small">Every meetup in every country, upcoming first. Hide one that breaks the rules (not a public place, selling, spam).</p>
        ${rows.length ? html`<ul class="list card">${rows.map((e) => html`<li class="row between"><div><a class="pname" href="#/meetup/${e.id}">${e.title}</a>
          <div class="small muted">${Util.country(e.country_code).name} · ${e.city} · ${fmtWhen(e.starts_at)} · by ${e.organizer?.display_name || "former member"} · ${e.attendees?.length || 0} going${e.status === "cancelled" ? " · cancelled" : ""}</div>
          ${e.is_hidden ? html`<span class="pill warn">Hidden</span>` : ""}</div>
          <button class="btn small ${e.is_hidden ? "secondary" : "ghost"}" data-evh="${e.id}" data-h="${e.is_hidden ? "0" : "1"}">${e.is_hidden ? "Show again" : "Hide"}</button></li>`)}</ul>`
          : html`<div class="empty"><p>No meetups yet.</p></div>`}`);
      $$("[data-evh]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.setEventHidden(b.dataset.evh, b.dataset.h === "1"); toast(b.dataset.h === "1" ? "Meetup hidden." : "Meetup visible again."); route(); })));
    } else if (tab === "waitlist") {
      const rows = await api.listCountryRequests();
      const byCountry = {};
      rows.forEach((r) => { const k = r.country.trim().toLowerCase(); (byCountry[k] = byCountry[k] || { name: r.country.trim(), n: 0 }).n++; });
      const top = Object.values(byCountry).sort((a, b) => b.n - a.n);
      ab.innerHTML = val(html`<p class="muted small">People outside ${Util.openCountriesText()} asking for Swapfume. Email them only to say it has opened in their country; delete their entry after.</p>
        ${top.length ? html`<div class="card"><h3>By country</h3><div class="row">${top.map((c) => html`<span class="pill">${c.name} · ${c.n}</span>`)}</div></div>
          <ul class="list card">${rows.map((r) => html`<li class="row between"><div><b>${r.country}</b> <span class="small muted">· ${r.email} · ${fmtDate(r.created_at)}</span></div>
            <button class="btn small ghost" data-wl="${r.id}">Delete</button></li>`)}</ul>`
          : html`<div class="empty"><p>No requests yet.</p></div>`}`);
      $$("[data-wl]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.deleteCountryRequest(b.dataset.wl); toast("Deleted."); route(); })));
    } else if (tab === "dups") {
      const rows = await api.findDuplicatePerfumes();
      const side = (x) => html`<div class="dup-side"><div class="brand">${x.brand}</div><a class="pname" href="#/perfume/${x.id}">${x.name}</a>
        <div class="small muted">${x.concentration || "concentration unknown"}${x.year ? " · " + x.year : ""} · used by ${x.uses} member${x.uses === 1 ? "" : "s"}</div></div>`;
      ab.innerHTML = val(html`<p class="muted small">Perfumes that look like the same one: same brand, and the same name or one misspelled word. Pick the one to keep, or mark the pair as different.</p>
        ${rows.length ? html`<ul class="list card">${rows.map((d, i) => html`<li><div class="dup-pair">${side(d.a)}<span class="dup-eq" aria-hidden="true">≈</span>${side(d.b)}</div>
          <div class="row" style="margin-top:8px"><button class="btn small" data-mi="${i}" data-keep="a">Keep “${d.a.name}”</button><button class="btn small" data-mi="${i}" data-keep="b">Keep “${d.b.name}”</button><button class="btn small ghost" data-nd="${i}">Not a duplicate</button></div></li>`)}</ul>`
        : html`<div class="empty"><p>No duplicates found. Tidy!</p></div>`}`);
      $$("[data-mi]", ab).forEach((b) => b.addEventListener("click", () => {
        const d = rows[Number(b.dataset.mi)], keep = b.dataset.keep === "a" ? d.a : d.b, dup = b.dataset.keep === "a" ? d.b : d.a;
        mergeDialog(dup, keep, route);
      }));
      $$("[data-nd]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { const d = rows[Number(b.dataset.nd)]; await api.markNotDuplicate(d.a.id, d.b.id); toast("Marked as different perfumes."); route(); })));
    } else if (tab === "notes") {
      const rows = await api.listNoteSuggestions();
      const diff = (label, now, next) => html`<tr><th>${label}</th><td class="muted">${(now || []).join(", ") || "—"}</td><td><b>${(next || []).join(", ") || "—"}</b></td></tr>`;
      ab.innerHTML = val(rows.length ? html`<ul class="list card">${rows.map((s) => html`<li>
          <div class="row between"><div><div class="brand">${s.perfume?.brand}</div><a class="pname" href="#/perfume/${s.perfume_id}">${s.perfume?.name}</a> <span class="muted small">${s.perfume?.concentration}</span></div>
            <span class="small muted">from ${s.suggester?.display_name || "a member"} · ${fmtDate(s.created_at)}</span></div>
          ${s.comment ? html`<p class="small" style="margin:6px 0">“${s.comment}”</p>` : ""}
          <div style="overflow-x:auto"><table class="admin"><thead><tr><th></th><th>Now</th><th>Suggested</th></tr></thead><tbody>
            <tr><th>Family</th><td class="muted">${s.perfume?.family || "—"}</td><td><b>${s.family || "(keep)"}</b></td></tr>
            ${s.notes_top.length + s.notes_heart.length + s.notes_base.length ? html`${diff("Top", s.perfume?.notes_top, s.notes_top)}${diff("Heart", s.perfume?.notes_heart, s.notes_heart)}${diff("Base", s.perfume?.notes_base, s.notes_base)}` : html`<tr><th>Notes</th><td colspan="2" class="muted">(keep)</td></tr>`}
            ${(s.perfumers || []).length ? diff("Perfumer", s.perfume?.perfumers, s.perfumers) : ""}</tbody></table></div>
          <div class="row" style="margin-top:8px"><button class="btn small" data-nok="${s.id}">Approve</button><button class="btn small secondary" data-nno="${s.id}">Reject</button></div></li>`)}</ul>`
        : html`<div class="empty"><p>No note corrections waiting.</p></div>`);
      $$("[data-nok]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.reviewNoteSuggestion(b.dataset.nok, true); toast("Notes updated."); route(); })));
      $$("[data-nno]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.reviewNoteSuggestion(b.dataset.nno, false); toast("Rejected."); route(); })));
    } else if (tab === "reports") {
      const rows = await api.listReports();
      ab.innerHTML = val(rows.length ? html`<ul class="list card">${rows.map((r) => html`<li><div class="row between"><span class="pill ${r.status === "open" ? "rose" : "grey"}">${r.status === "open" ? "Open" : "Resolved"}</span><span class="small muted">${fmtDate(r.created_at)} · from ${r.reporter?.display_name}</span></div>
          <p style="margin:8px 0">${r.reason}</p>
          <div class="small">About: ${r.target_user ? html`<a href="#/u/${r.target_user.id}">${r.target_user.display_name}</a>${r.target_user.is_banned ? " (banned)" : ""}` : "—"}${r.target_item ? html` · listing: ${pTitle(r.target_item.perfume)}${r.target_item.is_hidden ? " (hidden)" : ""}` : ""}</div>
          ${r.target_perfume_review ? html`<div class="notice" style="margin-top:6px"><div class="small">Review of <a href="#/perfume/${r.target_perfume_review.perfume_id}">${pTitle(r.target_perfume_review.perfume)}</a> by ${r.target_perfume_review.author?.display_name || "Former member"}${r.target_perfume_review.is_hidden ? " (hidden)" : ""}</div><div><span class="stars">${starsText(r.target_perfume_review.rating)}</span> ${r.target_perfume_review.body}</div></div>` : ""}
          ${r.target_post ? html`<div class="notice" style="margin-top:6px"><div class="small"><a href="#/post/${r.target_post.id}">Post</a>${r.target_post.is_hidden ? " (hidden)" : ""}</div><div>${r.target_post.body.slice(0, 400)}</div></div>` : ""}
          ${r.target_post_comment ? html`<div class="notice" style="margin-top:6px"><div class="small">Comment on <a href="#/post/${r.target_post_comment.post_id}">a post</a></div><div>${r.target_post_comment.body}</div></div>` : ""}
          ${r.target_perfume_photo ? html`<div class="notice" style="margin-top:6px"><div class="small"><a href="#/perfume/${r.target_perfume_photo.perfume_id}">Photo on a perfume</a>${r.target_perfume_photo.is_hidden ? " (hidden)" : ""}</div><img src="${r.target_perfume_photo.image_url}" alt="Reported photo" style="max-width:160px;border-radius:10px;margin-top:6px"></div>` : ""}
          <div class="row" style="margin-top:8px">${r.status === "open" ? html`<button class="btn small secondary" data-res="${r.id}">Mark resolved</button>` : ""}
            ${r.target_post ? html`<button class="btn small secondary" data-hidep="${r.target_post.id}" data-h="${!r.target_post.is_hidden}">${r.target_post.is_hidden ? "Unhide post" : "Hide post"}</button>` : ""}
            ${r.target_post_comment ? html`<button class="btn small secondary" data-delpc="${r.target_post_comment.id}">Delete comment</button>` : ""}
            ${r.target_perfume_photo ? html`<button class="btn small secondary" data-phide="${r.target_perfume_photo.id}" data-h="${!r.target_perfume_photo.is_hidden}">${r.target_perfume_photo.is_hidden ? "Unhide photo" : "Hide photo"}</button><button class="btn small danger" data-pdel="${r.target_perfume_photo.id}">Remove photo</button>` : ""}
            ${r.target_perfume_review ? html`<button class="btn small secondary" data-hider="${r.target_perfume_review.id}" data-h="${!r.target_perfume_review.is_hidden}">${r.target_perfume_review.is_hidden ? "Unhide review" : "Hide review"}</button>` : ""}
            ${r.target_item ? html`<button class="btn small secondary" data-hide="${r.target_item.id}" data-h="${!r.target_item.is_hidden}">${r.target_item.is_hidden ? "Unhide listing" : "Hide listing"}</button>` : ""}
            ${r.target_user && r.target_user.id !== state.uid ? html`<button class="btn small danger" data-ban="${r.target_user.id}" data-b="${!r.target_user.is_banned}">${r.target_user.is_banned ? "Unban" : "Ban"} ${r.target_user.display_name}</button>` : ""}</div></li>`)}</ul>` : html`<div class="empty"><p>No reports. Lovely.</p></div>`);
      $$("[data-res]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.resolveReport(b.dataset.res); route(); })));
      $$("[data-hide]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.setItemHidden(b.dataset.hide, b.dataset.h === "true"); route(); })));
      $$("[data-hider]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.setPerfumeReviewHidden(b.dataset.hider, b.dataset.h === "true"); route(); })));
      $$("[data-hidep]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.setPostHidden(b.dataset.hidep, b.dataset.h === "true"); route(); })));
      $$("[data-delpc]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.deletePostComment(b.dataset.delpc); toast("Comment deleted."); route(); })));
      $$("[data-phide]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.setPerfumePhotoHidden(b.dataset.phide, b.dataset.h === "true"); route(); })));
      $$("[data-pdel]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.deletePerfumePhoto(b.dataset.pdel); toast("Photo removed."); route(); })));
    } else if (tab === "photos") {
      const rows = await api.listPhotoSuggestions();
      ab.innerHTML = val(rows.length ? html`<p class="muted small">Approve only real photos of the bottle — no shop or brand pictures, no people or personal details. Approving replaces the perfume's current picture.</p>
        <div class="grid photo-queue">${rows.map((s) => html`<article class="tile"><div class="art photo-art"><img src="${s.image_url}" alt="Suggested photo of ${pTitle(s.perfume)}"></div>
          <div class="body"><span class="brand">${s.perfume?.brand}</span><a class="pname" href="#/perfume/${s.perfume_id}">${s.perfume?.name}</a>
            <span class="meta">from ${s.suggester?.display_name || "a member"} · ${fmtDate(s.created_at)}${s.perfume?.image_url ? " · replaces current photo" : ""}</span>
            <div class="actions"><button class="btn small" data-pok="${s.id}">Approve</button><button class="btn small secondary" data-pno="${s.id}">Reject</button></div></div></article>`)}</div>`
        : html`<div class="empty"><p>No photos waiting.</p></div>`);
      $$("[data-pok]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.reviewPhotoSuggestion(b.dataset.pok, true); toast("Photo approved."); route(); })));
      $$("[data-pno]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.reviewPhotoSuggestion(b.dataset.pno, false); toast("Photo rejected."); route(); })));
      // Every member photo kept under a perfume (migration 024): newest first, hide or remove.
      const kept = await api.listRecentPerfumePhotos().catch(() => []);
      ab.insertAdjacentHTML("beforeend", val(html`<h3 style="margin-top:28px">Member photos on perfumes</h3>
        <p class="muted small">Saved automatically from listings and tagged posts. Hide or remove anything that isn't a perfume bottle, or shows people or personal details.</p>
        ${kept.length ? html`<div class="grid photo-queue">${kept.map((g) => html`<article class="tile ${g.is_hidden ? "is-hidden" : ""}"><div class="art photo-art"><img src="${g.image_url}" alt="Member photo of ${pTitle(g.perfume)}" loading="lazy"></div>
          <div class="body"><span class="brand">${g.perfume?.brand}</span><a class="pname" href="#/perfume/${g.perfume_id}">${g.perfume?.name}</a>
            <span class="meta">from ${g.user?.display_name || "a member"} · ${fmtDate(g.created_at)} · ${g.source === "post" ? "post" : "listing"}${g.is_hidden ? " · hidden" : ""}</span>
            <div class="actions"><button class="btn small secondary" data-phide="${g.id}" data-h="${!g.is_hidden}">${g.is_hidden ? "Unhide" : "Hide"}</button><button class="btn small danger" data-pdel="${g.id}">Remove</button></div></div></article>`)}</div>`
          : html`<div class="empty"><p>No member photos yet.</p></div>`}`).toString());
      $$("[data-phide]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.setPerfumePhotoHidden(b.dataset.phide, b.dataset.h === "true"); route(); })));
      $$("[data-pdel]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.deletePerfumePhoto(b.dataset.pdel); toast("Photo removed."); route(); })));
    } else if (tab === "import") {
      adminImport(ab);
    } else {
      const rows = await api.listMembers();
      ab.innerHTML = val(html`<div class="card" style="overflow-x:auto"><table class="admin"><thead><tr><th>Member</th><th>Place</th><th>Joined</th><th></th></tr></thead><tbody>${rows.map((m) => html`<tr><td><a href="#/u/${m.id}">${m.display_name}</a>${m.is_admin ? html` <span class="pill gold">admin</span>` : ""}${m.is_banned ? html` <span class="pill rose">banned</span>` : ""}</td><td>${place(m)}</td><td>${fmtDate(m.created_at)}</td>
        <td>${m.id !== state.uid ? html`<button class="btn small ${m.is_banned ? "secondary" : "danger"}" data-ban="${m.id}" data-b="${!m.is_banned}">${m.is_banned ? "Unban" : "Ban"}</button>` : ""}</td></tr>`)}</tbody></table></div>`);
    }
    $$("[data-ban]", ab).forEach((b) => b.addEventListener("click", () => run(b, async () => {
      const ban = b.dataset.b === "true";
      if (ban && !(await confirmBox("Ban this member?", "They won't be able to list, propose or review. Their listings are taken off trade and open proposals are cancelled.", "Ban"))) return;
      await api.setBan(b.dataset.ban, ban); toast(ban ? "Member banned." : "Member unbanned."); route();
    })));
  }

  // ---------- Community meetups (migration 017) ----------
  // Perfume lovers meeting in a public place to share, decant, sniff and swap. No money, ever.
  const fmtWhen = (d) => new Date(d).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const CAL_ICON = raw(`<svg class="ico-inline" viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 10h17M8 3v4M16 3v4" stroke="currentColor" stroke-width="1.7" fill="none"/></svg>`);
  const MEETUP_RULES = html`<ul class="tips">
    <li>Meet only in a <b>public place</b>: a café, park or library. Never a home address.</li>
    <li>Bring empty vials, labels and a funnel or decanting syringe if you'd like to decant.</li>
    <li>Tell a friend where you're going, and leave if anything feels wrong.</li></ul>`;

  function meetupCard(e) {
    const going = e.attendees?.length || 0, iGo = e.attendees?.some((a) => a.user_id === state.uid);
    const full = e.max_people && going >= e.max_people;
    return html`<a class="card meetup-card ${e.status === "cancelled" ? "cancelled" : ""}" href="#/meetup/${e.id}">
      <div class="meetup-date"><span class="m">${new Date(e.starts_at).toLocaleDateString(undefined, { month: "short" })}</span><span class="d">${new Date(e.starts_at).getDate()}</span></div>
      <div class="grow"><h3>${e.title}</h3>
        <div class="small muted">${fmtWhen(e.starts_at)} · ${e.city}</div>
        <div class="small muted">${e.place}</div>
        <div class="row" style="gap:6px;margin-top:6px">
          <span class="pill">${going} going${e.max_people ? ` of ${e.max_people}` : ""}</span>
          ${iGo ? html`<span class="pill ok">You're going</span>` : ""}${full && !iGo ? html`<span class="pill grey">Full</span>` : ""}
          ${e.status === "cancelled" ? html`<span class="pill warn">Cancelled</span>` : ""}${e.is_hidden ? html`<span class="pill warn">Hidden by admin</span>` : ""}</div></div></a>`;
  }

  // ======================================================================
  // COMMUNITY (migration 023): Feed, Discover, Friends, Meetups
  // ======================================================================
  function communityTabs(active) {
    const t = (key, href, label) => html`<a role="tab" class="tablink" href="${href}" aria-selected="${active === key}">${label}</a>`;
    // Four main tabs fit on a phone; the rest sit under "More".
    const extra = [["friends", "#/friends", "Friends"], ["groups", "#/groups", "Groups"], ["saved", "#/saved", "Saved"], ["search", "#/search", "Search"]];
    const inMore = extra.find(([k]) => k === active);
    return html`<div class="tabs comm-tabs" role="tablist">${t("feed", "#/community", "Feed")}${t("discover", "#/discover", "Discover")}${t("meetups", "#/meetups", "Meetups")}${t("circles", "#/circles", "Giveaways")}
      <details class="tab-more"><summary class="tablink" aria-selected="${!!inMore}">${inMore ? inMore[2] : "More"}<span class="dot" data-commdot hidden></span> <span aria-hidden="true">▾</span></summary>
        <div class="tab-more-menu">${extra.map(([k, href, label]) => html`<a href="${href}" ${k === active ? raw('aria-current="page"') : ""}>${label}${k === "friends" ? raw(`<span class="dot" data-commdot hidden></span>`) : ""}</a>`)}</div></details></div>`;
  }
  const POST_KINDS = { sotd: ["Scent of the day", "rose"], discovery: ["New discovery", "teal"], haul: ["Haul", "gold"], question: ["Question", "ok"], thoughts: ["Thoughts", "grey"] };
  const HEART = raw(`<svg class="ico-inline heart" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/></svg>`);
  const ADD_FRIEND = raw(`<svg class="ico-inline" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="8.5" r="3.6" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M3.5 19.5a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>`);
  function ago(d) {
    const s = (Date.now() - new Date(d)) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.floor(s / 60)}m`;
    if (s < 86400) return `${Math.floor(s / 3600)}h`;
    if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
    return fmtDate(d);
  }
  // friends: Map(userId -> "friends" | "sent" | "received"); shows "Add friend" next to strangers.
  // "@Name" in posts and comments stands out (the database tells that person, when allowed).
  function mentionText(t) {
    const parts = String(t || "").split(/(@[A-Za-zÀ-ÿ][\w'-]{1,39})/g);
    return parts.map((x, i) => (i % 2 ? html`<span class="mention">${x}</span>` : x));
  }
  function postPhotos(p) {
    const all = [p.photo_url, ...(p.photos || [])].filter(Boolean);
    if (!all.length) return "";
    const who = p.author?.display_name || "a member";
    if (all.length === 1) return html`<a class="post-photo" href="#/post/${p.id}"><img src="${all[0]}" alt="Photo shared by ${who}" loading="lazy"></a>`;
    return html`<div class="post-photos n${all.length}">${all.map((u, i) => html`<a href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="Photo ${i + 1} of ${all.length} shared by ${who}" loading="lazy"></a>`)}</div>`;
  }
  function pollBlock(p) {
    const total = (p.poll_votes || []).reduce((a, b) => a + b, 0), voted = p.my_vote != null;
    return html`<div class="poll" role="group" aria-label="Poll">${p.poll.map((o, i) => {
      const n = p.poll_votes?.[i] || 0, pct = total ? Math.round((n / total) * 100) : 0;
      return html`<button type="button" class="poll-opt ${p.my_vote === i ? "mine" : ""}" data-vote="${p.id}" data-choice="${i}" aria-pressed="${p.my_vote === i}">
        ${voted ? html`<span class="poll-bar" style="width:${pct}%"></span>` : ""}<span class="poll-label">${o}</span>${voted ? html`<span class="poll-pct">${pct}%</span>` : ""}</button>`;
    })}<p class="small muted" style="margin:4px 0 0">${total} vote${total === 1 ? "" : "s"}${voted ? " · tap another option to change your vote" : " · tap to vote"}</p></div>`;
  }
  function postCard(p, { friends = null, full = false } = {}) {
    const a = p.author, mine = p.author_id === state.uid, [kindLabel, kindCls] = POST_KINDS[p.kind] || POST_KINDS.thoughts;
    const fs = friends && !mine ? friends.get(p.author_id) || "none" : null;
    return html`<article class="post card ${p.is_hidden ? "is-hidden" : ""}" data-post="${p.id}">
      <header class="post-head">${avatar(a)}<div class="grow"><a class="post-name" href="#/u/${p.author_id}">${a?.display_name || "Former member"}</a>
        <div class="small muted"><time datetime="${p.created_at}" title="${fmtTime(p.created_at)}">${ago(p.created_at)}</time>${p.edited_at ? html` · <span title="Edited ${fmtTime(p.edited_at)}">edited</span>` : ""}${a?.city ? html` · ${a.city}` : ""}${fs === "friends" ? html` · <span class="friend-tag">Friend</span>` : ""}${p.group ? html` · in <a href="#/group/${p.group.id}">${p.group.emoji} ${p.group.name}</a>` : ""}</div></div>
        ${p.is_pinned ? html`<span class="pill gold">📌 Pinned</span>` : ""}<span class="pill ${kindCls}">${kindLabel}</span></header>
      ${p.is_hidden ? html`<div class="notice small">Hidden by an admin. Only you and the admins can see this post.</div>` : ""}
      <p class="post-body" data-body="${p.id}">${full || p.body.length <= 320 ? mentionText(p.body) : html`${mentionText(p.body.slice(0, 300).trimEnd())}… <a href="#/post/${p.id}">more</a>`}</p>
      ${postPhotos(p)}
      ${p.poll ? pollBlock(p) : ""}
      ${p.perfume ? html`<a class="post-perfume" href="#/perfume/${p.perfume.id}" style="--tint:${tint(p.perfume)}"><span class="fam-dot" aria-hidden="true"></span><span><b>${p.perfume.name}</b> <span class="muted">${p.perfume.brand}</span></span></a>` : ""}
      <footer class="post-actions">
        <button type="button" class="post-act like ${p.liked ? "on" : ""}" data-like="${p.id}" aria-pressed="${p.liked ? "true" : "false"}" aria-label="${p.liked ? "Unlike" : "Like"} (${p.like_count} likes)">${HEART}<span data-likes>${p.like_count || ""}</span></button>
        <a class="post-act" href="#/post/${p.id}" aria-label="Comments (${p.comment_count})">${CHAT_ICON}<span>${p.comment_count || ""}</span></a>
        ${fs === "none" ? html`<button type="button" class="post-act add" data-addfriend="${p.author_id}">${ADD_FRIEND}<span>Add friend</span></button>` : fs === "sent" ? html`<span class="post-act small muted">Request sent</span>` : ""}
        <span class="grow"></span>
        <button type="button" class="post-act small ${p.saved ? "on" : ""}" data-save="${p.id}" aria-pressed="${p.saved ? "true" : "false"}" title="Save for later">${p.saved ? "🔖 Saved" : "🔖 Save"}</button>
        ${mine ? html`<button type="button" class="post-act small" data-editpost="${p.id}">Edit</button>` : ""}
        ${state.profile?.is_admin ? html`<button type="button" class="post-act small" data-pin="${p.id}" data-on="${!p.is_pinned}">${p.is_pinned ? "Unpin" : "Pin"}</button>` : ""}
        ${mine || state.profile?.is_admin ? html`<button type="button" class="post-act small" data-delpost="${p.id}">Delete</button>` : ""}
        ${state.profile?.is_admin && !mine ? html`<button type="button" class="post-act small" data-hidepost="${p.id}" data-h="${!p.is_hidden}">${p.is_hidden ? "Unhide" : "Hide"}</button>` : ""}
        ${mine ? "" : html`<button type="button" class="post-act small" data-reppost="${p.id}" data-author="${p.author_id}">Report</button>`}
      </footer></article>`;
  }
  // One set of handlers for every post card inside root. after(): what to do after a delete/hide.
  function bindPosts(root, after = () => route()) {
    root.addEventListener("click", (e) => {
      const like = e.target.closest("[data-like]");
      if (like) {
        const on = like.getAttribute("aria-pressed") !== "true", n = $("[data-likes]", like), count = Math.max(0, (+n.textContent || 0) + (on ? 1 : -1));
        like.setAttribute("aria-pressed", String(on)); like.classList.toggle("on", on); n.textContent = count || "";
        like.setAttribute("aria-label", `${on ? "Unlike" : "Like"} (${count} likes)`);
        api.likePost(like.dataset.like, on).catch((err) => { toast(err.message, "error"); after(); });
        return;
      }
      const add = e.target.closest("[data-addfriend]");
      if (add) return run(add, async () => { const r = await api.sendFriendRequest(add.dataset.addfriend); toast(r === "friends" ? "You're now friends! 🎉" : "Friend request sent."); refreshSwapDot(); after(); });
      const del = e.target.closest("[data-delpost]");
      if (del) return confirmBox("Delete this post?", "It disappears for everyone, with its likes and comments.", "Delete").then((ok) => ok && run(del, async () => { await api.deletePost(del.dataset.delpost); toast("Post deleted."); after(); }));
      const hide = e.target.closest("[data-hidepost]");
      if (hide) return run(hide, async () => { await api.setPostHidden(hide.dataset.hidepost, hide.dataset.h === "true"); toast(hide.dataset.h === "true" ? "Post hidden." : "Post visible again."); after(); });
      const rep = e.target.closest("[data-reppost]");
      if (rep) return reportDialog({ targetUserId: rep.dataset.author, targetPostId: rep.dataset.reppost, what: "this post" });
      const vote = e.target.closest("[data-vote]");
      if (vote) return run(vote, async () => { await api.votePoll(vote.dataset.vote, vote.dataset.choice); after(); });
      const sv = e.target.closest("[data-save]");
      if (sv) {
        const on = sv.getAttribute("aria-pressed") !== "true";
        sv.setAttribute("aria-pressed", String(on)); sv.classList.toggle("on", on); sv.textContent = on ? "🔖 Saved" : "🔖 Save";
        api.savePost(sv.dataset.save, on).then(() => toast(on ? "Saved. Find it under Community → Saved." : "Removed from Saved.")).catch((err) => toast(err.message, "error"));
        return;
      }
      const pin = e.target.closest("[data-pin]");
      if (pin) return run(pin, async () => { await api.pinPost(pin.dataset.pin, pin.dataset.on === "true"); toast(pin.dataset.on === "true" ? "Pinned to the top of Discover." : "Unpinned."); after(); });
      const ed = e.target.closest("[data-editpost]");
      if (ed) {
        const bodyEl = $(`[data-body="${ed.dataset.editpost}"]`, root);
        if (!bodyEl || bodyEl.querySelector("textarea")) return;
        api.getPost(ed.dataset.editpost).then((full) => {
          bodyEl.innerHTML = val(html`<textarea rows="4" maxlength="1000" class="edit-area">${full.body}</textarea><span class="row" style="gap:6px;margin-top:6px"><button type="button" class="btn small" data-saveedit>Save</button><button type="button" class="btn small ghost" data-canceledit>Cancel</button></span>`);
          $("[data-canceledit]", bodyEl).addEventListener("click", () => after());
          $("[data-saveedit]", bodyEl).addEventListener("click", (ev) => run(ev.currentTarget, async () => { await api.editPost(full.id, $("textarea", bodyEl).value); toast("Post updated."); after(); }));
          $("textarea", bodyEl).focus();
        }).catch((err) => toast(err.message, "error"));
      }
    });
  }
  async function friendMap() {
    const rows = await api.listFriendships().catch(() => []);
    return new Map(rows.map((r) => [r.other_id, r.status]));
  }
  function composer(group = null) {
    return html`<div class="compose-modes"><button type="button" class="btn small secondary" data-cmode="post">✍️ Write a post</button><button type="button" class="btn small" data-cmode="question">❓ Ask the community a question</button></div>
      <form class="card composer" id="composer">
      <div class="composer-top">${avatar(state.profile)}<label for="postBody" class="visually-hidden">Write a post</label>
        <textarea id="postBody" name="body" rows="2" maxlength="1000" required placeholder="What are you wearing today, ${state.profile?.display_name || ""}?"></textarea></div>
      <div class="composer-more" id="composerMore">
        <div class="seg kinds" role="radiogroup" aria-label="Kind of post">${Object.entries(POST_KINDS).map(([k, [l]], i) => html`<label><input type="radio" name="kind" value="${k}" class="visually-hidden" ${i === 0 ? raw("checked") : ""}>${l}</label>`)}</div>
        <div class="composer-perfume"><div id="postPerfumePick"></div><div id="postPerfume" class="row" hidden></div></div>
        ${photoPicker("photo", null)}
        <div class="poll-edit" id="pollEdit" hidden><b class="small">Poll options</b>${[0, 1, 2, 3].map((i) => html`<input class="poll-in" maxlength="80" placeholder="Option ${i + 1}${i > 1 ? " (optional)" : ""}">`)}</div>
        <button type="button" class="btn small ghost" id="pollToggle">📊 Add a poll</button>
        <p class="hint" id="postWarn" hidden>Keep it on Swapfume: don't share emails, phone numbers or payment apps. Swapfume never involves money.</p>
        <div class="row between"><span class="small muted">${group ? html`Posting in ${group.emoji} ${group.name}` : html`Seen by members in ${myCountry().the}.`}</span><button class="btn" id="postSend">Post</button></div>
      </div></form>`;
  }
  function bindComposer(done, groupId = null) {
    const f = $("#composer"); if (!f) return;
    let perfume = null;
    const body = $("#postBody", f), more = $("#composerMore", f);
    const open = () => f.classList.add("open");
    body.addEventListener("focus", open);
    const defaultPh = body.placeholder;
    $$("[data-cmode]").forEach((b) => b.addEventListener("click", () => {
      const q = b.dataset.cmode === "question";
      const radio = $(`input[name=kind][value=${q ? "question" : "sotd"}]`, f); if (radio) radio.checked = true;
      body.placeholder = q ? "Ask one specific thing, e.g. “What's a vanilla that isn't sweet?”" : defaultPh;
      open(); body.focus();
    }));
    body.addEventListener("input", () => { $("#postWarn", f).hidden = !looksPrivate(body.value); });
    const showPerfume = () => {
      const box = $("#postPerfume", f);
      box.hidden = !perfume; $("#postPerfumePick", f).hidden = !!perfume;
      box.innerHTML = perfume ? val(html`<span class="post-perfume static" style="--tint:${tint(perfume)}"><span class="fam-dot" aria-hidden="true"></span><span><b>${perfume.name}</b> <span class="muted">${perfume.brand}</span></span></span><button type="button" class="btn small ghost" id="ppClear">Remove</button>`) : "";
      if (perfume) $("#ppClear", f).addEventListener("click", () => { perfume = null; showPerfume(); });
    };
    perfumePicker($("#postPerfumePick", f), (p) => { perfume = p; showPerfume(); }, { placeholder: "Tag a perfume (optional)" });
    bindPhotoPicker(more);
    const pick = $(".photo-pick input[type=file]", f);
    if (pick) {
      pick.multiple = true; $("[data-pname]", f).textContent = "Up to 4. Take one or choose from your photos";
      pick.addEventListener("change", () => { const n = Math.min(pick.files.length, 4); if (n > 1) { $("[data-ptitle]", f).textContent = `${n} photos added`; } });
    }
    $("#pollToggle", f).addEventListener("click", () => { const pe = $("#pollEdit", f); pe.hidden = !pe.hidden; $("#pollToggle", f).textContent = pe.hidden ? "📊 Add a poll" : "Remove the poll"; if (!pe.hidden) $(".poll-in", pe).focus(); });
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#postSend", f), async () => {
        const fd = new FormData(f), photo = fd.get("photo");
        const files = pick ? [...pick.files].slice(0, 4) : (photo && photo.size ? [photo] : []);
        const pollOn = !$("#pollEdit", f).hidden, poll = pollOn ? $$(".poll-in", f).map((x) => x.value.trim()).filter(Boolean) : null;
        if (pollOn && poll.length < 2) throw new Error("A poll needs at least 2 options.");
        await api.createPost({ kind: fd.get("kind"), body: body.value, perfumeId: perfume?.id, photoFile: files[0] || null, photoFiles: files.slice(1), groupId, poll });
        toast("Posted! ✨"); done();
      });
    });
  }

  // The Feed redirect to Discover happens once per visit, so the Feed tab still works afterwards.
  let feedRedirected = false;
  const feedSeen = () => { const was = feedRedirected; feedRedirected = true; return was; };
  async function pageCommunity() {
    const [posts, friends] = await Promise.all([api.listPosts({ scope: "feed" }), friendMap()]);
    const asks = [...friends.values()].filter((s) => s === "received").length, nFriends = [...friends.values()].filter((s) => s === "friends").length;
    // With few friends the Feed is nearly empty: start on Discover (everyone in your country) instead.
    if (nFriends < 3 && posts.filter((p) => p.author_id !== state.uid).length < 3 && !feedSeen()) return go("/discover");
    setView(html`<div class="page-head"><div class="eyebrow">Sharing is caring</div><h1>Community</h1><p>Your friends' scents of the day, discoveries and questions.</p></div>
      ${communityTabs("feed")}
      ${asks ? html`<a class="notice rose friend-ask" href="#/friends">${ADD_FRIEND} <span>You have <b>${asks}</b> friend request${asks > 1 ? "s" : ""} waiting.</span> <span class="grow"></span><span aria-hidden="true">›</span></a>` : ""}
      ${composer()}
      <div class="post-list" id="posts">${posts.length ? posts.map((p) => postCard(p, { friends }))
        : html`<div class="empty"><h3>Your feed is quiet</h3><p>${nFriends ? "Your friends haven't posted yet. Say hi with a post of your own!" : "Add some friends and their posts show up here. Find people on Discover."}</p><a class="btn secondary" href="#/discover">Go to Discover</a></div>`}</div>`);
    bindComposer(() => route());
    bindPosts($("#posts"));
  }

  async function pageDiscover() {
    const [posts, friends, wanted, fresh] = await Promise.all([api.listPosts({ scope: "discover" }), friendMap(), api.trendingWishes().catch(() => []),
      api.listItems({ tradeableOnly: true, excludeOwnerId: state.uid, country: myCC(), limit: 4 }).catch(() => [])]);
    // Questions nobody has answered yet, newest first (two weeks at most).
    const unanswered = posts.filter((p) => p.kind === "question" && !p.comment_count && p.author_id !== state.uid && Date.now() - new Date(p.created_at) < 14 * 864e5).slice(0, 3);
    setView(html`<div class="page-head"><div class="eyebrow">Sharing is caring</div><h1>Discover</h1><p>What perfume lovers in ${myCountry().the} are wearing, wanting and sharing.</p></div>
      ${communityTabs("discover")}
      ${composer()}
      ${unanswered.length ? html`<section class="disc-section needs-answer"><h2>❓ Needs an answer</h2><p class="small muted">Nobody has replied to these yet. Your answer could be the first!</p>
        <ul class="list card">${unanswered.map((p) => html`<li class="row between" style="gap:12px"><div class="row" style="gap:10px;align-items:flex-start">${avatar(p.author, "sm")}<div><div class="small muted">${p.author?.display_name || "A member"} asks</div><div>${p.body.length > 140 ? p.body.slice(0, 140) + "…" : p.body}</div></div></div><a class="btn small" href="#/post/${p.id}">Answer</a></li>`)}</ul></section>` : ""}
      ${wanted.length ? html`<section class="disc-section"><h2>Most wanted lately</h2>
        <div class="chip-scroll">${wanted.map((w) => html`<a class="post-perfume" href="#/perfume/${w.perfume.id}" style="--tint:${tint(w.perfume)}"><span class="fam-dot" aria-hidden="true"></span><span><b>${w.perfume.name}</b> <span class="muted">${w.perfume.brand}</span></span><span class="pill grey" title="Added to ${w.wanted} wishlist${w.wanted > 1 ? "s" : ""}">♥ ${w.wanted}</span></a>`)}</div></section>` : ""}
      ${fresh.length ? html`<section class="disc-section"><div class="row between"><h2>Just listed</h2><a href="#/browse" class="small">See all trades ›</a></div>
        <div class="grid">${fresh.map((i) => itemTile(i, { owner: true }))}</div></section>` : ""}
      <section class="disc-section"><h2>Posts from the community</h2>
      <div class="post-list" id="posts">${posts.length ? posts.map((p) => postCard(p, { friends }))
        : html`<div class="empty"><h3>No posts yet</h3><p>Be the first! Share your scent of the day, or ask a question above.</p></div>`}</div></section>`);
    bindComposer(() => route());
    bindPosts($("#posts"));
  }

  async function bindInviteCard() {
    const box = $("#invLink"); if (!box) return;
    const base = (window.APP_CONFIG.PUBLIC_SITE_URL || "https://swapfume.com/").replace(/\/?$/, "/");
    const code = await api.myInviteCode().catch(() => null);
    if (!code) { box.closest(".invite-card").hidden = true; return; }
    const link = `${base}?invite=${code}`; box.value = link;
    $("#invShare").addEventListener("click", async () => {
      const text = `Join me on Swapfume, a little community for swapping perfume samples. No money, ever 💐`;
      if (navigator.share) { try { await navigator.share({ title: "Swapfume", text, url: link }); return; } catch (e) { if (e.name === "AbortError") return; } }
      try { await navigator.clipboard.writeText(link); toast("Link copied!"); } catch (e) { box.select(); toast("Copy the link above."); }
    });
  }
  async function pageFriends() {
    const rows = await api.listFriendships();
    const by = (s) => rows.filter((r) => r.status === s).sort((a, b) => (a.other.display_name || "").localeCompare(b.other.display_name || ""));
    const received = by("received"), sent = by("sent"), friends = by("friends");
    const who = (r, actions) => html`<li class="friend-row">${avatar(r.other)}<div class="grow"><a href="#/u/${r.other_id}"><b>${r.other.display_name}</b></a><div class="small muted">${r.other.city || r.other.country || ""}</div></div><div class="row" style="gap:6px">${actions}</div></li>`;
    setView(html`<div class="page-head"><div class="eyebrow">Sharing is caring</div><h1>Friends</h1><p>Friends see each other's posts in their Feed. Only you can see your friends list.</p></div>
      ${communityTabs("friends")}
      <div class="card invite-card"><div><h3 style="margin:0 0 4px">Invite a friend 💐</h3><p class="small muted" style="margin:0">Share your link. When they join, you'll be friends straight away.</p></div>
        <div class="row" style="gap:8px;margin-top:10px"><input id="invLink" readonly aria-label="Your invite link" value="…" class="grow"><button class="btn small" id="invShare">Share</button></div></div>
      ${received.length ? html`<h2>Friend requests</h2><ul class="list card">${received.map((r) => who(r, html`<button class="btn small" data-accept="${r.other_id}">Accept</button><button class="btn small secondary" data-decline="${r.other_id}">Decline</button>`))}</ul>` : ""}
      <h2>Your friends ${friends.length ? html`<span class="muted small">(${friends.length})</span>` : ""}</h2>
      ${friends.length ? html`<ul class="list card">${friends.map((r) => who(r, html`<button class="btn small ghost" data-unfriend="${r.other_id}" data-name="${r.other.display_name}">Remove</button>`))}</ul>`
        : html`<div class="empty"><p>No friends yet. Tap <b>Add friend</b> on a post in Discover or on someone's profile.</p><a class="btn secondary" href="#/discover">Go to Discover</a></div>`}
      ${sent.length ? html`<h2>Requests you sent</h2><ul class="list card">${sent.map((r) => who(r, html`<button class="btn small ghost" data-unfriend="${r.other_id}">Cancel request</button>`))}</ul>` : ""}
      <form class="card find-member" id="fmForm" role="search" style="margin-top:24px">
        <h3 style="margin-top:0">Find someone you know</h3>
        <p class="small muted" style="margin-top:0">Type their full display name.</p>
        <div class="row" style="flex-wrap:nowrap"><input id="fmName" type="search" minlength="2" maxlength="40" required placeholder="Their display name" aria-label="Member's display name" style="flex:1"><button class="btn" id="fmGo">Find</button></div>
        <div id="fmOut" aria-live="polite"></div></form>`);
    bindInviteCard();
    $$("[data-accept]").forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.respondFriendRequest(b.dataset.accept, true); toast("You're now friends! 🎉"); route(); refreshSwapDot(); })));
    $$("[data-decline]").forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.respondFriendRequest(b.dataset.decline, false); toast("Request declined. They aren't told."); route(); refreshSwapDot(); })));
    $$("[data-unfriend]").forEach((b) => b.addEventListener("click", async () => {
      if (b.dataset.name && !(await confirmBox(`Remove ${b.dataset.name} as a friend?`, "You'll stop seeing each other's posts in your Feeds. They aren't told.", "Remove"))) return;
      run(b, async () => { await api.removeFriend(b.dataset.unfriend); route(); });
    }));
    $("#fmForm").addEventListener("submit", (e) => {
      e.preventDefault();
      run($("#fmGo"), async () => {
        const found = await api.findMembers($("#fmName").value);
        $("#fmOut").innerHTML = val(found.length ? html`<ul class="list" style="margin-top:12px">${found.map((m) => html`<li><a class="row" style="gap:10px;align-items:center;text-decoration:none;color:inherit" href="#/u/${m.id}">${avatar(m)}<span><b>${m.display_name}</b>${place(m) ? html` <span class="small muted">· ${place(m)}</span>` : ""}</span></a></li>`)}</ul>`
          : html`<p class="small muted" style="margin:12px 0 0">No member with that exact name. Check the spelling: it has to be their full display name.</p>`);
      });
    });
  }

  async function pagePost(id) {
    const [p, friends] = await Promise.all([api.getPost(id), friendMap()]);
    if (!p) return setView(html`<div class="empty"><h3>Post not found</h3><p>It may have been deleted.</p><a class="btn secondary" href="#/community">Back to Community</a></div>`);
    const canDel = (c) => c.user_id === state.uid || p.author_id === state.uid || state.profile?.is_admin;
    const commentLi = (c, reply = false) => html`<li class="${reply ? "reply" : ""}">${avatar(c.user)}<div class="grow"><div class="bubble"><a href="#/u/${c.user_id}"><b>${c.user?.display_name || "Former member"}</b></a> ${mentionText(c.body)}</div>
          <div class="msg-meta">${ago(c.created_at)} · <button type="button" class="linklike" data-reply="${c.id}" data-name="${c.user?.display_name || ""}">Reply</button>${canDel(c) ? html` · <button type="button" class="linklike" data-delc="${c.id}">Delete</button>` : ""}${c.user_id !== state.uid ? html` · <button type="button" class="linklike" data-repc="${c.id}" data-u="${c.user_id}">Report</button>` : ""}</div></div></li>`;
    setView(html`<a href="#/community" class="btn ghost small">&larr; Community</a>
      <div class="post-list" id="posts" style="margin-top:8px">${postCard(p, { friends, full: true })}</div>
      <section class="card comments" aria-labelledby="cmH"><h2 id="cmH" style="margin-top:0">Comments</h2>
        ${p.comments.length ? html`<ul class="comment-list">${p.comments.filter((c) => !c.parent_id).map((c) => html`${commentLi(c)}${p.comments.filter((r) => r.parent_id === c.id).map((r) => commentLi(r, true))}`)}</ul>`
          : html`<p class="muted small">No comments yet. Be the first!</p>`}
        <p class="small" id="replyTo" hidden></p>
        <form class="chat-form" id="cmForm"><label for="cmIn" class="visually-hidden">Write a comment</label>
          <textarea id="cmIn" rows="1" maxlength="600" required placeholder="Write a comment…"></textarea><button class="btn" id="cmSend">Send</button></form>
        <p class="hint" id="cmWarn" hidden>Keep it on Swapfume: don't share emails, phone numbers or payment apps.</p></section>`);
    bindPosts($("#posts"), () => (location.hash === `#/post/${id}` ? route() : null));
    const inp = $("#cmIn");
    inp.addEventListener("input", () => { $("#cmWarn").hidden = !looksPrivate(inp.value); });
    let replyTo = null;
    $$("[data-reply]").forEach((b) => b.addEventListener("click", () => {
      replyTo = b.dataset.reply; const rt = $("#replyTo");
      rt.hidden = false; rt.innerHTML = val(html`Replying to <b>${b.dataset.name}</b> · <button type="button" class="linklike" id="noReply">Cancel</button>`);
      $("#noReply").addEventListener("click", () => { replyTo = null; rt.hidden = true; });
      if (b.dataset.name && !inp.value) inp.value = `@${b.dataset.name.split(" ")[0]} `;
      inp.focus();
    }));
    $("#cmForm").addEventListener("submit", (e) => { e.preventDefault(); run($("#cmSend"), async () => { await api.commentPost(p.id, inp.value, replyTo); route(); }); });
    $$("[data-delc]").forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.deletePostComment(b.dataset.delc); route(); })));
    $$("[data-repc]").forEach((b) => b.addEventListener("click", () => {
      const c = p.comments.find((x) => String(x.id) === b.dataset.repc);
      reportDialog({ targetUserId: b.dataset.u, targetPostCommentId: b.dataset.repc, what: "this comment", prefill: `Comment: “${(c?.body || "").slice(0, 500)}”\n\nWhat's wrong: ` });
    }));
  }

  async function pageMeetups(params) {
    const past = params.get("past") === "1";
    const rows = await api.listEvents({ country: myCC(), past });
    const mine = rows.filter((e) => e.organizer_id === state.uid);
    setView(html`<div class="page-head"><div class="eyebrow">Sharing is caring</div><h1>Community meetups</h1>
        <p>Perfume lovers getting together in ${myCountry().the}: bring what you'd like to share, sniff new things, decant for each other and swap. No money, ever.</p></div>
      ${communityTabs("meetups")}
      <div class="row" style="margin-bottom:16px"><a class="btn" href="#/meetup/new">Organize a meetup</a>
          <a class="btn ghost" href="#/meetups${past ? "" : "?past=1"}">${past ? "Upcoming meetups" : "Past meetups"}</a></div>
      ${rows.length ? html`<div class="meetup-list">${rows.map(meetupCard)}</div>`
        : html`<div class="empty"><h3>${past ? "No past meetups yet" : "No meetups planned yet"}</h3><p>${past ? "" : "Be the first! Pick a café or park, a date, and invite the community."}</p>${past ? "" : html`<a class="btn" href="#/meetup/new">Organize a meetup</a>`}</div>`}
      ${mine.length && !past ? html`<p class="small muted" style="margin-top:14px">You're organizing ${mine.length} of these.</p>` : ""}`);
  }

  async function pageMeetup(id) {
    const e = await api.getEvent(id);
    if (!e) return setView(html`<div class="empty"><h3>Meetup not found</h3><p>It may have been removed.</p><a class="btn secondary" href="#/meetups">All meetups</a></div>`);
    const isOrg = e.organizer_id === state.uid, iGo = e.attendees.some((a) => a.user_id === state.uid);
    const going = e.attendees.length, full = e.max_people && going >= e.max_people;
    const over = new Date(e.starts_at) < new Date(Date.now() - 6 * 3600e3), open = e.status === "active" && !over;
    const elsewhere = e.country_code !== myCC();
    const link = `${SITE_URL}#/meetup/${e.id}`;
    setView(html`<div class="card meetup-page">
        <div class="eyebrow">Community meetup${e.status === "cancelled" ? " · cancelled" : over ? " · past" : ""}</div>
        <h1 style="margin-top:4px">${e.title}</h1>
        ${e.is_hidden ? html`<div class="notice rose">An admin has hidden this meetup. Only you${isOrg ? "" : " (admin)"} can see it.</div>` : ""}
        ${e.status === "cancelled" ? html`<div class="notice rose">The organizer cancelled this meetup.</div>` : ""}
        <ul class="facts">
          <li>${CAL_ICON} <b>${fmtWhen(e.starts_at)}</b></li>
          <li>${PIN} <span><b>${e.place}</b>, ${e.city}${elsewhere ? html` · ${Util.country(e.country_code).name}` : ""}</span></li>
          <li>${avatar(e.organizer)} <span>Organized by <a href="#/u/${e.organizer_id}">${e.organizer?.display_name || "a former member"}</a></span></li>
          <li><b>${going}</b> going${e.max_people ? ` · up to ${e.max_people} people` : ""}</li></ul>
        ${e.description ? html`<p class="meetup-desc">${e.description}</p>` : ""}
        <div class="row" style="margin-top:12px">
          ${isOrg ? (open ? html`<a class="btn secondary" href="#/meetup/${e.id}/edit">Edit</a><button class="btn ghost" id="cancelEv">Cancel meetup</button>` : "")
            : open && !elsewhere ? (iGo ? html`<span class="pill ok" style="align-self:center">You're going</span><button class="btn ghost" id="notGoing">I can't go anymore</button>`
              : full ? html`<span class="pill grey" style="align-self:center">This meetup is full</span>` : html`<button class="btn" id="going">I'm going</button>`)
            : elsewhere ? html`<p class="muted small">This meetup is in ${Util.country(e.country_code).the}.</p>` : ""}
          <button class="btn ghost" id="shareEv">Share link</button>
          ${!isOrg ? html`<button class="btn ghost" id="repEv">Report</button>` : ""}</div>
      </div>
      <div class="card"><h3>Before you go</h3>${MEETUP_RULES}</div>
      <div class="card"><h3>Who's going</h3>
        ${going ? html`<div class="row" style="gap:10px">${e.attendees.map((a) => html`<a class="attendee" href="#/u/${a.user_id}">${avatar(a.user)}<span>${a.user?.display_name || "Member"}${a.user_id === e.organizer_id ? " (organizer)" : ""}</span></a>`)}</div>` : html`<p class="muted small">Nobody yet.</p>`}</div>
      <div class="card"><h3>Comments</h3>
        ${e.comments.length ? html`<ul class="list">${e.comments.map((c) => html`<li><div class="row between"><span>${avatar(c.user)} <b>${c.user?.display_name || "Former member"}</b> <span class="small muted">· ${fmtDate(c.created_at)}</span></span>
          ${c.user_id === state.uid || isOrg || state.profile.is_admin ? html`<button class="btn small ghost" data-delc="${c.id}">Remove</button>` : ""}</div><p style="margin:4px 0 0">${c.body}</p></li>`)}</ul>`
          : html`<p class="muted small">No comments yet. Say what you're bringing, or ask a question!</p>`}
        ${e.status === "active" ? html`<form id="comForm" class="row" style="margin-top:10px;align-items:flex-end;flex-wrap:nowrap"><div class="grow"><label for="comIn" class="visually-hidden">Comment</label>
          <input id="comIn" type="text" maxlength="600" required placeholder="I'm bringing Baccarat Rouge and empty 5 ml vials!"></div><button class="btn" id="comSend">Post</button></form>` : ""}</div>
      <p><a href="#/meetups">← All meetups</a></p>`);
    const on = (sel, f) => { const b = $(sel); if (b) b.addEventListener("click", () => f(b)); };
    on("#going", (b) => run(b, async () => { await api.joinEvent(e.id, true); toast("See you there! 💐"); route(); }));
    on("#notGoing", (b) => run(b, async () => { await api.joinEvent(e.id, false); toast("Okay — you're no longer on the list."); route(); }));
    on("#cancelEv", async () => { if (await confirmBox("Cancel this meetup?", "Everyone who said they're going will see it's cancelled. This can't be undone.", "Cancel meetup")) run(null, async () => { await api.cancelEvent(e.id); toast("Meetup cancelled."); route(); }); });
    on("#shareEv", async () => {
      const text = `${e.title} — ${fmtWhen(e.starts_at)}, ${e.place}, ${e.city}. A Swapfume community meetup (sharing is caring, no money).`;
      try { if (navigator.share) { await navigator.share({ title: e.title, text, url: link }); return; } } catch (err) { if (err?.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(`${text} ${link}`); toast("Link copied — paste it anywhere."); } catch (err) { toast(link); }
    });
    on("#repEv", () => reportDialog({ targetUserId: e.organizer_id, what: `the meetup “${e.title}”` }));
    $$("[data-delc]").forEach((b) => b.addEventListener("click", () => run(b, async () => { await api.deleteEventComment(b.dataset.delc); route(); })));
    const cf = $("#comForm");
    if (cf) cf.addEventListener("submit", (ev) => { ev.preventDefault(); run($("#comSend"), async () => { await api.commentEvent(e.id, $("#comIn").value); route(); }); });
  }

  // Organize (new) or edit a meetup.
  async function pageMeetupForm(id) {
    const e = id ? await api.getEvent(id) : null;
    if (id && (!e || e.organizer_id !== state.uid)) return setView(html`<div class="empty"><h3>Only the organizer can edit this meetup</h3><a class="btn secondary" href="#/meetups">All meetups</a></div>`);
    const pad = (n) => String(n).padStart(2, "0");
    const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const def = new Date(Date.now() + 7 * 864e5); def.setHours(14, 0, 0, 0);
    setView(html`<div class="page-head"><div class="eyebrow">Sharing is caring</div><h1>${e ? "Edit meetup" : "Organize a meetup"}</h1>
        <p>Invite perfume lovers in ${myCountry().the} to meet, share and swap. Pick a public place — a café, a park, a library.</p></div>
      <form class="card" id="evForm">
        <div class="field"><label for="evTitle">Title</label><input id="evTitle" required minlength="3" maxlength="100" value="${e?.title || ""}" placeholder="Sunday sniff & swap picnic"></div>
        <div class="two field"><div><label for="evWhen">Date and time</label><input id="evWhen" type="datetime-local" required min="${local(new Date())}" value="${local(e ? new Date(e.starts_at) : def)}"></div>
          <div><label for="evMax">Maximum people <span class="muted">(optional)</span></label><input id="evMax" type="number" min="2" max="500" inputmode="numeric" value="${e?.max_people ?? ""}" placeholder="e.g. 12"></div></div>
        <div class="two field"><div><label for="evCity">City</label><input id="evCity" required minlength="2" maxlength="80" value="${e?.city ?? state.profile.city ?? ""}" placeholder="Brooklyn, NY"></div>
          <div><label for="evPlace">Public place</label><input id="evPlace" required minlength="3" maxlength="200" value="${e?.place || ""}" placeholder="Café name or park, and a meeting spot"></div></div>
        <div class="field"><label for="evDesc">What's the plan? <span class="muted">(optional)</span></label><textarea id="evDesc" maxlength="2000" placeholder="Bring a few samples to share and some empty vials. I'll bring blotter strips and a funnel kit. Beginners welcome!">${e?.description || ""}</textarea></div>
        <div class="notice ok" style="margin-bottom:14px"><b>Meetup rules</b>${MEETUP_RULES}</div>
        <div class="row"><button class="btn" id="evSave">${e ? "Save changes" : "Publish meetup"}</button><a class="btn ghost" href="${e ? `#/meetup/${e.id}` : "#/meetups"}">Cancel</a></div>
      </form>`);
    $("#evForm").addEventListener("submit", (ev) => {
      ev.preventDefault();
      run($("#evSave"), async () => {
        const newId = await api.saveEvent(e?.id, { title: $("#evTitle").value, description: $("#evDesc").value, city: $("#evCity").value, place: $("#evPlace").value, starts_at: $("#evWhen").value, max_people: $("#evMax").value });
        toast(e ? "Meetup updated." : "Your meetup is published! Share the link so people can find it."); go(`/meetup/${newId}`);
      });
    });
  }


  // ---------- Messages (migration 020) ----------
  // Only between the two people in a swap or gift, or about a listing ("Ask a question"). Never addresses or money.
  const CHAT_ICON = raw(`<svg class="ico-inline" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg>`);
  const fmtTime = (d) => new Date(d).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const looksPrivate = (t) => /[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(t) || /(\+?\d[\d\s().-]{8,}\d)/.test(t) || /\b(venmo|paypal|zelle|cash ?app|revolut)\b/i.test(t);
  function chatListHtml(t) {
    const other = t.user_a === state.uid ? t.b : t.a, on = other?.display_name || "Former member";
    if (!t.messages.length) return html`<p class="muted small" style="margin:0">No messages yet. Say hi! 👋</p>`;
    const lastMine = [...t.messages].reverse().find((m) => m.sender_id === state.uid);
    const lastIsMine = t.messages[t.messages.length - 1]?.sender_id === state.uid;
    const seen = lastIsMine && lastMine && t.other_read_at && t.other_read_at >= lastMine.created_at;
    return t.messages.map((m) => {
      const mine = m.sender_id === state.uid;
      return html`<div class="msg ${mine ? "me" : "them"}">
        ${m.photo_url ? html`<a class="msg-photo" href="${m.photo_url}" target="_blank" rel="noopener"><img src="${m.photo_url}" alt="Photo from ${mine ? "you" : on}" loading="lazy"></a>` : ""}
        ${m.body ? html`<div class="bubble">${m.body}</div>` : ""}
        <div class="msg-meta">${mine ? "You" : on} · ${fmtTime(m.created_at)}${!mine && m.sender_id ? html` · <button type="button" class="linklike" data-repmsg="${m.id}">Report</button>` : ""}${mine && m === lastMine && seen ? html` · <span class="seen">Seen</span>` : ""}</div></div>`;
    });
  }
  function chatHtml(t) {
    const other = t.user_a === state.uid ? t.b : t.a;
    const on = other?.display_name || "Former member";
    return html`<div class="chat" data-thread="${t.id}">
      <div class="chat-list" id="chatList" aria-live="polite">${chatListHtml(t)}</div>
      <p class="chat-typing" id="chatTyping" hidden>${on} is typing…</p>
      <div class="chat-photo-preview" id="chatPhotoPrev" hidden><img alt=""><button type="button" class="linklike" id="chatPhotoX">Remove photo</button></div>
      <form class="chat-form" id="chatForm"><label for="chatIn" class="visually-hidden">Message to ${on}</label>
        <label class="btn secondary chat-photo-btn" title="Add a photo">${CAMERA}<span class="visually-hidden">Add a photo</span><input type="file" id="chatPhoto" accept="image/*" class="visually-hidden"></label>
        <textarea id="chatIn" rows="2" maxlength="1000" placeholder="Write to ${on}…"></textarea>
        <button class="btn" id="chatSend">Send</button></form>
      <p class="hint" id="chatWarn" hidden>Keep it on Swapfume: don't share emails, phone numbers or payment apps. Swapfume never involves money.</p>
    </div>`;
  }
  function bindReports(t) {
    const other = t.user_a === state.uid ? t.b : t.a, on = other?.display_name || "Former member";
    $$("[data-repmsg]").forEach((b) => b.addEventListener("click", () => {
      const m = t.messages.find((x) => String(x.id) === b.dataset.repmsg);
      reportDialog({ targetUserId: other?.id, what: `a message from ${on}`, prefill: `Message: “${(m?.body || "(photo)").slice(0, 600)}”\n\nWhat's wrong: ` });
    }));
  }
  function bindChat(t, { refresh, watcher }) {
    const list = $("#chatList"); if (list) list.scrollTop = list.scrollHeight;
    const inp = $("#chatIn"), warn = $("#chatWarn"), pick = $("#chatPhoto"), prev = $("#chatPhotoPrev");
    let photo = null;
    const showPhoto = (f) => {
      photo = f; prev.hidden = !f;
      if (f) { const r = new FileReader(); r.onload = () => { prev.querySelector("img").src = r.result; }; r.readAsDataURL(f); }
      else { prev.querySelector("img").removeAttribute("src"); pick.value = ""; }
    };
    if (inp) inp.addEventListener("input", () => { warn.hidden = !looksPrivate(inp.value); watcher?.typing(); });
    if (inp) inp.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) $("#chatForm").requestSubmit(); });
    if (pick) pick.addEventListener("change", () => showPhoto(pick.files[0] || null));
    $("#chatPhotoX")?.addEventListener("click", () => showPhoto(null));
    const f = $("#chatForm");
    if (f) f.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!inp.value.trim() && !photo) { inp.focus(); return; }
      run($("#chatSend"), async () => { await api.sendMessage(t.id, inp.value, photo); inp.value = ""; showPhoto(null); warn.hidden = true; await refresh(); inp.focus(); });
    });
    bindReports(t);
    if (t.messages.some((m) => m.sender_id !== state.uid)) api.markThreadRead(t.id).then(refreshSwapDot).catch(() => {});
  }
  // A chat inside a card. New messages, "Seen" and "typing…" arrive live (Supabase Realtime);
  // a quiet check every 30 seconds covers the rest. Only the message list redraws, never the box you type in.
  async function mountChat(host, threadId) {
    let t = await api.getThread(threadId);
    if (!t || !host.isConnected) return;
    let typingTimer = null;
    const refresh = async () => {
      const fresh = await api.getThread(threadId);
      const list = $("#chatList", host);
      if (!fresh || !list || !host.isConnected) return;
      const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
      t = fresh; list.innerHTML = val(chatListHtml(t)); bindReports(t);
      if (nearBottom) list.scrollTop = list.scrollHeight;
      if (t.messages.some((m) => m.sender_id !== state.uid)) api.markThreadRead(t.id).then(refreshSwapDot).catch(() => {});
    };
    const watcher = api.watchThread(threadId, {
      onMessage: () => { const ty = $("#chatTyping", host); if (ty) ty.hidden = true; refresh().catch(() => {}); },
      onRead: (at) => { t.other_read_at = at; const list = $("#chatList", host); if (list) { list.innerHTML = val(chatListHtml(t)); bindReports(t); list.scrollTop = list.scrollHeight; } },
      onTyping: () => { const ty = $("#chatTyping", host); if (!ty) return; ty.hidden = false; clearTimeout(typingTimer); typingTimer = setTimeout(() => { ty.hidden = true; }, 4000); }
    });
    host.innerHTML = val(chatHtml(t)); bindChat(t, { refresh, watcher });
    const timer = setInterval(() => {
      if (!host.isConnected) { clearInterval(timer); watcher.stop(); return; }
      if (!document.hidden) refresh().catch(() => {});
    }, 30000);
    // Leaving the page: stop listening.
    window.addEventListener("hashchange", function off() { if (!host.isConnected) { clearInterval(timer); watcher.stop(); window.removeEventListener("hashchange", off); } });
  }

  async function pageChat(id) {
    const t = await api.getThread(id);
    if (!t) return setView(html`<div class="empty"><h3>Conversation not found</h3><a class="btn secondary" href="#/messages">All messages</a></div>`);
    const other = t.user_a === state.uid ? t.b : t.a;
    setView(html`<a href="#/messages" class="btn ghost small">&larr; All messages</a>
      <div class="page-head" style="margin-top:8px"><div class="row" style="gap:10px;align-items:center">${avatar(other)}<h1 style="margin:0">${other ? html`<a href="#/u/${other.id}" style="color:inherit">${other.display_name}</a>` : "Former member"}</h1></div>
        <p class="muted">${t.kind === "swap" ? html`About your ${t.swap?.is_gift ? "gift" : "swap"} · <a href="#/swap/${t.swap_id}">Open it</a>` : t.perfume ? html`About their <a href="#/perfume/${t.perfume.id}">${pTitle(t.perfume)}</a>` : "About a listing"}</p></div>
      <div class="card" id="chatHost"></div>`);
    await mountChat($("#chatHost"), t.id);
  }

  async function pageMessages() {
    const ts = await api.listThreads();
    setView(html`${swapsTabs("messages")}
      <div class="page-head"><h1>Messages</h1><p>Your conversations about swaps, gifts and listings.</p></div>
      ${ts.length ? html`<ul class="list card">${ts.map((t) => {
        const other = t.user_a === state.uid ? t.b : t.a;
        const about = t.kind === "swap" ? (t.swap?.is_gift ? "Gift" : "Swap") : t.perfume ? pTitle(t.perfume) : "Listing";
        return html`<li><a class="swap-row" href="#/chat/${t.id}">${avatar(other)}<div class="grow"><div class="title">${other?.display_name || "Former member"} <span class="small muted">· ${about}</span></div>
          <div class="small muted ellipsis">${t.last ? (t.last.sender_id === state.uid ? "You: " : "") + t.last.body : ""}</div></div>
          ${t.unread ? html`<span class="pill rose">New</span>` : html`<span class="small muted">${t.last ? fmtDate(t.last.created_at) : ""}</span>`}</a></li>`;
      })}</ul>` : html`<div class="empty"><h3>No messages yet</h3><p>Message someone from a swap or gift, or tap <b>Ask a question</b> on a listing.</p></div>`}`);
  }
  function swapsTabs(active) {
    return html`<div class="tabs" role="tablist" style="margin-bottom:8px"><a role="tab" class="tablink" href="#/swaps" aria-selected="${active === "swaps"}">Swaps</a><a role="tab" class="tablink" href="#/messages" aria-selected="${active === "messages"}">Messages<span class="dot" data-msgdot hidden></span></a></div>`;
  }

  // ---------- "Paste your list": add many perfumes at once ----------
  async function pageImport() {
    setView(html`<a href="#/collection" class="btn ghost small">&larr; My collection</a>
      <div class="page-head" style="margin-top:8px"><h1>Add your list</h1><p>Paste your perfumes — one per line, any order. Add the size or amount if you like: <i>"YSL Libre EDP 10ml decant"</i>, <i>"Santal 33 sample x2"</i>, <i>"Aventus"</i>.</p></div>
      <div class="card">
        <label for="impText">Your list</label>
        <textarea id="impText" rows="9" placeholder="Baccarat Rouge 540 sample&#10;Le Labo Santal 33 10ml decant&#10;Delina PDM full bottle&#10;…"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn" id="impGo">Find my perfumes</button>
          <label class="btn secondary" id="impPhotoBtn">${CAMERA}<span>Take a photo</span><input type="file" id="impPhoto" accept="image/*" class="visually-hidden"></label>
          <label class="btn ghost">Upload a file (.txt or .csv)<input type="file" id="impFile" accept=".txt,.csv,text/plain,text/csv" class="visually-hidden"></label></div>
        <p class="hint" style="margin:8px 0 0">📷 <b>Take a photo</b> of your shelf, a few bottles or one bottle with the labels showing — AI reads them for you. You check every match before anything is added. Up to 10 photos a day.</p>
        <details class="small" style="margin-top:12px"><summary><b>Your list is on Fragrantica?</b></summary>
          <p>Fragrantica doesn't offer a download, but copying works: open your collection there (<b>“I have”</b>), select the list of perfumes on the page, copy it (<b>Cmd+C</b> / <b>Ctrl+C</b>), and paste it above. Extra words are fine — Swapfume picks out the perfume names, and you check every match before anything is added.</p></details>
      </div>
      <div id="impOut"></div>`);
    let catalog = null, matcher = null;
    let mine = new Map();
    const aiGuesses = new Set(); // lines the AI only guessed from a photo: always shown as "not sure"
    const ensure = async () => {
      if (!matcher) { catalog = await api.catalogIndex(); matcher = Util.catalogMatcher(catalog); }
      mine = new Map((await api.listItems({ ownerId: state.uid })).map((i) => [i.perfume_id, i]));
    };
    let last = {}; try { last = JSON.parse(sessionStorage.getItem("swapfume_last_add") || "{}"); } catch (e) { /* ignore */ }
    const defSize = ["sample", "decant", "full"].includes(last.size) ? last.size : "sample";
    const review = (lines) => {
      const rows = lines.map(Util.parseListLine).filter(Boolean).slice(0, 200).map((l) => ({ l, cands: matcher(l) }));
      const found = rows.filter((r) => r.cands.length && r.cands[0].score >= 0.8 && !aiGuesses.has(r.l.raw)).length;
      // Possible duplicates: the same perfume twice in the list, or one you already have.
      const firstLine = new Map();
      rows.forEach((r, k) => {
        const pid = r.cands[0]?.p.id; if (!pid) return;
        if (firstLine.has(pid)) r.dupOf = firstLine.get(pid) + 1; else firstLine.set(pid, k);
        if (mine.has(pid)) r.have = mine.get(pid);
      });
      $("#impOut").innerHTML = val(rows.length ? html`<div class="card"><h3>Check your matches</h3>
        <p class="small muted">${found} of ${rows.length} matched for sure. Check the others, change anything that's wrong, or untick a line to skip it.</p>
        <label class="switch small"><input type="checkbox" id="impTrade" ${last.tradeable === false ? "" : raw("checked")}> Mark all as open to swap or gift</label>
        <ul class="list imp-list">${rows.map((r, k) => {
          const sure = r.cands.length && r.cands[0].score >= 0.8 && !aiGuesses.has(r.l.raw), size = r.l.size || defSize;
          return html`<li class="imp-row ${sure ? "sure" : r.cands.length ? "maybe" : "none"}" data-k="${k}">
            <label class="imp-use"><input type="checkbox" data-use ${r.cands.length && !r.dupOf && !r.have ? raw("checked") : r.cands.length ? "" : raw("disabled")}><span class="small muted">“${r.l.raw}”</span></label>
            ${r.dupOf ? html`<p class="hint dup-hint" style="margin:0">Possible duplicate: same perfume as line ${r.dupOf}. Unticked — tick it if it's a second one.</p>` : ""}
            ${r.have ? html`<p class="hint dup-hint" style="margin:0">Already in your collection (${SIZE_LABEL[r.have.size].toLowerCase()}). Unticked — tick it to add another listing.</p>` : ""}
            ${r.cands.length ? html`<div class="imp-fields">
                <select data-pick aria-label="Perfume for line ${k + 1}">${r.cands.map((c, j) => html`<option value="${c.p.id}" ${j === 0 ? raw("selected") : ""}>${c.p.brand} — ${c.p.name} (${c.p.concentration})${!sure && j === 0 ? " ?" : ""}</option>`)}</select>
                <select data-size aria-label="Size">${["sample", "decant", "full"].map((s) => html`<option value="${s}" ${s === size ? raw("selected") : ""}>${SIZE_LABEL[s]}</option>`)}</select>
                <input data-qty type="number" min="1" max="99" value="${r.l.quantity}" aria-label="How many" title="How many">
                <input data-vol type="number" min="0.5" max="1000" step="0.5" value="${r.l.volume_ml ?? ""}" placeholder="ml" aria-label="Volume in ml"></div>
                ${sure ? "" : html`<p class="hint" style="margin:4px 0 0">Not sure — is this the right one? Pick another from the list, or untick to skip.</p>`}`
              : html`<p class="hint" style="margin:4px 0 0">Not in the catalog yet. <a href="#/request?name=${encodeURIComponent(r.l.text)}" target="_blank" rel="noopener">Suggest it</a> — then add it once it's approved.</p>`}
          </li>`;
        })}</ul>
        <div class="row" style="margin-top:12px"><button class="btn" id="impAdd">Add to my collection</button><span class="small muted" id="impCount"></span></div></div>`
        : html`<div class="empty"><p>Nothing to look up — paste at least one perfume.</p></div>`);
      const count = () => { const n = $$("#impOut [data-use]:checked").length; $("#impCount").textContent = `${n} perfume${n === 1 ? "" : "s"} selected`; $("#impAdd").disabled = !n; };
      if (!rows.length) return;
      $$("#impOut [data-use]").forEach((c) => c.addEventListener("change", count)); count();
      $("#impAdd").addEventListener("click", () => run($("#impAdd"), async () => {
        const trade = $("#impTrade").checked;
        const picks = $$("#impOut .imp-row").filter((li) => $("[data-use]", li)?.checked).map((li) => {
          const size = $("[data-size]", li).value, qty = Math.max(1, Math.min(99, Math.round(Number($("[data-qty]", li).value) || 1)));
          return { perfume_id: Number($("[data-pick]", li).value), size, quantity: qty, volume_ml: $("[data-vol]", li).value || null, fill_pct: size === "full" ? 100 : 50, tradeable: trade, note: "" };
        });
        let added = 0;
        for (const d of picks) { await api.addItem(d, null); added++; $("#impAdd").textContent = `Adding… ${added}/${picks.length}`; }
        try { sessionStorage.setItem("swapfume_last_add", JSON.stringify({ size: picks[picks.length - 1]?.size, quantity: 1, tradeable: trade })); } catch (e) { /* ignore */ }
        toast(`Added ${added} perfume${added === 1 ? "" : "s"} to your collection. 💐`); go("/collection");
      }));
    };
    const runIt = (text) => run($("#impGo"), async () => { await ensure(); review(String(text || "").split(/\r?\n/)); $("#impOut").scrollIntoView({ behavior: "smooth", block: "start" }); });
    $("#impGo").addEventListener("click", () => runIt($("#impText").value));
    $("#impPhoto").addEventListener("change", (e) => {
      const f = e.target.files[0]; if (!f) return;
      e.target.value = "";
      run($("#impGo"), async () => {
        $("#impGo").textContent = "Reading your photo…";
        const found = await api.identifyPerfumes(f);
        $("#impGo").textContent = "Find my perfumes";
        if (!found.length) { toast("We couldn't spot any perfume labels. Try a closer photo with the labels facing the camera.", "error"); return; }
        const lines = found.map((p) => [p.brand, p.name, p.concentration, p.size && p.size !== "unknown" ? p.size : ""].filter(Boolean).join(" "));
        found.forEach((p, k) => { if (p.confidence === "low") aiGuesses.add(lines[k]); });
        const box = $("#impText"); box.value = (box.value.trim() ? box.value.trim() + "\n" : "") + lines.join("\n");
        toast(`Found ${found.length} perfume${found.length === 1 ? "" : "s"} in your photo. Check them below.`);
        await ensure(); review(box.value.split(/\r?\n/)); $("#impOut").scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });
    $("#impFile").addEventListener("change", (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > 500000) { toast("That file is too big. Try a shorter list.", "error"); return; }
      const r = new FileReader();
      r.onload = () => { $("#impText").value = String(r.result || ""); runIt(r.result); };
      r.readAsText(f);
    });
  }
  // ---------- Router ----------
  const routes = [
    [/^\/$/, pageHome, "home"],
    [/^\/browse$/, pageBrowse, "browse"],
    [/^\/catalog$/, pageCatalog, "browse"],
    [/^\/collection$/, pageCollection, "collection"],
    [/^\/collection\/import$/, pageImport, "collection"],
    [/^\/perfume\/(\d+)$/, pagePerfume, "browse"],
    [/^\/request$/, pageRequest, "collection"],
    [/^\/u\/([\w-]+)$/, pageUser, ""],
    [/^\/propose\/([\w-]+)$/, pagePropose, "home"],
    [/^\/gift\/([\w-]+)$/, (id) => pagePropose(id, null, true), "home"],
    [/^\/ask\/(\d+)$/, pageAskGift, "home"],
    [/^\/swaps$/, pageSwaps, "swaps"],
    [/^\/swap\/(\d+)$/, pageSwap, "swaps"],
    [/^\/messages$/, pageMessages, "swaps"],
    [/^\/chat\/(\d+)$/, pageChat, "swaps"],
    [/^\/me$/, pageMe, "me"],
    [/^\/notifications$/, pageNotifications, "notifications"],
    [/^\/community$/, pageCommunity, "community"],
    [/^\/discover$/, pageDiscover, "community"],
    [/^\/friends$/, pageFriends, "community"],
    [/^\/post\/(\d+)$/, pagePost, "community"],
    [/^\/meetups$/, pageMeetups, "community"],
    [/^\/circles$/, pageCircles, "community"],
    [/^\/groups$/, pageGroups, "community"],
    [/^\/saved$/, pageSaved, "community"],
    [/^\/search$/, pageSearch, "community"],
    [/^\/group\/new$/, () => pageGroupNew(), "community"],
    [/^\/group\/(\d+)$/, pageGroup, "community"],
    [/^\/circle\/new$/, () => pageCircleNew(), "community"],
    [/^\/circle\/(\d+)$/, pageCircle, "community"],
    [/^\/meetup\/new$/, () => pageMeetupForm(null), "community"],
    [/^\/meetup\/(\d+)\/edit$/, (id) => pageMeetupForm(id), "community"],
    [/^\/meetup\/(\d+)$/, pageMeetup, "community"],
    [/^\/admin$/, pageAdmin, "me"]
  ];
  // Pages anyone can open, signed in or not.
  const publicRoutes = [
    [/^\/privacy$/, () => pageLegal("privacy")],
    [/^\/terms$/, () => pageLegal("terms")],
    [/^\/support$/, () => pageLegal("support")],
    [/^\/decanting$/, pageDecanting],
    [/^\/mission$/, pageMission],
    [/^\/add-country$/, pageAddCountry],
    [/^\/forgot$/, pageForgot],
    [/^\/confirm-email$/, () => pageResendConfirm(new URLSearchParams((location.hash.split("?")[1]) || ""))],
    [/^\/reset-password$/, pageResetPassword]
  ];
  let routeToken = 0;
  async function route() {
    const token = ++routeToken;
    const [path, qs] = (location.hash.slice(1) || "/").split("?");
    const params = new URLSearchParams(qs || "");
    if (modal.open) modal.close();
    const signedIn = !!state.uid;
    $("#topbar").hidden = !signedIn; $("#tabbar").hidden = !signedIn;
    $("#demoBanner").hidden = api.mode !== "demo" || !signedIn;
    const pub = publicRoutes.find(([re]) => re.test(path));
    if (pub) {
      document.body.classList.toggle("signed-out", !signedIn);
      $$("[data-nav]").forEach((a) => a.classList.toggle("active", path !== "/reset-password" && a.dataset.nav === "me"));
      await pub[1](); view.focus({ preventScroll: true }); window.scrollTo(0, 0); setTitle(); return;
    }
    if (!signedIn) { document.title = HOME_TITLE; await pageWelcome(); return; }
    document.body.classList.remove("signed-out");
    if (!state.profile) { setView(html`<div class="empty"><h3>We couldn't load your profile</h3><p>Please sign out and in again. If it keeps happening, contact ${CFG.SUPPORT_EMAIL}.</p><button class="btn secondary" id="so">Sign out</button></div>`); $("#so").onclick = () => api.signOut(); return; }
    if (state.profile?.is_banned) { setView(html`<div class="empty"><h3>Your account is suspended</h3><p>An admin has suspended this account. If you think this is a mistake, email ${CFG.SUPPORT_EMAIL}.</p><button class="btn secondary" id="so">Sign out</button></div>`); $("#so").onclick = () => api.signOut(); return; }
    if (!state.profile.adult_confirmed_at) { pageAgeGate(); return; }
    const hit = routes.find(([re]) => re.test(path)) || routes[0];
    const m = path.match(hit[0]) || [];
    $$("[data-nav]").forEach((a) => a.classList.toggle("active", a.dataset.nav === hit[2]));
    markEntering();
    loading();
    try {
      if (m[1]) await hit[1](decodeURIComponent(m[1]), params); else await hit[1](params);
    } catch (e) {
      console.error(e);
      if (token === routeToken) setView(html`<div class="empty"><h3>Something went wrong</h3><p>${e.message}</p><a class="btn secondary" href="#/">Back home</a></div>`);
    }
    if (token === routeToken) { view.focus({ preventScroll: true }); window.scrollTo(0, 0); setTitle(); }
    refreshSwapDot();
  }

  async function onAuth(noRoute) {
    state.uid = api.currentUserId();
    state.profile = state.uid ? await api.getProfile(state.uid) : null;
    if (state.uid && api.mode === "demo") {
      $("#demoBanner").innerHTML = val(html`Demo mode — signed in as <b>${state.profile?.display_name}</b>. Data stays in this browser. <button id="switchUser">Switch member</button>`);
      $("#switchUser").addEventListener("click", () => go("/me"));
    }
    if (api.mode === "demo" && api.demoWasRefreshed()) toast("Demo data was refreshed for the bigger catalog.");
    if (state.uid && sessionStorage.getItem("swapfume_new")) { sessionStorage.removeItem("swapfume_new"); location.hash = "/"; }
    watchNotifications(); notifCount = 0;
    if (state.uid) startPush(false);
    const inv = state.uid && state.profile?.adult_confirmed_at && pendingInvite();
    if (inv) {
      try { localStorage.removeItem("swapfume_invite"); } catch (e) { /* ignore */ }
      api.claimInvite(inv).then((name) => { if (name) toast(`You and ${name} are now friends 💐`); }).catch(() => {});
    }
    if (noRoute !== true) route();
  }

  window.addEventListener("hashchange", route);
  // The top bar gets a soft shadow once the page scrolls under it.
  const onScroll = () => document.body.classList.toggle("scrolled", window.scrollY > 4);
  window.addEventListener("scroll", onScroll, { passive: true }); onScroll();
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ask]"); if (!b) return;
    e.preventDefault();
    run(b, async () => { const tid = await api.itemThread(b.dataset.ask); go(`/chat/${tid}`); });
  });
  bootLog("data layer ready, checking sign-in");
  // App Store badge in the footer (website only).
  const footBadge = appStoreBadge("foot-badge");
  if (footBadge) document.querySelector(".site-footer")?.insertAdjacentHTML("afterbegin", footBadge.toString());

  await api.init();
  bootLog("sign-in checked");
  // Coming back from an email link: open the right page and tidy the address bar.
  const setHash = (h) => history.replaceState(null, "", location.pathname + location.search + h);
  if (/type=recovery/.test(bootHash) || api.isRecovering?.()) setHash("#/reset-password");
  else if (/error_description=/.test(bootHash)) {
    const why = new URLSearchParams(bootHash.slice(1)).get("error_description") || "That link didn't work.";
    // An expired or already-used sign-up link: go straight to "send a new confirmation email".
    if (/expired|invalid/i.test(why) && !/type=recovery/.test(bootHash)) { setHash("#/confirm-email"); setTimeout(() => toast("That link has expired or was already used. Send yourself a new one below.", "error"), 400); }
    else { setHash("#/"); setTimeout(() => toast(/expired|invalid/i.test(why) ? "That email link has expired. Please ask for a new one." : why, "error"), 400); }
  } else if (/access_token=/.test(bootHash)) setHash("#/");
  api.onAuthChange(onAuth);
  onAuth();
})();
