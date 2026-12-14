import { makeGroup, openMatch, encodeGroup, decodeGroup, normalizeCode, MIN_PEOPLE, MAX_PEOPLE, MAX_NAME, MAX_WISH } from "./draw.js";
import { sfx, setChannel, isOn } from "./audio.js";
import { buzz, wireTapHaptics } from "./haptics.js";
wireTapHaptics();

const app = document.getElementById("app");

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x != null));
  return el;
};
const show = (...nodes) => { app.replaceChildren(...nodes); scrollTo(0, 0); };
const err = () => h("div", { class: "err", role: "alert" });

// URL hash = "g=<group>" (+ "&me=<index>&c=<code>" for a personal link). It never reaches the server.
const parseHash = () => Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
const base = () => location.origin + location.pathname;
const groupLink = (payload) => base() + "#g=" + encodeGroup(payload);
const personalLink = (payload, i, code) => groupLink(payload) + "&me=" + i + "&c=" + code;

async function copy(text, btn) {
  try {
    if (navigator.share && matchMedia("(pointer:coarse)").matches) await navigator.share({ text });
    else await navigator.clipboard.writeText(text);
    btn.textContent = "Copied ✓";
  } catch {
    btn.textContent = "Select & copy";
    const ta = h("input", { type: "text", value: text, readonly: true });
    btn.after(ta);
    ta.select();
  }
  sfx.tick();
  setTimeout(() => (btn.textContent = btn.dataset.label), 1800);
}
const copyBtn = (label, text, cls = "btn sm") => {
  const b = h("button", { class: cls, "data-label": label }, label);
  b.addEventListener("click", () => copy(text, b));
  return b;
};

// ---------- organizer ----------
function createScreen(prefill) {
  const rows = prefill || Array.from({ length: 4 }, () => ({ name: "", wish: "" }));
  const title = h("input", { type: "text", id: "title", maxlength: 40, placeholder: "Team Secret Santa 🎄", value: prefill?.title || "" });
  const budget = h("input", { type: "text", id: "budget", maxlength: 20, placeholder: "e.g. $25 (optional)" });
  const list = h("div", { id: "people" });
  const e = err();

  const drawRows = () => {
    list.replaceChildren(
      ...rows.map((r, i) =>
        h("div", { class: "row" },
          h("input", { type: "text", class: "pname", maxlength: MAX_NAME, placeholder: "Name " + (i + 1), value: r.name, "aria-label": "Name " + (i + 1), oninput: (ev) => (r.name = ev.target.value) }),
          h("button", { class: "x", "aria-label": "Remove " + (r.name || "row"), onclick: () => { if (rows.length > 1) { rows.splice(i, 1); drawRows(); } } }, "✕"),
          h("input", { type: "text", class: "wish", maxlength: MAX_WISH, placeholder: "Wishlist (optional)", value: r.wish, "aria-label": "Wishlist " + (i + 1), oninput: (ev) => (r.wish = ev.target.value) }),
        ),
      ),
    );
  };
  drawRows();

  const go = h("button", { class: "btn", id: "draw" }, "🎁 Draw names");
  go.addEventListener("click", async () => {
    e.textContent = "";
    go.disabled = true;
    try {
      const g = await makeGroup({ title: title.value, budget: budget.value, people: rows });
      sfx.jingle(); buzz([15, 30, 15, 30, 40]);
      history.replaceState(null, "", "#g=" + encodeGroup(g.payload));
      resultScreen(g);
    } catch (ex) {
      e.textContent = ex.message;
      sfx.oops(); buzz([40, 40, 40]);
    } finally {
      go.disabled = false;
    }
  });

  show(
    h("h1", {}, h("span", { class: "sleigh" }, "🛷"), " Secret Santa"),
    h("p", { class: "sub" }, "Add everyone, draw once, share one link. Each person unwraps only their own present."),
    h("div", { class: "card" },
      h("label", { class: "f", for: "title" }, "Group name"), title,
      h("label", { class: "f", for: "budget", style: "margin-top:10px" }, "Budget"), budget),
    h("div", { class: "card" }, h("h2", {}, "Who's playing?"), list,
      h("button", { class: "btn ghost sm", id: "add", onclick: () => { if (rows.length < MAX_PEOPLE) { rows.push({ name: "", wish: "" }); drawRows(); list.lastChild.querySelector("input").focus(); } } }, "+ Add person"),
      h("p", { class: "small" }, MIN_PEOPLE + "–" + MAX_PEOPLE + " people. Names in the link are visible to the group; who-buys-for-whom is not.")),
    e, go,
  );
}

function resultScreen({ payload, codes }) {
  const link = groupLink(payload);
  show(
    h("h1", {}, "✅ Drawn!"),
    h("p", { class: "sub" }, "Send everyone the group link plus their own code. Nobody can read anyone else's match without that person's code."),
    h("div", { class: "card" }, h("h2", {}, "Group link"), h("div", { class: "link", id: "glink" }, link), copyBtn("Copy group link", link, "btn green")),
    h("div", { class: "card", id: "invites" }, h("h2", {}, "Invites"),
      ...payload.p.map((p, i) =>
        h("div", { class: "who", "data-name": p.n },
          h("b", {}, p.n),
          copyBtn("Copy invite", "🎅 Hi " + p.n + "! You're in " + (payload.t || "our Secret Santa") + ". Tap to unwrap your present: " + personalLink(payload, i, codes[i]) + "\n(or open the group link, pick your name and enter code " + codes[i] + ")"),
          h("details", {}, h("summary", {}, "show code"), h("span", { class: "code" }, codes[i])))),
      h("p", { class: "small" }, "⚠️ Codes are secret. If you're playing too, don't peek — keep \"show code\" closed and just use Copy invite.")),
    h("button", { class: "btn ghost", onclick: () => { history.replaceState(null, "", location.pathname); createScreen(); } }, "Start over"),
  );
}

// ---------- participant ----------
function joinScreen(payload, hash) {
  const me = hash.me !== undefined ? Number(hash.me) : -1;
  if (me >= 0 && me < payload.p.length && hash.c) return tryOpen(payload, me, hash.c, true);
  show(
    h("h1", {}, "🎅 ", payload.t || "Secret Santa"),
    h("p", { class: "sub" }, "Who are you?", payload.b ? h("span", { class: "chip" }, "Budget " + payload.b) : null),
    h("div", { class: "names", id: "names" },
      ...payload.p.map((p, i) => h("button", { class: "name", onclick: () => { sfx.tick(); codeScreen(payload, i); } }, p.n))),
    h("p", { class: "small" }, "Only tap your own name — your present is locked with your personal code."),
  );
}

function codeScreen(payload, i, msg) {
  const input = h("input", { type: "text", id: "code", class: "codein", placeholder: "XXXX-XXXX", maxlength: 9, autocomplete: "off", autocapitalize: "characters", spellcheck: "false" });
  const e = err();
  e.textContent = msg || "";
  const form = h("form", { class: "card" },
    h("h2", {}, "Hi " + payload.p[i].n + "! 👋"),
    h("label", { class: "f", for: "code" }, "Your personal code"), input, e,
    h("button", { class: "btn", id: "open", type: "submit" }, "Open my present"),
    h("button", { class: "btn ghost", type: "button", onclick: () => joinScreen(payload, {}) }, "← That's not me"));
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    tryOpen(payload, i, input.value, false, form);
  });
  show(h("h1", {}, "🔐 Enter your code"), form);
  input.focus();
}

async function tryOpen(payload, i, code, fromLink, form) {
  if (normalizeCode(code).length !== 8) return fail("The code has 8 letters/numbers, like ABCD-2345.");
  try {
    presentScreen(payload, i, await openMatch(payload, i, code));
  } catch {
    fail("That code doesn't open this present.");
  }
  function fail(m) {
    sfx.oops(); buzz([40, 40, 40]);
    if (fromLink) return codeScreen(payload, i, m);
    form.classList.remove("shake");
    void form.offsetWidth;
    form.classList.add("shake");
    form.querySelector(".err").textContent = m;
  }
}

function presentScreen(payload, i, match) {
  const stage = h("div", { class: "stage" });
  const gift = h("button", { class: "gift", id: "gift", "aria-label": "Unwrap your present" }, h("div", { class: "box" }), h("div", { class: "lid" }), h("div", { class: "bow" }, "🎀"));
  const tap = h("div", { class: "tap" }, "👆 Tap to unwrap");
  stage.append(gift, tap);
  gift.addEventListener("click", () => {
    if (gift.classList.contains("open")) return;
    sfx.rip(); buzz([20, 40, 60]);
    gift.classList.add("open");
    tap.remove();
    for (let k = 0; k < 22; k++) {
      const s = h("span", { class: "conf" }, ["🎉", "✨", "❄️", "⭐", "🍬"][k % 5]);
      s.style.setProperty("--dx", (Math.random() - 0.5) * 340 + "px");
      s.style.setProperty("--dy", -60 - Math.random() * 220 + "px");
      s.style.setProperty("--r", (Math.random() - 0.5) * 720 + "deg");
      stage.append(s);
    }
    stage.append(h("div", { class: "reveal", id: "reveal" },
      h("div", {}, "You're Secret Santa for"),
      h("div", { class: "big", id: "match" }, "🎁 " + match.to),
      match.wish ? h("div", { class: "wl", id: "wish" }, "Wishlist: " + match.wish) : h("div", { class: "wl small" }, "No wishlist — surprise them!")));
    setTimeout(() => stage.append(h("div", { class: "tap", style: "bottom:-10px" }, "🤫 Shh, it's a secret")), 1200);
  });
  show(
    h("h1", {}, "🎁 For " + payload.p[i].n),
    h("p", { class: "sub" }, payload.t || "", payload.b ? h("span", { class: "chip" }, "Budget " + payload.b) : null),
    stage,
    h("button", { class: "btn ghost", id: "hide", onclick: () => { history.replaceState(null, "", "#g=" + encodeGroup(payload)); joinScreen(payload, {}); } }, "🙈 Wrap it back up (hide)"),
  );
}

// ---------- sound toggles (off until tapped; tap again to undo) ----------
for (const [id, ch, onIcon, offIcon, label] of [["sfx", "sfx", "🔔", "🔇", "Sound effects"], ["music", "music", "🎵", "🎵", "Music"]]) {
  const b = document.getElementById(id);
  b.addEventListener("click", () => {
    setChannel(ch, !isOn(ch));
    const v = isOn(ch);
    b.setAttribute("aria-pressed", v);
    b.textContent = v ? onIcon : offIcon;
    b.title = label + (v ? " (on)" : " (off)");
  });
}

// ---------- snow ----------
(function snow() {
  const cv = document.getElementById("snow"), cx = cv.getContext("2d");
  if (matchMedia("(prefers-reduced-motion:reduce)").matches) return;
  let w, hgt, flakes;
  const fit = () => { const d = devicePixelRatio || 1; w = cv.width = innerWidth * d; hgt = cv.height = innerHeight * d; flakes = Array.from({ length: 70 }, () => ({ x: Math.random() * w, y: Math.random() * hgt, r: (1 + Math.random() * 2.5) * d, v: (0.3 + Math.random()) * d, p: Math.random() * 6 })); };
  fit();
  addEventListener("resize", fit);
  (function tick() {
    cx.clearRect(0, 0, w, hgt);
    cx.fillStyle = "rgba(255,255,255,.8)";
    for (const f of flakes) {
      f.y += f.v; f.p += 0.01; f.x += Math.sin(f.p) * 0.4;
      if (f.y > hgt) { f.y = -5; f.x = Math.random() * w; }
      cx.beginPath(); cx.arc(f.x, f.y, f.r, 0, 7); cx.fill();
    }
    requestAnimationFrame(tick);
  })();
})();

// ---------- boot ----------
function route() {
  const hash = parseHash();
  if (!hash.g) return createScreen();
  try {
    joinScreen(decodeGroup(hash.g), hash);
  } catch (ex) {
    show(h("h1", {}, "😕 Oops"), h("p", { class: "sub" }, ex.message), h("button", { class: "btn", onclick: () => { history.replaceState(null, "", location.pathname); createScreen(); } }, "Make a new group"));
  }
}
route();
