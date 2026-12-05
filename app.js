(function () {
  "use strict";

  var app = document.getElementById("app");
  var titleEl = document.getElementById("title");
  var DEFAULT_TITLE = "Secret Santa";
  var DEFAULT_PRICE = "5 €";
  var metaEl = document.getElementById("meta");
  var MODES = { d: "duos", c: "chaîne complète", r: "totalement aléatoire" };

  // ---------- encoding helpers (everything lives in the URL hash) ----------
  var enc = new TextEncoder();
  var dec = new TextDecoder();

  function bytesToB64url(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function b64urlToBytes(str) {
    str = str.replace(/-/g, "+").replace(/_/g, "/");
    while (str.length % 4) str += "=";
    var bin = atob(str);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function encodeObj(obj) { return bytesToB64url(enc.encode(JSON.stringify(obj))); }
  function decodeObj(str) { return JSON.parse(dec.decode(b64urlToBytes(str))); }

  // Light obfuscation so the receiver's name is not readable in the personal link.
  function xorBytes(data, keyStr) {
    var key = enc.encode("secret-santa:" + keyStr);
    var out = new Uint8Array(data.length);
    for (var i = 0; i < data.length; i++) out[i] = data[i] ^ key[i % key.length] ^ ((i * 31 + 7) & 0xff);
    return out;
  }
  function hideName(name, key) { return bytesToB64url(xorBytes(enc.encode(name), key)); }
  function revealName(str, key) { return dec.decode(xorBytes(b64urlToBytes(str), key)); }

  function baseUrl() { return location.href.split("#")[0]; }
  function adminUrl(state) { return baseUrl() + "#a=" + encodeObj(state); }
  function personalUrl(state, i) {
    var giver = state.n[i];
    var payload = { t: state.t || "", p: state.p || "", d: state.d || "", m: state.m, g: giver, x: hideName(state.n[state.r[i]], giver) };
    return baseUrl() + "#p=" + encodeObj(payload);
  }

  function parseHash() {
    var h = location.hash.replace(/^#/, "");
    if (!h) return { kind: "admin", state: { t: "", n: [] } };
    var m = h.match(/^([ap])=(.+)$/);
    if (!m) return { kind: "error" };
    try {
      var obj = decodeObj(m[2]);
      if (m[1] === "a") {
        if (!Array.isArray(obj.n)) throw new Error("bad");
        return { kind: "admin", state: obj };
      }
      if (typeof obj.g !== "string" || typeof obj.x !== "string") throw new Error("bad");
      return { kind: "personal", data: obj };
    } catch (e) {
      return { kind: "error" };
    }
  }

  // ---------- draw ----------
  function randInt(n) {
    var buf = new Uint32Array(1);
    var limit = Math.floor(0x100000000 / n) * n;
    do { crypto.getRandomValues(buf); } while (buf[0] >= limit);
    return buf[0] % n;
  }
  function shuffledIndices(n) {
    var a = [];
    for (var i = 0; i < n; i++) a.push(i);
    for (var j = n - 1; j > 0; j--) {
      var k = randInt(j + 1);
      var tmp = a[j]; a[j] = a[k]; a[k] = tmp;
    }
    return a;
  }
  // Returns r where r[giver] = receiver index.
  function drawChain(n) {
    var p = shuffledIndices(n), r = new Array(n);
    for (var i = 0; i < n; i++) r[p[i]] = p[(i + 1) % n];
    return r;
  }
  function drawDuos(n) {
    var p = shuffledIndices(n), r = new Array(n);
    var pairEnd = n % 2 === 1 ? n - 3 : n;
    for (var i = 0; i < pairEnd; i += 2) { r[p[i]] = p[i + 1]; r[p[i + 1]] = p[i]; }
    if (n % 2 === 1) {
      var a = p[n - 3], b = p[n - 2], c = p[n - 1];
      r[a] = b; r[b] = c; r[c] = a;
    }
    return r;
  }
  // Any permutation without anyone drawing themselves (mutual pairs and several loops allowed).
  function drawRandom(n) {
    var p;
    do {
      p = shuffledIndices(n);
    } while (p.some(function (v, i) { return v === i; }));
    return p;
  }

  // ---------- small DOM helpers ----------
  function h(tag, attrs, children) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "class") el.className = attrs[k];
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), attrs[k]);
      else if (k === "text") el.textContent = attrs[k];
      else el.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) {
      if (c == null) return;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return el;
  }
  function toast(msg) {
    var t = h("div", { class: "toast", text: msg });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 1800);
  }
  function copy(text) {
    function fallback() {
      var ta = h("textarea"); ta.value = text; document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) {}
      ta.remove();
      if (ok) toast("Lien copié 📋");
      else window.prompt("Copie ce lien :", text);
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () { toast("Lien copié 📋"); }, fallback);
    } else fallback();
  }
  function setTitle(t) {
    var title = (t || "").trim() || DEFAULT_TITLE;
    titleEl.textContent = title;
    document.title = title === DEFAULT_TITLE ? DEFAULT_TITLE : title + " — Secret Santa";
  }
  function normName(s) { return s.normalize("NFC").trim().replace(/\s+/g, " "); }
  function formatDate(d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d || "")) return "";
    var dt = new Date(d + "T12:00:00");
    if (isNaN(dt)) return "";
    var s = dt.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function setMeta(price, date) {
    metaEl.innerHTML = "";
    var parts = [];
    if ((price || "").trim()) parts.push("💶 Budget : " + price.trim());
    var fd = formatDate(date);
    if (fd) parts.push("📅 Échange : " + fd);
    parts.forEach(function (t) { metaEl.appendChild(h("span", { text: t })); });
    metaEl.hidden = !parts.length;
  }
  function sameName(a, b) { return normName(a).toLocaleLowerCase() === normName(b).toLocaleLowerCase(); }

  // ---------- screens ----------
  function renderSetup(state) {
    if (state.p == null) state.p = DEFAULT_PRICE;
    setTitle(state.t);
    setMeta(state.p, state.d);
    var names = state.n.slice();
    var err = h("div", { class: "error" });

    function save() {
      history.replaceState(null, "", "#a=" + encodeObj({ t: state.t, p: state.p, d: state.d || "", n: names }));
      setTitle(state.t);
      setMeta(state.p, state.d);
    }

    var titleInput = h("input", { type: "text", placeholder: "ex : Noël en famille 2026", maxlength: "60" });
    titleInput.value = state.t || "";
    titleInput.addEventListener("input", function () { state.t = titleInput.value; save(); });

    var priceInput = h("input", { type: "text", placeholder: DEFAULT_PRICE, maxlength: "20" });
    priceInput.value = state.p;
    priceInput.addEventListener("input", function () { state.p = priceInput.value; save(); });
    var dateInput = h("input", { type: "date" });
    dateInput.value = state.d || "";
    dateInput.addEventListener("input", function () { state.d = dateInput.value; save(); });

    var nameInput = h("input", { type: "text", placeholder: "Prénom du participant", maxlength: "40" });
    var list = h("ul", { class: "names" });
    var countEl = h("p", { class: "muted" });
    var duoBtn = h("button", { onclick: function () { doDraw("d"); }, text: "🎁 Tirer les duos" });
    var chainBtn = h("button", { class: "red", onclick: function () { doDraw("c"); }, text: "⛓️ Tirer la chaîne" });
    var randomBtn = h("button", { onclick: function () { doDraw("r"); }, text: "🎲 Tirage aléatoire" });

    function refresh() {
      list.innerHTML = "";
      names.forEach(function (name, i) {
        list.appendChild(h("li", null, [
          h("span", { text: name }),
          h("button", { class: "ghost small", title: "Retirer", onclick: function () {
            names.splice(i, 1); save(); refresh();
          }, text: "✕" })
        ]));
      });
      countEl.textContent = names.length
        ? names.length + " participant" + (names.length > 1 ? "s" : "")
        : "Aucun participant pour l'instant.";
      var ok = names.length >= 3;
      duoBtn.disabled = !ok; chainBtn.disabled = !ok; randomBtn.disabled = !ok;
    }

    function addName() {
      var v = normName(nameInput.value);
      err.textContent = "";
      if (!v) return;
      if (names.some(function (n) { return sameName(n, v); })) {
        err.textContent = "« " + v + " » est déjà dans la liste.";
        return;
      }
      names.push(v); nameInput.value = ""; save(); refresh(); nameInput.focus();
    }
    nameInput.addEventListener("keydown", function (e) { if (e.key === "Enter") addName(); });

    function doDraw(mode) {
      if (names.length < 3) return;
      var draw = { d: drawDuos, c: drawChain, r: drawRandom }[mode];
      var final = { t: (state.t || "").trim(), p: (state.p || "").trim(), d: state.d || "", n: names, m: mode, r: draw(names.length) };
      location.hash = "a=" + encodeObj(final);
    }

    app.innerHTML = "";
    app.appendChild(h("div", { class: "card" }, [
      h("h2", { text: "🎅 Préparer le tirage" }),
      h("label", { text: "Nom du Secret Santa (facultatif)" }),
      titleInput,
      h("div", { class: "grid2" }, [
        h("div", null, [h("label", { text: "Prix du cadeau" }), priceInput]),
        h("div", null, [h("label", { text: "Date de l'échange" }), dateInput])
      ]),
      h("label", { text: "Participants" }),
      h("div", { class: "row" }, [nameInput, h("button", { onclick: addName, text: "Ajouter" })]),
      err,
      list,
      countEl,
      h("p", { class: "muted", text: "💡 L'adresse de cette page contient la liste : tu peux la mettre en favori pour reprendre plus tard." })
    ]));
    app.appendChild(h("div", { class: "card" }, [
      h("h2", { text: "🎲 Lancer le tirage" }),
      h("p", { class: "muted", text: "Il faut au moins 3 participants." }),
      h("div", { class: "choices" }, [
        h("div", { class: "choice" }, [
          h("h3", { text: "Duos" }),
          h("p", { text: "Les participants s'offrent des cadeaux deux à deux (A ⇄ B). Si le nombre est impair, un trio est formé (A → B → C → A)." }),
          duoBtn
        ]),
        h("div", { class: "choice" }, [
          h("h3", { text: "Chaîne" }),
          h("p", { text: "Une grande boucle : A → B → C → … → A. Chacun offre à une personne et reçoit d'une autre." }),
          chainBtn
        ]),
        h("div", { class: "choice" }, [
          h("h3", { text: "Aléatoire" }),
          h("p", { text: "Tirage totalement au hasard : chacun offre à une personne (jamais à soi-même). Il peut y avoir des duos, des petites boucles…" }),
          randomBtn
        ])
      ])
    ]));
    refresh();
    nameInput.focus();
  }

  function renderResults(state) {
    setTitle(state.t);
    setMeta(state.p, state.d);
    var rows = state.n.map(function (name, i) {
      var url = personalUrl(state, i);
      var input = h("input", { type: "text", readonly: "readonly" });
      input.value = url;
      input.addEventListener("focus", function () { input.select(); });
      var actions = [h("button", { class: "small", onclick: function () { copy(url); }, text: "Copier" })];
      if (navigator.share) {
        actions.push(" ");
        actions.push(h("button", { class: "small red", onclick: function () {
          navigator.share({ title: (state.t || DEFAULT_TITLE), text: "🎅 " + name + ", voici ton lien Secret Santa :", url: url }).catch(function () {});
        }, text: "Partager" }));
      }
      return h("tr", null, [
        h("td", { text: name }),
        h("td", { class: "link" }, [input]),
        h("td", { class: "actions" }, actions)
      ]);
    });

    var assocBox = h("div");
    function showAssoc() {
      if (!confirm("Afficher toutes les associations ? Cela dévoile la surprise : à n'utiliser qu'à la fin !")) return;
      var seen = {}, items = [];
      state.n.forEach(function (name, i) {
        var j = state.r[i];
        if (state.r[j] === i && j !== i) {
          if (seen[i]) return;
          seen[i] = seen[j] = true;
          items.push(name + " ⇄ " + state.n[j]);
        } else {
          items.push(name + " → " + state.n[j]);
        }
      });
      assocBox.innerHTML = "";
      assocBox.appendChild(h("ul", { class: "names pairs" }, items.map(function (t) { return h("li", { text: "🎁 " + t }); })));
      assocBox.appendChild(h("button", { class: "ghost small", onclick: function () { assocBox.innerHTML = ""; assocBox.appendChild(revealBtn); }, text: "Masquer" }));
    }
    var revealBtn = h("button", { class: "ghost", onclick: showAssoc, text: "👀 Afficher toutes les associations" });
    assocBox.appendChild(revealBtn);

    var finalUrl = adminUrl(state);
    app.innerHTML = "";
    app.appendChild(h("div", { class: "card" }, [
      h("h2", { text: "✨ Tirage effectué !" }),
      h("p", { text: "Mode : " + (MODES[state.m] || MODES.d) + " — " + state.n.length + " participants." }),
      h("div", { class: "notice" }, [
        h("strong", { text: "Garde précieusement l'adresse de cette page" }),
        " (favori, ou bouton ci-dessous) : c'est la version définitive qui contient le tirage.",
        h("div", { class: "actions-bar" }, [
          h("button", { class: "small", onclick: function () { copy(finalUrl); }, text: "📋 Copier le lien admin" })
        ])
      ]),
      h("p", { text: "Envoie à chaque participant son lien personnel :" }),
      h("table", null, [
        h("thead", null, [h("tr", null, [h("th", { text: "Participant" }), h("th", { class: "link", text: "Lien perso" }), h("th", { text: "" })])]),
        h("tbody", null, rows)
      ])
    ]));
    app.appendChild(h("div", { class: "card" }, [
      h("h2", { text: "🤫 Toutes les associations" }),
      h("p", { class: "muted", text: "À n'utiliser qu'à la fin, pour vérifier ou dévoiler qui offrait à qui." }),
      assocBox
    ]));
    app.appendChild(h("div", { class: "card" }, [
      h("h2", { text: "🔁 Recommencer" }),
      h("p", { class: "muted", text: "Revenir à la liste des participants pour la modifier. Attention : les liens déjà envoyés afficheront toujours l'ancien tirage (rien n'est stocké sur un serveur), il faudra envoyer les nouveaux liens à tout le monde." }),
      h("button", { class: "ghost", onclick: function () {
        if (confirm("Abandonner ce tirage ? Les liens déjà envoyés continueront d'afficher l'ancien tirage : il faudra renvoyer les nouveaux liens à tout le monde.")) {
          location.hash = "a=" + encodeObj({ t: state.t, p: state.p || "", d: state.d || "", n: state.n });
        }
      }, text: "Modifier les participants" })
    ]));
  }

  function renderPersonal(data) {
    setTitle(data.t);
    setMeta(data.p, data.d);
    var giver = data.g;
    app.innerHTML = "";
    var card = h("div", { class: "card center" });
    app.appendChild(card);

    function ask() {
      card.innerHTML = "";
      card.appendChild(h("h2", { text: "🎄 Bonjour !" }));
      card.appendChild(h("p", { class: "big" }, ["Es-tu bien ", h("strong", { text: giver }), " ?"]));
      card.appendChild(h("div", { class: "actions-bar", style: "justify-content:center" }, [
        h("button", { onclick: reveal, text: "Oui, c'est moi !" }),
        h("button", { class: "ghost", onclick: notMe, text: "Non" })
      ]));
    }
    function notMe() {
      card.innerHTML = "";
      card.appendChild(h("h2", { text: "🙈 Oups !" }));
      card.appendChild(h("p", { class: "big" }, ["Ce lien est réservé à ", h("strong", { text: giver }), ". Ferme vite cette page pour ne pas gâcher la surprise !"]));
      card.appendChild(h("button", { class: "ghost", onclick: ask, text: "Retour" }));
    }
    function reveal() {
      var receiver;
      try { receiver = revealName(data.x, giver); } catch (e) { return renderError(); }
      card.innerHTML = "";
      card.appendChild(h("h2", { text: "🎁 " + giver + ", tu offres un cadeau à…" }));
      card.appendChild(h("div", { class: "reveal", text: receiver }));
      if (data.m === "d") card.appendChild(h("p", { class: "muted", text: "C'est un tirage en duos : il ou elle te prépare sûrement un cadeau aussi 😉" }));
      card.appendChild(h("p", { class: "muted", text: "Chut… c'est un secret ! 🤫" }));
    }
    ask();
  }

  function renderError() {
    setTitle("");
    setMeta("", "");
    app.innerHTML = "";
    app.appendChild(h("div", { class: "card center" }, [
      h("h2", { text: "❄️ Lien invalide" }),
      h("p", { text: "Ce lien semble incomplet ou abîmé. Vérifie que tu l'as copié en entier." }),
      h("a", { class: "btn", href: baseUrl(), text: "Créer un nouveau Secret Santa" })
    ]));
  }

  function route() {
    var r = parseHash();
    if (r.kind === "personal") return renderPersonal(r.data);
    if (r.kind === "admin") {
      var s = r.state;
      var drawn = Array.isArray(s.r) && s.r.length === s.n.length && s.n.length > 0;
      return drawn ? renderResults(s) : renderSetup(s);
    }
    renderError();
  }

  // ---------- snow ----------
  (function snow() {
    var box = document.getElementById("snow");
    var count = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 40;
    for (var i = 0; i < count; i++) {
      var f = document.createElement("span");
      f.className = "flake";
      f.textContent = Math.random() < 0.5 ? "❄" : "•";
      f.style.left = Math.random() * 100 + "vw";
      f.style.fontSize = (0.6 + Math.random() * 1.2) + "rem";
      f.style.animationDuration = (8 + Math.random() * 12) + "s";
      f.style.animationDelay = (-Math.random() * 20) + "s";
      box.appendChild(f);
    }
  })();

  window.addEventListener("hashchange", route);
  route();
})();
