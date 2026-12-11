/* Extérieur — Confignon
   Mood board de validation à deux familles : chacune propose, chacune tranche.
   Données et photos dans Supabase ; cette page est purement statique. */

const SUPABASE_URL = "https://gfpffprwjxkkfxxelgiw.supabase.co";
const SUPABASE_KEY = "sb_publishable_B1S4ltR6agTUBMi9cn2jqg_d5ZamIV3";
const BUCKET       = "confignon-photos";
const SIGNED_TTL   = 3600; // 1 h

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const CATEGORIES = {
  fenetres:    "Fenêtres & menuiseries",
  facade:      "Façade & crépi",
  toiture:     "Toiture",
  volets:      "Volets & stores",
  garde_corps: "Garde-corps",
  portail:     "Portail & clôture",
  terrasse:    "Terrasse",
  eclairage:   "Éclairage extérieur",
  couleurs:    "Couleurs & teintes",
  divers:      "Divers",
};

const FAMILIES = { lovera: "Lovera", walder: "Walder" };
const STATUSES = { valide: "Validé", a_discuter: "À discuter", en_attente: "En attente", ecarte: "Écarté" };
const VOTES    = { oui: "Oui", peutetre: "?", non: "Non" };

let me       = null;   // { id, email }
let myFamily = null;   // 'lovera' | 'walder'
let rows     = [];     // lignes de confignon_board, enrichies d'une url signée
let names    = {};     // user_id -> prénom
let filterCat = "all";
let filterStatus = "all";

const $  = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));

/* ------------------------------------------------------------------ outils */

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function show(el, msg, kind) {
  el.textContent = msg;
  el.className = "msg" + (kind ? " " + kind : "");
  el.hidden = !msg;
}

function extOf(name, mime) {
  const m = /\.([a-z0-9]{2,5})$/i.exec(name || "");
  if (m) return m[1].toLowerCase();
  return (mime || "").split("/")[1] || "jpg";
}

/** Nom de fichier sûr pour l'export : pas d'accents, pas de séparateurs. */
function slug(s) {
  return String(s || "sans-titre")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "sans-titre";
}

/* -------------------------------------------------------------- connexion */

function openGate() {
  $("#app").hidden = true;
  $("#gate").hidden = false;
}

async function refreshIdentity() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { me = null; myFamily = null; return; }
  me = { id: session.user.id, email: session.user.email };
  const { data, error } = await sb.rpc("confignon_my_family");
  myFamily = error ? null : data;
}

async function route() {
  await refreshIdentity();
  if (!me) {
    openGate();
    $("#gate-auth").hidden = false;
    $("#gate-claim").hidden = true;
    return;
  }
  if (!myFamily) {
    openGate();
    $("#gate-auth").hidden = true;
    $("#gate-claim").hidden = false;
    return;
  }
  $("#gate").hidden = true;
  $("#app").hidden = false;
  $("#whoami").textContent = `famille ${FAMILIES[myFamily]} · ${me.email}`;
  await loadBoard();
}

/* Onglets connexion / premier accès */
$$(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    $$(".tab").forEach((t) => t.classList.toggle("is-on", t === tab));
    const signup = tab.dataset.mode === "signup";
    $(".signup-only").hidden = !signup;
    $("#auth-form").code.required = signup;
    $("#auth-submit").textContent = signup ? "Créer mon accès" : "Entrer";
    $("#auth-form").password.autocomplete = signup ? "new-password" : "current-password";
    show($("#gate-msg"), "");
  });
});

$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const mode = $(".tab.is-on").dataset.mode;
  const email = f.email.value.trim();
  const password = f.password.value;
  const btn = $("#auth-submit");
  btn.disabled = true;
  show($("#gate-msg"), "Un instant…");

  try {
    if (mode === "signup") {
      const code = f.code.value.trim();
      const displayName = f.display_name.value.trim();
      if (!code) throw new Error("Le code famille est nécessaire pour un premier accès.");

      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) throw error;

      if (!data.session) {
        // La confirmation par email est active sur le projet.
        show($("#gate-msg"),
          "Compte créé. Confirmez l'email reçu, puis revenez vous connecter avec « J'ai un compte ».", "ok");
        return;
      }
      const { error: claimErr } = await sb.rpc("confignon_claim_family",
        { p_code: code, p_display_name: displayName });
      if (claimErr) throw claimErr;
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
    show($("#gate-msg"), "");
    await route();
  } catch (err) {
    show($("#gate-msg"), err.message || String(err), "err");
  } finally {
    btn.disabled = false;
  }
});

$("#claim-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  try {
    const { error } = await sb.rpc("confignon_claim_family", {
      p_code: f.code.value.trim(),
      p_display_name: f.display_name.value.trim(),
    });
    if (error) throw error;
    show($("#gate-msg"), "");
    await route();
  } catch (err) {
    show($("#gate-msg"), err.message || String(err), "err");
  }
});

$("#claim-signout").addEventListener("click", async () => {
  await sb.auth.signOut();
  location.reload();
});

$("#btn-signout").addEventListener("click", async () => {
  await sb.auth.signOut();
  location.reload();
});

/* ------------------------------------------------------------- chargement */

async function loadBoard() {
  const { data, error } = await sb
    .from("confignon_board")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    $("#board").innerHTML =
      `<p class="msg err">Lecture impossible : ${esc(error.message)}</p>`;
    return;
  }
  rows = data || [];

  // Une seule requête pour toutes les URL signées.
  if (rows.length) {
    const paths = rows.map((r) => r.storage_path);
    const { data: signed } = await sb.storage.from(BUCKET).createSignedUrls(paths, SIGNED_TTL);
    const byPath = {};
    (signed || []).forEach((s) => { if (s.signedUrl) byPath[s.path] = s.signedUrl; });
    rows.forEach((r) => { r.url = byPath[r.storage_path] || null; });
  }

  const { data: members } = await sb.from("confignon_members").select("user_id, display_name");
  names = {};
  (members || []).forEach((m) => { names[m.user_id] = m.display_name || ""; });

  renderScore();
  renderFilters();
  renderBoard();
}

/* --------------------------------------------------------------- rendu */

function renderScore() {
  const count = (s) => rows.filter((r) => r.statut === s).length;
  const cells = [
    ["Photos", rows.length, ""],
    ["Validé", count("valide"), "valide"],
    ["À discuter", count("a_discuter"), "a_discuter"],
    ["En attente", count("en_attente"), "en_attente"],
    ["Écarté", count("ecarte"), "ecarte"],
  ];
  $("#scoreboard").innerHTML = cells.map(([label, n, cls]) =>
    `<div class="score ${cls}"><div class="score-n">${n}</div><div class="score-l">${esc(label)}</div></div>`
  ).join("");
}

function renderFilters() {
  const used = {};
  rows.forEach((r) => { used[r.category] = (used[r.category] || 0) + 1; });

  const catChips = [`<button class="chip ${filterCat === "all" ? "is-on" : ""}" data-cat="all">Toutes (${rows.length})</button>`]
    .concat(Object.entries(CATEGORIES)
      .filter(([k]) => used[k])
      .map(([k, label]) =>
        `<button class="chip ${filterCat === k ? "is-on" : ""}" data-cat="${k}">${esc(label)} (${used[k]})</button>`));
  $("#filter-cat").innerHTML = catChips.join("");

  const statChips = [`<button class="chip ${filterStatus === "all" ? "is-on" : ""}" data-status="all">Tous les statuts</button>`]
    .concat(Object.entries(STATUSES).map(([k, label]) =>
      `<button class="chip ${filterStatus === k ? "is-on" : ""}" data-status="${k}">${esc(label)}</button>`));
  $("#filter-status").innerHTML = statChips.join("");

  $$("#filter-cat .chip").forEach((c) => c.addEventListener("click", () => {
    filterCat = c.dataset.cat; renderFilters(); renderBoard();
  }));
  $$("#filter-status .chip").forEach((c) => c.addEventListener("click", () => {
    filterStatus = c.dataset.status; renderFilters(); renderBoard();
  }));
}

function visibleRows() {
  return rows.filter((r) =>
    (filterCat === "all" || r.category === filterCat) &&
    (filterStatus === "all" || r.statut === filterStatus));
}

function voteButtons(row, family) {
  const current = family === "lovera" ? row.vote_lovera : row.vote_walder;
  const mine = family === myFamily;
  return Object.entries(VOTES).map(([v, label]) => {
    const on = current === v ? `on-${v}` : "";
    return `<button class="vote ${on}" data-id="${row.id}" data-family="${family}" data-vote="${v}"
             ${mine ? "" : "disabled"} title="${mine ? "" : "Seule la famille " + FAMILIES[family] + " peut voter ici"}"
            >${label}</button>`;
  }).join("");
}

function verdictBlock(row, family) {
  const vote = family === "lovera" ? row.vote_lovera : row.vote_walder;
  const note = family === "lovera" ? row.note_lovera : row.note_walder;
  const mine = family === myFamily;

  let noteHtml = "";
  if (mine) {
    noteHtml = `<div class="note">
      <textarea data-note-id="${row.id}" data-note-family="${family}"
        placeholder="${vote === "non" ? "Pourquoi ? (nécessaire pour un refus)" : "Remarque, précision…"}"
        >${esc(note)}</textarea></div>`;
    if (vote === "non" && !note) {
      noteHtml += `<p class="note-warn">Un refus sans motif ne fait pas avancer la discussion.</p>`;
    }
  } else if (note) {
    noteHtml = `<p class="note-read">« ${esc(note)} »</p>`;
  }

  return `<div class="verdict">
    <div class="verdict-head">
      <span class="verdict-fam ${mine ? "mine" : ""}">${esc(FAMILIES[family])}${mine ? " (vous)" : ""}</span>
      <span class="votes">${voteButtons(row, family)}</span>
    </div>
    ${noteHtml}
  </div>`;
}

function renderBoard() {
  const list = visibleRows();
  $("#empty").hidden = list.length > 0;

  $("#board").innerHTML = list.map((row) => {
    const own = row.created_by === me.id;
    const who = names[row.created_by] || FAMILIES[row.proposed_by];
    const figure = row.url
      ? `<img src="${esc(row.url)}" alt="${esc(row.title)}" loading="lazy"
             data-fallback="${esc(row.original_name || "")}">`
      : `<div class="fallback">Photo inaccessible</div>`;

    return `<article class="card statut-${row.statut}" data-card="${row.id}">
      <figure class="card-figure">
        ${figure}
        <span class="badge ${row.statut}">${esc(STATUSES[row.statut])}</span>
      </figure>
      <div class="card-body">
        <p class="card-title" ${own ? 'contenteditable="true" spellcheck="false"' : ""}
           data-title-id="${row.id}">${esc(row.title)}</p>
        <p class="card-meta">
          <span>${esc(CATEGORIES[row.category] || row.category)}</span>
          <span>·</span>
          <span>proposé par ${esc(who)}</span>
          ${row.source_url ? `<span>·</span><a href="${esc(row.source_url)}" target="_blank" rel="noopener noreferrer">source</a>` : ""}
        </p>
        ${verdictBlock(row, "lovera")}
        ${verdictBlock(row, "walder")}
        <div class="card-foot">
          <span class="saving" data-saving="${row.id}"></span>
          ${own ? `<button class="btn-link" data-delete="${row.id}">Supprimer</button>` : ""}
        </div>
      </div>
    </article>`;
  }).join("");

  wireCards();
}

/* ------------------------------------------------------------ interactions */

function flash(id, text) {
  const el = document.querySelector(`[data-saving="${id}"]`);
  if (!el) return;
  el.textContent = text;
  if (text) setTimeout(() => { if (el.textContent === text) el.textContent = ""; }, 1800);
}

function wireCards() {
  // Repli si l'aperçu ne s'affiche pas (HEIC par exemple) : l'original
  // reste intact dans le stockage et ressortira dans l'export.
  $$("img[data-fallback]").forEach((img) => {
    img.addEventListener("error", () => {
      const div = document.createElement("div");
      div.className = "fallback";
      div.textContent = `Aperçu impossible dans le navigateur${img.dataset.fallback ? " (" + img.dataset.fallback + ")" : ""}. L'original est conservé et ressortira dans l'export.`;
      img.replaceWith(div);
    }, { once: true });
  });

  // Votes
  $$(".vote:not([disabled])").forEach((b) => b.addEventListener("click", async () => {
    const { id, family, vote } = b.dataset;
    const row = rows.find((r) => r.id === id);
    const current = family === "lovera" ? row.vote_lovera : row.vote_walder;
    const note = (family === "lovera" ? row.note_lovera : row.note_walder) || null;

    flash(id, "Enregistrement…");
    if (current === vote) {
      // Deuxième clic sur le même vote : on retire son avis.
      const { error } = await sb.from("confignon_verdicts").delete()
        .eq("item_id", id).eq("family", family);
      if (error) return flash(id, "Échec : " + error.message);
    } else {
      const { error } = await sb.from("confignon_verdicts").upsert({
        item_id: id, family, vote, note, voted_by: me.id, updated_at: new Date().toISOString(),
      }, { onConflict: "item_id,family" });
      if (error) return flash(id, "Échec : " + error.message);
    }
    await loadBoard();
  }));

  // Notes, enregistrées à la sortie du champ
  $$("[data-note-id]").forEach((ta) => {
    ta.addEventListener("blur", async () => {
      const id = ta.dataset.noteId, family = ta.dataset.noteFamily;
      const row = rows.find((r) => r.id === id);
      const before = (family === "lovera" ? row.note_lovera : row.note_walder) || "";
      const now = ta.value.trim();
      if (now === before) return;

      const vote = family === "lovera" ? row.vote_lovera : row.vote_walder;
      if (!vote) return flash(id, "Choisissez d'abord un avis.");

      flash(id, "Enregistrement…");
      const { error } = await sb.from("confignon_verdicts").upsert({
        item_id: id, family, vote, note: now || null,
        voted_by: me.id, updated_at: new Date().toISOString(),
      }, { onConflict: "item_id,family" });
      flash(id, error ? "Échec : " + error.message : "Enregistré");
      if (!error) {
        if (family === "lovera") row.note_lovera = now; else row.note_walder = now;
      }
    });
  });

  // Titre modifiable d'un clic, pour ses propres photos
  $$("[data-title-id][contenteditable]").forEach((el) => {
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); el.blur(); }
    });
    el.addEventListener("blur", async () => {
      const id = el.dataset.titleId;
      const row = rows.find((r) => r.id === id);
      const now = el.textContent.trim();
      if (!now) { el.textContent = row.title; return; }
      if (now === row.title) return;
      flash(id, "Enregistrement…");
      const { error } = await sb.from("confignon_items").update({ title: now }).eq("id", id);
      if (error) { el.textContent = row.title; return flash(id, "Échec : " + error.message); }
      row.title = now;
      flash(id, "Enregistré");
    });
  });

  // Suppression
  $$("[data-delete]").forEach((b) => b.addEventListener("click", async () => {
    const id = b.dataset.delete;
    const row = rows.find((r) => r.id === id);
    if (!confirm(`Supprimer « ${row.title} » et sa photo ? C'est définitif.`)) return;
    flash(id, "Suppression…");
    const { error } = await sb.from("confignon_items").delete().eq("id", id);
    if (error) return flash(id, "Échec : " + error.message);
    await sb.storage.from(BUCKET).remove([row.storage_path]);
    await loadBoard();
  }));
}

/* ------------------------------------------------------------------ ajout */

const addDialog = $("#add-dialog");

$("#btn-add").addEventListener("click", () => {
  $("#add-category").innerHTML = Object.entries(CATEGORIES)
    .map(([k, label]) => `<option value="${k}">${esc(label)}</option>`).join("");
  show($("#add-msg"), "");
  $("#add-progress").hidden = true;
  $("#add-form").reset();
  addDialog.showModal();
});

$("#add-cancel").addEventListener("click", () => addDialog.close());

$("#add-submit").addEventListener("click", async () => {
  const form = $("#add-form");
  const files = Array.from($("#add-files").files || []);
  if (!files.length) return show($("#add-msg"), "Choisissez au moins une photo.", "err");

  const category = form.category.value;
  const sourceUrl = form.source_url.value.trim() || null;
  const prog = $("#add-progress");
  prog.hidden = false; prog.max = files.length; prog.value = 0;
  $("#add-submit").disabled = true;

  let ok = 0;
  const failures = [];

  for (const file of files) {
    try {
      const ext = extOf(file.name, file.type);
      const path = `${myFamily}/${crypto.randomUUID()}.${ext}`;

      const { error: upErr } = await sb.storage.from(BUCKET)
        .upload(path, file, { contentType: file.type || "image/jpeg", upsert: false });
      if (upErr) throw upErr;

      const title = (file.name || "").replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim() || "Sans titre";
      const { error: insErr } = await sb.from("confignon_items").insert({
        proposed_by: myFamily,
        title,
        category,
        storage_path: path,
        original_name: file.name,
        mime_type: file.type || null,
        size_bytes: file.size,
        source_url: sourceUrl,
      });
      if (insErr) {
        // Pas de fichier orphelin si la ligne n'a pas pu être écrite.
        await sb.storage.from(BUCKET).remove([path]);
        throw insErr;
      }
      ok++;
    } catch (err) {
      failures.push(`${file.name} : ${err.message || err}`);
    }
    prog.value++;
  }

  $("#add-submit").disabled = false;
  if (failures.length) {
    show($("#add-msg"), `${ok} envoyée(s). Échec — ${failures.join(" | ")}`, "err");
  } else {
    addDialog.close();
  }
  await loadBoard();
});

/* ----------------------------------------------------------------- export */

const exportDialog = $("#export-dialog");
$("#btn-export").addEventListener("click", () => {
  show($("#export-msg"), "");
  $("#export-progress").hidden = true;
  $("#export-start").disabled = false;
  exportDialog.showModal();
});
$("#export-cancel").addEventListener("click", () => exportDialog.close());

$("#export-start").addEventListener("click", async () => {
  if (!rows.length) return show($("#export-msg"), "Il n'y a rien à exporter.", "err");

  const prog = $("#export-progress");
  prog.hidden = false; prog.max = rows.length; prog.value = 0;
  $("#export-start").disabled = true;
  show($("#export-msg"), "Téléchargement des originaux…");

  const zip = new JSZip();
  const failures = [];

  // Récapitulatif lisible dans Excel : BOM UTF-8 et séparateur point-virgule.
  const csv = [[
    "fichier", "titre", "categorie", "propose_par", "statut",
    "vote_lovera", "motif_lovera", "vote_walder", "motif_walder",
    "lien_source", "ajoute_le", "nom_origine", "taille_octets",
  ]];

  for (const row of rows) {
    const ext = extOf(row.original_name, row.mime_type);
    const folder = CATEGORIES[row.category] || row.category;
    const filename = `${slug(folder)}/${slug(row.statut)}__${slug(row.title)}__${slug(FAMILIES[row.proposed_by])}.${ext}`;

    try {
      // URL signée fraîche : l'export peut durer plus longtemps que le cache.
      const { data: signed, error: sErr } = await sb.storage.from(BUCKET)
        .createSignedUrl(row.storage_path, SIGNED_TTL);
      if (sErr) throw sErr;
      const res = await fetch(signed.signedUrl);
      if (!res.ok) throw new Error("HTTP " + res.status);
      // Octets d'origine, sans retraitement.
      zip.file(filename, await res.blob());
    } catch (err) {
      failures.push(`${row.title} : ${err.message || err}`);
    }

    csv.push([
      filename, row.title, folder, FAMILIES[row.proposed_by], STATUSES[row.statut],
      row.vote_lovera, row.note_lovera, row.vote_walder, row.note_walder,
      row.source_url || "", row.created_at, row.original_name || "", row.size_bytes ?? "",
    ]);
    prog.value++;
  }

  const csvText = csv.map((line) =>
    line.map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`).join(";")
  ).join("\r\n");
  zip.file("recapitulatif.csv", "﻿" + csvText);

  if (failures.length) zip.file("photos-manquantes.txt", failures.join("\n"));

  show($("#export-msg"), "Compression…");
  // STORE : les photos sont déjà compressées, inutile de les recompresser.
  const blob = await zip.generateAsync({ type: "blob", compression: "STORE" });

  const stamp = new Date().toISOString().slice(0, 10);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `exterieur-confignon-${stamp}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);

  show($("#export-msg"),
    failures.length
      ? `ZIP prêt, mais ${failures.length} photo(s) n'ont pas pu être récupérées (voir photos-manquantes.txt).`
      : `ZIP prêt : ${rows.length} photo(s) et le récapitulatif.`,
    failures.length ? "err" : "ok");
  $("#export-start").disabled = false;
});

/* ------------------------------------------------------------------- init */

sb.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT") openGate();
});

route().catch((err) => {
  openGate();
  show($("#gate-msg"), "Démarrage impossible : " + (err.message || err), "err");
});
