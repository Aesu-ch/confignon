/* Confignon — mood board des deux villas jumelles.

   Trois espaces : l'intérieur Lovera, l'intérieur Walder, et l'extérieur
   partagé qui doit s'accorder entre les deux familles. Chaque espace contient
   des pièces, chaque pièce des photos légendées, plus une description libre.

   Un seul mot de passe, demandé à l'ouverture et retenu par l'appareil. Il ne
   vit pas dans ce fichier : il est vérifié par Supabase, et sans lui la base
   ne rend rien du tout — ni les pièces, ni les légendes.

   Les photos sont redimensionnées et converties en WebP sur l'appareil avant
   l'envoi : une vignette pour les grilles, une grande pour le plein écran.
   Un envoi depuis un téléphone en 4G passe ainsi en quelques secondes. */

const SUPABASE_URL = "https://gfpffprwjxkkfxxelgiw.supabase.co";
const SUPABASE_KEY = "sb_publishable_B1S4ltR6agTUBMi9cn2jqg_d5ZamIV3";
const BUCKET       = "confignon-photos";

/* Le compte est partagé : l'adresse ne protège rien et ne sert qu'à le nommer,
   seul le mot de passe compte et il n'apparaît nulle part ici. */
const ACCOUNT = "maison@confignon.ch";

const BOARDS = {
  lovera:    "Lovera · intérieur",
  walder:    "Walder · intérieur",
  exterieur: "Extérieur · partagé",
};

/* L'extérieur n'a pas de pièces : c'est une galerie unique, puisque la façade,
   les fenêtres et la toiture se regardent ensemble. Les photos y vivent quand
   même dans une pièce, créée au premier envoi et jamais montrée. */
const GALLERY = "exterieur";

const THUMB_SIDE = 900;   // vignettes des grilles
const LARGE_SIDE = 1800;  // plein écran
const GRACE_MS   = 7000;  // délai avant qu'une suppression devienne définitive

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

const app = document.getElementById("app");
const picker = document.getElementById("picker");

let entered = false;      // session Supabase valide
let board = null;         // clé du mood board ouvert
let rooms = [];           // pièces du board courant, photos incluses
let description = "";     // description de la maison, pour ce board
let roomId = null;        // pièce ouverte
let edit = false;         // mode modification, lié à l'écran courant
let loading = false;

/* ------------------------------------------------------------------ outils */

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const room = () => rooms.find((r) => r.id === roomId);
const isGallery = () => board === GALLERY;
const descTitle = () => (isGallery() ? "Description de l'extérieur" : "Description de la maison");

/* La pièce unique de la galerie, créée à la demande. */
async function galleryRoom() {
  if (rooms[0]) return rooms[0];
  const { data, error } = await sb.from("confignon_rooms")
    .insert({ board, name: "Extérieur", position: 0 }).select().single();
  if (error) throw error;
  const r = { ...data, photos: [] };
  rooms.push(r);
  return r;
}

/* Le bucket est public : l'URL se construit sans signature, et le CDN peut
   la mettre en cache. Les chemins sont des UUID, donc non devinables. */
const photoUrl = (path) =>
  `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;

function stripTags(html) {
  const d = document.createElement("div");
  d.innerHTML = html || "";
  return (d.textContent || "").trim();
}

function toast(message, undoLabel, onUndo, isError) {
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const t = document.createElement("div");
  t.className = "toast" + (isError ? " err" : "");
  const span = document.createElement("span");
  span.textContent = message;
  t.appendChild(span);
  if (undoLabel) {
    const b = document.createElement("button");
    b.textContent = undoLabel;
    b.onclick = () => { t.remove(); onUndo(); };
    t.appendChild(b);
  }
  document.body.appendChild(t);
  setTimeout(() => t.remove(), undoLabel ? GRACE_MS : 5000);
  return t;
}

const oops = (e) =>
  toast(typeof e === "string" ? e : (e?.message || "Échec de l'enregistrement."), null, null, true);

/* -------------------------------------------------------------- navigation */

/* L'adresse porte l'écran courant pour que le bouton retour du téléphone
   fasse ce qu'on attend de lui. */
function readHash() {
  const parts = (location.hash || "").replace(/^#\/?/, "").split("/").filter(Boolean);
  return { board: BOARDS[parts[0]] ? parts[0] : null, room: parts[1] || null };
}

function go(b, r) {
  const h = b ? "#/" + b + (r ? "/" + r : "") : "#/";
  if (location.hash === h) route(); else location.hash = h;
}

async function route() {
  const want = readHash();
  edit = false;

  if (!entered) return renderGate();

  if (!want.board) { board = null; roomId = null; return renderHome(); }

  if (want.board !== board) {
    board = want.board;
    roomId = null;
    rooms = [];
    description = "";
    loading = true;
    render();            // barre et squelette tout de suite, données ensuite
    await loadBoard();
  }
  roomId = want.room;

  if (roomId === "description") return renderDescription();
  if (isGallery()) { roomId = null; return render(); }
  if (roomId && !room()) { go(board); return; }
  render();
}

function render() {
  if (!entered) return renderGate();
  if (!board) return renderHome();
  if (roomId === "description") return renderDescription();
  if (isGallery()) return renderGallery();
  if (roomId) return renderRoom();
  return renderBoard();
}

/* La barre du haut est la même partout : le mot-symbole, les trois boards,
   et le bouton de modification de l'écran courant. */
function topbar(buttons) {
  const pills = Object.keys(BOARDS).map((k) =>
    '<button class="pill' + (k === board ? " on" : "") + '" data-go="' + k + '"' +
    (edit && k !== board ? " disabled" : "") + ">" +
    esc(BOARDS[k].split(" · ")[0]) + (edit && k !== board ? " ⌁" : "") + "</button>").join("");
  return '<div class="bar"><button class="wordmark" id="to-home">Confignon</button>' +
    '<div class="toggle">' + pills + "</div>" + buttons + "</div>";
}

function wireTopbar() {
  app.querySelector("#to-home").onclick = () => go(null);
  app.querySelectorAll("[data-go]").forEach((el) =>
    el.onclick = () => { if (!el.disabled) go(el.dataset.go); });
}

/* La carte de description, en tête de chaque board. */
function descCard() {
  const preview = stripTags(description);
  return '<div class="cardwrap"><button class="card desc" data-open="description">' +
    '<span class="doc">¶</span>' +
    '<span class="lines"><span></span><span></span><span></span></span>' +
    (preview ? '<span class="prev">' + esc(preview.slice(0, 110)) + (preview.length > 110 ? "…" : "") + "</span>" : "") +
    '<span class="foot"><span class="nm">' + esc(descTitle()) + "</span>" +
    '<span class="ct">' + (preview ? "à relire" : "vide") + "</span></span></button></div>";
}

/* ------------------------------------------------------------------ entrée */

function renderGate(error) {
  app.innerHTML =
    '<div class="gate"><form id="gate-form" autocomplete="off">' +
      '<div class="mk">Confignon</div>' +
      "<p>Mood board des deux villas. Entrez le mot de passe pour ouvrir la page.</p>" +
      '<input type="password" id="gate-pw" inputmode="numeric" aria-label="Mot de passe" autocomplete="current-password">' +
      (error ? '<p class="msg err" style="margin:0">' + esc(error) + "</p>" : "") +
      '<button type="submit" class="btn solid" id="gate-ok">Entrer</button>' +
      '<span class="mono">Une seule fois par appareil</span>' +
    "</form></div>";

  const input = app.querySelector("#gate-pw");
  input.focus();

  app.querySelector("#gate-form").onsubmit = async (e) => {
    e.preventDefault();
    const btn = app.querySelector("#gate-ok");
    btn.disabled = true;
    btn.textContent = "Un instant…";
    const { error: err } = await sb.auth.signInWithPassword({
      email: ACCOUNT, password: input.value,
    });
    if (err) {
      return renderGate(/Invalid/i.test(err.message)
        ? "Mot de passe incorrect."
        : "Connexion impossible : " + err.message);
    }
    entered = true;
    route();
  };
}

/* ---------------------------------------------------------------- lectures */

async function loadBoard() {
  loading = true;
  const { data: rws, error: e1 } = await sb
    .from("confignon_rooms")
    .select("id,name,description,position,created_at")
    .eq("board", board)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  if (e1) { loading = false; rooms = []; render(); return oops(e1); }

  const ids = (rws || []).map((r) => r.id);
  let photos = [];
  if (ids.length) {
    const { data: phs, error: e2 } = await sb
      .from("confignon_photos")
      .select("id,room_id,thumb_path,large_path,caption,position,created_at")
      .in("room_id", ids)
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    if (e2) oops(e2); else photos = phs || [];
  }

  rooms = (rws || []).map((r) => ({
    ...r, photos: photos.filter((p) => p.room_id === r.id),
  }));

  const { data: d } = await sb
    .from("confignon_descriptions").select("html").eq("board", board).maybeSingle();
  description = (d && d.html) || "";

  loading = false;
  render();
}

/* ---------------------------------------------------------------- accueil */

function renderHome() {
  app.innerHTML =
    '<div class="home-head"><div class="mk">Confignon</div>' +
    '<div class="sub">deux villas jumelles</div></div>' +
    '<div class="bands">' +
    Object.keys(BOARDS).map((k) =>
      '<button class="band' + (k === "exterieur" ? " accent" : "") + '" data-board="' + k + '">' +
      '<span class="nm">' + esc(BOARDS[k]) + "</span>" +
      '<span class="ct">ouvrir</span></button>').join("") +
    "</div>";

  app.querySelectorAll("[data-board]").forEach((el) =>
    el.onclick = () => go(el.dataset.board));
}

/* ------------------------------------------------------------- un board */

function renderBoard() {
  const cards = [descCard()];

  /* La carte de création est toujours là, sans passer par « Modifier » :
     c'est le geste le plus fréquent, il ne mérite pas de préalable. */
  cards.push('<div class="cardwrap"><button class="card new" id="new-room">' +
    '<span class="plus">+</span><span>Ajouter une pièce</span></button></div>');

  rooms.forEach((r) => {
    const cover = r.photos[0];
    cards.push('<div class="cardwrap">' +
      (edit ? '<button class="kill" data-kill-room="' + r.id + '" aria-label="Supprimer la pièce">×</button>' : "") +
      '<button class="card" data-open="' + r.id + '">' +
      '<span class="cover">' + (cover
        ? '<img src="' + esc(photoUrl(cover.thumb_path)) + '" alt="" loading="lazy" decoding="async">'
        : "") + "</span>" +
      '<span class="plate"><span class="nm">' + esc(r.name) + "</span>" +
      '<span class="ct">' + r.photos.length + " photo" + (r.photos.length > 1 ? "s" : "") + "</span>" +
      "</span></button></div>");
  });

  app.innerHTML =
    topbar('<button class="btn' + (edit ? " solid" : "") + '" id="toggle-edit">' +
      (edit ? "Terminé" : "Supprimer des pièces") + "</button>") +
    (loading ? '<p class="msg">Chargement…</p>' : '<div class="grid">' + cards.join("") + "</div>") +
    (edit ? '<p class="msg">Cliquez sur la croix d\'une pièce pour la supprimer</p>' : "");

  wireTopbar();
  app.querySelector("#toggle-edit").onclick = () => { edit = !edit; render(); };
  app.querySelectorAll("[data-open]").forEach((el) =>
    el.onclick = () => go(board, el.dataset.open));
  app.querySelectorAll("[data-kill-room]").forEach((el) =>
    el.onclick = () => removeRoom(el.dataset.killRoom));

  const nw = app.querySelector("#new-room");
  if (nw) nw.onclick = () => openNewRoom();
}

/* ------------------------------------------------------- l'extérieur partagé */

/* Pas de pièces ici : la description, puis les photos, et c'est tout. */
function renderGallery() {
  const r = rooms[0];
  const photos = r ? r.photos : [];

  const body = edit
    ? '<button class="addzone" id="add-photos-2"><span class="plus">+</span><span>Ajouter des photos</span></button>' +
      '<div class="editrows">' +
      photos.map((p, i) =>
        '<div class="erow"><div style="position:relative">' +
        '<button class="kill" data-kill-photo="' + p.id + '" aria-label="Supprimer la photo">×</button>' +
        '<div class="shot"><img src="' + esc(photoUrl(p.thumb_path)) + '" alt="" loading="lazy" decoding="async"></div>' +
        '</div><div class="side"><span class="ix">photo ' + (i + 1) + " / " + photos.length + "</span>" +
        '<input class="field" data-caption="' + p.id + '" value="' + esc(p.caption || "") +
        '" placeholder="Pourquoi cette photo ?" aria-label="Légende de la photo"></div></div>').join("") +
      "</div>"
    : (photos.length
        ? '<div class="mosaic">' + photos.map((p) =>
            '<button class="tile" data-photo="' + p.id + '">' +
            '<img src="' + esc(photoUrl(p.thumb_path)) + '" alt="" loading="lazy" decoding="async">' +
            "</button>").join("") + "</div>"
        : '<p class="msg">Aucune photo pour l\'instant. Cliquez sur « Ajouter des photos ».</p>');

  app.innerHTML =
    topbar((edit
      ? '<button class="btn" id="add-photos">+ Ajouter des photos</button>' +
        '<button class="btn solid" id="toggle-edit">Terminé</button>'
      : '<button class="btn" id="toggle-edit">Modifier</button>')) +
    '<div class="gallery-head">' + descCard() + "</div>" +
    (loading ? '<p class="msg">Chargement…</p>' : body);

  wireTopbar();
  app.querySelector("#toggle-edit").onclick = () => { edit = !edit; render(); };
  app.querySelectorAll("[data-open]").forEach((el) =>
    el.onclick = () => go(board, el.dataset.open));

  app.querySelectorAll("[data-caption]").forEach((el) => {
    el.oninput = () => {
      const p = photos.find((x) => x.id === el.dataset.caption);
      if (p) p.caption = el.value;
      queueCaption(el.dataset.caption, el.value);
    };
  });
  app.querySelectorAll("[data-photo]").forEach((el) =>
    el.onclick = () => lightbox(photos.find((p) => p.id === el.dataset.photo)));
  app.querySelectorAll("[data-kill-photo]").forEach((el) =>
    el.onclick = () => removePhoto(el.dataset.killPhoto, r));

  [app.querySelector("#add-photos"), app.querySelector("#add-photos-2")]
    .forEach((el) => { if (el) el.onclick = () => pickInto(null); });
}

/* La suppression est immédiate et sans fenêtre de confirmation : la ligne part
   tout de suite, mais les fichiers restent le temps du délai de grâce, si bien
   qu'« Annuler » remet tout en place — y compris après un changement d'écran. */
async function removeRoom(id) {
  const i = rooms.findIndex((r) => r.id === id);
  if (i < 0) return;
  const gone = rooms[i];
  rooms.splice(i, 1);
  if (roomId === id) { roomId = null; go(board); } else render();

  const { error } = await sb.from("confignon_rooms").delete().eq("id", id);
  if (error) { rooms.splice(i, 0, gone); render(); return oops(error); }

  let undone = false;
  toast("« " + gone.name + " » supprimée", "Annuler", async () => {
    undone = true;
    const { error: e1 } = await sb.from("confignon_rooms").insert({
      id: gone.id, board, name: gone.name,
      description: gone.description || "", position: gone.position || 0,
    });
    if (e1) return oops(e1);
    if (gone.photos.length) {
      await sb.from("confignon_photos").insert(gone.photos.map((p) => ({
        id: p.id, room_id: gone.id, thumb_path: p.thumb_path, large_path: p.large_path,
        caption: p.caption || "", position: p.position || 0,
      })));
    }
    rooms.splice(i, 0, gone);
    render();
  });

  setTimeout(() => {
    if (undone || !gone.photos.length) return;
    sb.storage.from(BUCKET).remove(
      gone.photos.flatMap((p) => [p.thumb_path, p.large_path]));
  }, GRACE_MS);
}

/* -------------------------------------------------------------- une pièce */

function renderRoom() {
  const r = room();
  if (!r) return go(board);

  const head =
    '<div class="rhead"><button class="back" id="back" aria-label="Retour">←</button>' +
    (edit
      ? '<input class="field" id="room-name" value="' + esc(r.name) + '" style="max-width:280px" aria-label="Nom de la pièce">'
      : '<span class="rtitle">' + esc(r.name) + "</span>") +
    '<span class="mono">' + r.photos.length + " photo" + (r.photos.length > 1 ? "s" : "") + "</span>" +
    '<span class="ml" style="display:flex;gap:8px;align-items:center">' +
    (edit
      ? '<button class="btn" id="add-photos">+ Ajouter des photos</button>' +
        '<button class="btn solid" id="save-room">Sauver</button>'
      : '<button class="btn" id="edit-room">Modifier</button>') +
    "</span></div>";

  let body;
  if (edit) {
    body =
      '<textarea class="rdesc" id="room-desc" placeholder="Décrivez la pièce : ce que vous voulez, les détails qui comptent.">' +
        esc(r.description || "") + "</textarea>" +
      '<button class="addzone" id="add-photos-2"><span class="plus">+</span><span>Ajouter des photos</span></button>' +
      '<div class="editrows">' +
      r.photos.map((p, i) =>
        '<div class="erow"><div style="position:relative">' +
        '<button class="kill" data-kill-photo="' + p.id + '" aria-label="Supprimer la photo">×</button>' +
        '<div class="shot"><img src="' + esc(photoUrl(p.thumb_path)) + '" alt="" loading="lazy" decoding="async"></div>' +
        "</div><div class=\"side\"><span class=\"ix\">photo " + (i + 1) + " / " + r.photos.length + "</span>" +
        '<input class="field" data-caption="' + p.id + '" value="' + esc(p.caption || "") +
        '" placeholder="Pourquoi cette photo ?" aria-label="Légende de la photo"></div></div>').join("") +
      "</div>" +
      '<div class="foot"><span class="note">Les photos sont compressées sur votre appareil avant l\'envoi</span>' +
      '<button class="btn danger" id="kill-this-room">Supprimer la pièce</button></div>';
  } else {
    body =
      (r.description
        ? '<p class="roomdesc">' + esc(r.description) + "</p>"
        : '<p class="roomdesc none">Pas encore de description pour cette pièce.</p>') +
      (r.photos.length
        ? '<div class="mosaic">' + r.photos.map((p) =>
            '<button class="tile" data-photo="' + p.id + '">' +
            '<img src="' + esc(photoUrl(p.thumb_path)) + '" alt="" loading="lazy" decoding="async">' +
            "</button>").join("") + "</div>"
        : '<p class="msg">Aucune photo. Cliquez sur « Modifier » pour en ajouter.</p>');
  }

  app.innerHTML = head + body;

  app.querySelector("#back").onclick = () => go(board);

  const ed = app.querySelector("#edit-room");
  if (ed) ed.onclick = () => { edit = true; render(); };

  const sv = app.querySelector("#save-room");
  if (sv) sv.onclick = () => saveRoom();

  app.querySelectorAll("[data-caption]").forEach((el) => {
    el.oninput = () => {
      const p = r.photos.find((x) => x.id === el.dataset.caption);
      if (p) p.caption = el.value;
      queueCaption(el.dataset.caption, el.value);
    };
  });

  app.querySelectorAll("[data-photo]").forEach((el) =>
    el.onclick = () => lightbox(r.photos.find((p) => p.id === el.dataset.photo)));

  app.querySelectorAll("[data-kill-photo]").forEach((el) =>
    el.onclick = () => removePhoto(el.dataset.killPhoto));

  const kr = app.querySelector("#kill-this-room");
  if (kr) kr.onclick = () => removeRoom(r.id);

  [app.querySelector("#add-photos"), app.querySelector("#add-photos-2")]
    .forEach((el) => { if (el) el.onclick = () => pickInto(r); });
}

async function saveRoom() {
  const r = room();
  if (!r) return;
  const name = (app.querySelector("#room-name")?.value || "").trim();
  const desc = (app.querySelector("#room-desc")?.value || "").trim();
  if (!name) return oops("Une pièce a besoin d'un nom.");

  const { error } = await sb.from("confignon_rooms")
    .update({ name, description: desc, updated_at: new Date().toISOString() })
    .eq("id", r.id);
  if (error) return oops(error);

  r.name = name;
  r.description = desc;
  edit = false;
  render();
}

let captionTimers = {};
function queueCaption(id, value) {
  clearTimeout(captionTimers[id]);
  captionTimers[id] = setTimeout(async () => {
    const { error } = await sb.from("confignon_photos").update({ caption: value }).eq("id", id);
    if (error) oops(error);
  }, 700);
}

async function removePhoto(id, inRoom) {
  const r = inRoom || room();
  const i = r.photos.findIndex((p) => p.id === id);
  if (i < 0) return;
  const gone = r.photos[i];
  r.photos.splice(i, 1);
  render();

  const { error } = await sb.from("confignon_photos").delete().eq("id", id);
  if (error) { r.photos.splice(i, 0, gone); render(); return oops(error); }

  let undone = false;
  toast("Photo supprimée", "Annuler", async () => {
    undone = true;
    const { error: e1 } = await sb.from("confignon_photos").insert({
      id: gone.id, room_id: r.id, thumb_path: gone.thumb_path, large_path: gone.large_path,
      caption: gone.caption || "", position: gone.position || 0,
    });
    if (e1) return oops(e1);
    r.photos.splice(i, 0, gone);
    render();
  });

  setTimeout(() => {
    if (undone) return;
    sb.storage.from(BUCKET).remove([gone.thumb_path, gone.large_path]);
  }, GRACE_MS);
}

/* ------------------------------------------------------- photos : l'envoi */

/* Redimensionnement et réencodage sur l'appareil. Deux tailles seulement :
   l'original n'est pas conservé, 1800 px suffit largement à montrer une
   inspiration, et le gigaoctet gratuit tient alors près de deux mille photos. */
async function shrink(file, maxSide, quality) {
  let src = null;
  try {
    src = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (e) {
    src = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("format illisible"));
      img.src = URL.createObjectURL(file);
    });
  }
  const side = Math.max(src.width, src.height);
  const scale = Math.min(1, maxSide / side);
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d").drawImage(src, 0, 0, w, h);
  if (src.close) src.close();

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/webp", quality));
  if (!blob) throw new Error("conversion impossible");
  return { blob, w, h };
}

/* La pièce visée par le prochain envoi : une pièce ouverte, ou la galerie,
   dont la pièce unique n'est créée qu'au moment où une photo arrive. */
let pendingTarget = null;

function pickInto(target) {
  pendingTarget = target;
  picker.click();
}

/* Envoi d'un lot de fichiers dans une pièce. Chaque photo est compressée sur
   l'appareil, déposée en deux tailles, puis inscrite en base. Renvoie le
   nombre d'envois réussis et la liste des échecs. */
async function uploadFiles(r, files, progress) {
  let done = 0;
  const failed = [];

  for (const file of files) {
    if (progress) progress(done + 1, files.length);
    try {
      const id = crypto.randomUUID();
      const base = board + "/" + r.id + "/" + id;
      const thumbPath = base + "-t.webp";
      const largePath = base + "-l.webp";

      const [thumb, large] = await Promise.all([
        shrink(file, THUMB_SIDE, 0.72),
        shrink(file, LARGE_SIDE, 0.82),
      ]);

      const up = async (path, blob) => {
        const { error } = await sb.storage.from(BUCKET)
          .upload(path, blob, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
        if (error) throw error;
      };
      await up(thumbPath, thumb.blob);
      await up(largePath, large.blob);

      const position = r.photos.length
        ? Math.max(...r.photos.map((p) => p.position || 0)) + 1 : 0;

      const { data, error } = await sb.from("confignon_photos").insert({
        id, room_id: r.id, thumb_path: thumbPath, large_path: largePath,
        caption: "", position, width: large.w, height: large.h,
      }).select().single();
      if (error) throw error;

      r.photos.push(data);
      done++;
    } catch (e) {
      failed.push(file.name + " — " + (e.message || "échec"));
    }
  }
  return { done, failed };
}

picker.onchange = async () => {
  const files = Array.from(picker.files || []);
  picker.value = "";
  if (!files.length) return;

  let r = pendingTarget;
  pendingTarget = null;
  try {
    if (!r && isGallery()) r = await galleryRoom();
  } catch (e) { return oops(e); }
  if (!r) return;

  const progress = (n, total) => {
    const zone = app.querySelector("#add-photos-2");
    if (zone) {
      zone.classList.add("busy");
      zone.innerHTML = '<span class="plus">↑</span><span>Envoi ' + n + " sur " + total + "…</span>";
    }
    const btn = app.querySelector("#add-photos");
    if (btn) btn.disabled = true;
  };

  const { done, failed } = await uploadFiles(r, files, progress);
  render();

  if (failed.length) oops(failed.length + " photo(s) non envoyée(s) : " + failed[0]);
  else if (done) toast(done + " photo" + (done > 1 ? "s" : "") + " ajoutée" + (done > 1 ? "s" : ""));
};

/* ------------------------------------------------------ créer une pièce */

/* Une seule fenêtre : on nomme la pièce et on dépose ses photos dans la
   foulée. Rien n'est écrit tant qu'on n'a pas validé. */
function openNewRoom() {
  let files = [];

  const box = document.createElement("div");
  box.className = "modal";
  box.innerHTML =
    '<div class="modal-card" role="dialog" aria-label="Ajouter une pièce">' +
      '<div class="mono">Ajouter une pièce</div>' +
      '<input class="field" id="nr-name" placeholder="Salle de bain, entrée, dressing…" aria-label="Nom de la pièce">' +
      '<button class="addzone" id="nr-add"><span class="plus">+</span><span>Ajouter des photos</span></button>' +
      '<div class="thumbs" id="nr-thumbs"></div>' +
      '<p class="msg" id="nr-msg" hidden></p>' +
      '<div class="modal-menu">' +
        '<button class="btn quiet" id="nr-cancel">Annuler</button>' +
        '<button class="btn solid" id="nr-ok">Créer la pièce</button>' +
      "</div>" +
    "</div>" +
    '<input type="file" id="nr-files" accept="image/*" multiple hidden>';
  document.body.appendChild(box);

  const name = box.querySelector("#nr-name");
  const thumbs = box.querySelector("#nr-thumbs");
  const msg = box.querySelector("#nr-msg");
  const input = box.querySelector("#nr-files");
  const ok = box.querySelector("#nr-ok");
  name.focus();

  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", onKey);
  box.onclick = (e) => { if (e.target === box) close(); };

  const paint = () => {
    thumbs.innerHTML = files.map((f, i) =>
      '<span class="thumb"><img src="' + URL.createObjectURL(f) + '" alt="">' +
      '<button class="kill" data-drop="' + i + '" aria-label="Retirer">×</button></span>').join("");
    thumbs.querySelectorAll("[data-drop]").forEach((el) =>
      el.onclick = () => { files.splice(Number(el.dataset.drop), 1); paint(); });
  };

  box.querySelector("#nr-add").onclick = () => input.click();
  input.onchange = () => {
    files = files.concat(Array.from(input.files || []));
    input.value = "";
    paint();
  };

  box.querySelector("#nr-cancel").onclick = close;

  ok.onclick = async () => {
    const n = name.value.trim();
    if (!n) {
      msg.hidden = false;
      msg.className = "msg err";
      msg.textContent = "Donnez un nom à la pièce.";
      return name.focus();
    }
    ok.disabled = true;
    msg.hidden = false;
    msg.className = "msg";
    msg.textContent = "Création…";

    const position = rooms.length ? Math.max(...rooms.map((r) => r.position || 0)) + 1 : 0;
    const { data, error } = await sb.from("confignon_rooms")
      .insert({ board, name: n, position }).select().single();
    if (error) { ok.disabled = false; msg.className = "msg err"; msg.textContent = error.message; return; }

    const r = { ...data, photos: [] };
    rooms.push(r);

    let failed = [];
    if (files.length) {
      const res = await uploadFiles(r, files, (i, t) => {
        msg.textContent = "Envoi " + i + " sur " + t + "…";
      });
      failed = res.failed;
    }
    close();
    render();
    if (failed.length) oops(failed.length + " photo(s) non envoyée(s) : " + failed[0]);
  };
}

/* ----------------------------------------------------------- plein écran */

function lightbox(photo) {
  if (!photo) return;
  const box = document.createElement("div");
  box.className = "lightbox";
  box.innerHTML =
    '<button class="x" aria-label="Fermer">×</button>' +
    '<img src="' + esc(photoUrl(photo.large_path)) + '" alt="">' +
    (photo.caption ? "<p>" + esc(photo.caption) + "</p>" : "");
  const close = () => { box.remove(); document.removeEventListener("keydown", onKey); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  box.onclick = (e) => { if (e.target === box || e.target.classList.contains("x")) close(); };
  document.addEventListener("keydown", onKey);
  document.body.appendChild(box);
}

/* --------------------------------------------------- description du board */

function renderDescription() {
  const body = description ||
    '<p class="vide">Rien pour l\'instant. Cliquez sur « Modifier » et décrivez la maison : ' +
    "le nombre de pièces, ce que vous voulez dans chacune.</p>";

  app.innerHTML =
    '<div class="rhead"><button class="back" id="back" aria-label="Retour">←</button>' +
    '<span class="rtitle">Description de la maison</span>' +
    '<span class="mono">' + esc(BOARDS[board].split(" · ")[0]) + "</span>" +
    '<span class="ml" style="display:flex;gap:8px;align-items:center">' +
    (edit
      ? '<button class="btn quiet" id="cancel-desc">Annuler</button>' +
        '<button class="btn solid" id="save-desc">Sauver</button>'
      : '<button class="btn" id="edit-desc">Modifier</button>') +
    "</span></div>" +
    (edit
      ? '<div class="toolbar">' +
        '<button data-cmd="bold" title="Gras" style="font-weight:500">G</button>' +
        '<button data-cmd="italic" title="Italique" style="font-family:var(--serif);font-style:italic">I</button>' +
        '<button data-cmd="h" title="Titre" style="font-size:11px;font-family:var(--mono)">Titre</button>' +
        '<button data-cmd="ul" title="Liste à puces">•</button>' +
        '<button data-cmd="ol" title="Liste numérotée" style="font-size:11px;font-family:var(--mono)">1.</button>' +
        "</div>"
      : "") +
    '<div class="editor" id="editor"' + (edit ? ' contenteditable="true"' : "") + ">" + body + "</div>";

  app.querySelector("#back").onclick = () => go(board);

  const ed = app.querySelector("#edit-desc");
  if (ed) ed.onclick = () => {
    edit = true;
    render();
    const box = app.querySelector("#editor");
    if (!description) box.innerHTML = "<h3>Entrée</h3><ul><li></li></ul>";
    box.focus();
  };

  const cancel = app.querySelector("#cancel-desc");
  if (cancel) cancel.onclick = () => { edit = false; render(); };

  const save = app.querySelector("#save-desc");
  if (save) save.onclick = async () => {
    const html = app.querySelector("#editor").innerHTML;
    const { error } = await sb.from("confignon_descriptions")
      .upsert({ board, html, updated_at: new Date().toISOString() }, { onConflict: "board" });
    if (error) return oops(error);
    description = html;
    edit = false;
    render();
  };

  app.querySelectorAll("[data-cmd]").forEach((el) => {
    el.onmousedown = (e) => {
      e.preventDefault();
      const map = {
        bold: ["bold", null], italic: ["italic", null], h: ["formatBlock", "h3"],
        ul: ["insertUnorderedList", null], ol: ["insertOrderedList", null],
      };
      const [cmd, arg] = map[el.dataset.cmd];
      document.execCommand(cmd, false, arg);
    };
  });
}

/* ---------------------------------------------------------------- démarrage */

window.addEventListener("hashchange", route);

/* Si la session expire ou si quelqu'un se déconnecte ailleurs, on retombe
   proprement sur la porte d'entrée plutôt que sur une page vide. */
sb.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT" && entered) { entered = false; renderGate(); }
});

(async () => {
  const { data } = await sb.auth.getSession();
  entered = !!(data && data.session);
  route();
})();
