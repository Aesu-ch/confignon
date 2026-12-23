/* Confignon — mood board des deux villas jumelles.

   Trois espaces : l'intérieur Lovera, l'intérieur Walder, et l'extérieur,
   qui se regarde une villa à la fois puisque les deux façades doivent
   s'accorder. Une photo porte elle-même son classement : section, puis
   étage et espace pour un intérieur, villa et partie pour l'extérieur.

   Un seul mot de passe, demandé à l'ouverture et retenu par l'appareil. Il
   ne vit pas dans ce fichier : Supabase le vérifie, et sans session la base
   ne rend rien.

   Les photos sont redimensionnées et converties en WebP sur l'appareil, en
   deux tailles : une vignette pour les mosaïques, une grande pour le plein
   écran. L'original n'est pas conservé. */

const SUPABASE_URL = "https://gfpffprwjxkkfxxelgiw.supabase.co";
const SUPABASE_KEY = "sb_publishable_B1S4ltR6agTUBMi9cn2jqg_d5ZamIV3";
const BUCKET       = "confignon-photos";

/* Compte partagé : l'adresse ne protège rien et ne sert qu'à le nommer. */
const ACCOUNT = "maison@confignon.ch";

const VILLAS = { lovera: "Villa Lovera", walder: "Villa Walder" };
const BRIEFS = { lovera: "Lovera", walder: "Walder", exterieur: "Extérieur" };
const FLOORS = { ss: "Sous-sol", rez: "Rez-de-chaussée", et1: "Premier étage" };
const CODE   = { ss: "—1", rez: "0", et1: "+1" };
const PARTS  = { facade: "Façade", garage: "Garage", jardin: "Jardin", terrasse: "Terrasse" };

/* Listes figées : on choisit un espace, on n'en crée pas. */
const SPACES = {
  ss:  ["Entrée 1", "Entrée 2", "Buanderie", "Cave", "Fitness", "Chambre d'amis",
        "Bureau", "Salle de bain 1", "Salle de jeux", "Couloir"],
  rez: ["Salon", "Cuisine", "Salle à manger", "Bureau", "Salle de bain 1",
        "Chambre 1", "Chambre 2", "Salle de bain 2"],
  et1: ["Chambre 1", "Chambre 2", "Chambre 3", "Chambre 4", "Salle de bain 1",
        "Salle de bain 2", "Couloir", "Dressing", "Suite parentale", "Bureau",
        "Espace commun", "Salle de jeux"],
};

const THUMB_SIDE = 900;    // mosaïques
const LARGE_SIDE = 2000;   // plein écran
const GRACE_MS   = 7000;   // sursis avant qu'une suppression soit définitive

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true },
});

const app = document.getElementById("app");
const pick = document.getElementById("pick");

let entered = false;
let images = [];
let briefs = { lovera: "", walder: "", exterieur: "" };
let briefEdit = false;
let briefDraft = null;   // la frappe en cours, tant qu'elle n'est pas enregistrée
let aRedessiner = false; // une relecture attend qu'on ait fini
let loading = false;
let view = { screen: "cover", board: null, villa: null, menu: false, open: null, filtre: null };
let full = null, dlg = null, undoEl = null, undoTimer = null;

/* ------------------------------------------------------------------ outils */

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* Bucket public : URL directe, donc cache CDN. Les chemins sont des UUID. */
const url = (path) => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path}`;

const label = (p) => p.section === "exterieur"
  ? "Extérieur · " + PARTS[p.part]
  : VILLAS[p.section] + " · " + FLOORS[p.floor] + " · " + p.space;

function toast(message, actionLabel, onAction) {
  clearTimeout(undoTimer);
  if (undoEl) undoEl.remove();
  undoEl = document.createElement("div");
  undoEl.className = "undo";
  const span = document.createElement("span");
  span.textContent = message;
  undoEl.appendChild(span);
  if (actionLabel) {
    const b = document.createElement("button");
    b.textContent = actionLabel;
    b.onclick = () => { undoEl.remove(); undoEl = null; onAction(); };
    undoEl.appendChild(b);
  }
  document.body.appendChild(undoEl);
  undoTimer = setTimeout(() => { if (undoEl) { undoEl.remove(); undoEl = null; } },
    actionLabel ? GRACE_MS : 4500);
}

/* Personne ne doit se faire redessiner l'écran sous les doigts : ni celui
   qui écrit le brief, ni celui qui remplit la fenêtre d'ajout, ni celui qui
   regarde une photo en grand. Les données arrivent quand même en silence,
   et l'écran se met à jour dès qu'on a fini. */
function occupe() {
  return briefEdit || !!dlg || !!full || !!document.querySelector(".ask");
}

function reprendre() {
  if (aRedessiner && !occupe()) { aRedessiner = false; render(); }
}

const oops = (e) => toast(typeof e === "string" ? e : (e?.message || "Échec."));

/* -------------------------------------------------------------- navigation */

function readHash() {
  const p = (location.hash || "").replace(/^#\/?/, "").split("/").filter(Boolean);
  if (p[0] === "brief") return { board: "brief", villa: BRIEFS[p[1]] ? p[1] : "lovera" };
  if (p[0] === "exterieur") return { board: "exterieur", villa: null };
  if (VILLAS[p[0]]) return { board: p[0], villa: null };
  return { board: null, villa: null };
}

function go(board, villa) {
  const h = !board ? "#/" : "#/" + board + (villa ? "/" + villa : "");
  if (location.hash === h) route(); else location.hash = h;
}

function route() {
  const w = readHash();
  view.menu = false;
  view.board = w.board;
  view.villa = w.villa;
  view.screen = w.board ? "board" : "cover";
  view.filtre = null;
  briefEdit = false;
  briefDraft = null;
  render();
  refresh();
}

/* ------------------------------------------------------------------ entrée */

function renderGate(error) {
  app.innerHTML =
    '<div class="band"></div>' +
    '<div class="gate"><form id="gate-form" autocomplete="off">' +
      '<div class="mk">Confignon</div>' +
      "<p>Mood board des deux villas. Entrez le mot de passe pour ouvrir la page.</p>" +
      '<input type="password" id="pw" inputmode="numeric" aria-label="Mot de passe" autocomplete="current-password">' +
      (error ? '<p class="err">' + esc(error) + "</p>" : "") +
      '<button type="submit" class="btn solid" id="ok">Entrer</button>' +
      '<span class="mono">Une seule fois par appareil</span>' +
    "</form></div>";

  const input = app.querySelector("#pw");
  input.focus();
  app.querySelector("#gate-form").onsubmit = async (e) => {
    e.preventDefault();
    const btn = app.querySelector("#ok");
    btn.disabled = true;
    btn.textContent = "Un instant…";
    const { error: err } = await sb.auth.signInWithPassword({
      email: ACCOUNT, password: input.value,
    });
    if (err) {
      return renderGate(/Invalid/i.test(err.message)
        ? "Mot de passe incorrect." : "Connexion impossible : " + err.message);
    }
    entered = true;
    await load();
    ecouter();
    route();
  };
}

/* ---------------------------------------------------------------- lecture */

async function load() {
  loading = true;
  const { data, error } = await sb
    .from("confignon_images")
    .select("id,section,floor,space,villa,part,description,thumb_path,large_path,width,height,position,created_at")
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  loading = false;
  if (error) { images = []; return oops(error); }
  images = data || [];
  await loadBriefs();
}

async function loadBriefs() {
  const { data } = await sb.from("confignon_briefs").select("villa,html");
  (data || []).forEach((b) => { briefs[b.villa] = b.html || ""; });
}

/* Relecture silencieuse : on ne vide pas l'écran, on le remplace une fois
   les nouvelles données arrivées. Sert à rattraper ce que les autres ont
   déposé pendant qu'on regardait ailleurs. */
let relecture = null;
async function refresh() {
  if (!entered || relecture) return;
  relecture = (async () => {
    const { data, error } = await sb
      .from("confignon_images")
      .select("id,section,floor,space,villa,part,description,thumb_path,large_path,width,height,position,created_at")
      .order("position", { ascending: true })
      .order("created_at", { ascending: true });
    await loadBriefs();
    if (!error && data) {
      const avant = JSON.stringify(images.map((p) => p.id + p.description + p.floor + p.space + p.part));
      const apres = JSON.stringify(data.map((p) => p.id + p.description + p.floor + p.space + p.part));
      images = data;
      if (avant !== apres) {
        if (occupe()) aRedessiner = true; else render();
      }
    }
    relecture = null;
  })();
}

/* Trois filets pour ne jamais rater une photo des autres : à chaque
   changement d'écran, au retour sur l'onglet, et en direct. */
function ecouter() {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) refresh();
  });
  window.addEventListener("focus", refresh);
  sb.channel("confignon-live")
    .on("postgres_changes",
        { event: "*", schema: "public", table: "confignon_images" },
        () => refresh())
    .on("postgres_changes",
        { event: "*", schema: "public", table: "confignon_briefs" },
        () => refresh())
    .subscribe();
}

/* ----------------------------------------------------------------- rendu */

function render() {
  if (!entered) return renderGate();

  let h = "";
  if (view.screen === "cover") {
    h += '<div class="band"><button class="burger" data-menu aria-label="Menu"><i></i><i></i><i></i></button>' +
      '<span class="title"></span>' + addBtn() + "</div>";
    h += '<div class="cover"></div>';
  } else {
    const title = view.board === "brief"
      ? "Brief · " + BRIEFS[view.villa]
      : view.board === "exterieur"
        ? "Extérieur · mood board"
        : VILLAS[view.board];
    h += '<div class="band"><button class="burger" data-menu aria-label="Menu"><i></i><i></i><i></i></button>' +
      '<span class="title">' + esc(title) + "</span>" + addBtn() + "</div>";
    if (view.board === "brief") {
      h += renderBrief();
      app.innerHTML = h + (view.menu ? menuHtml() : "");
      wire();
      return;
    }
    h += '<div class="body">';
    if (loading) {
      h += '<p class="loading">Chargement…</p>';
    } else if (view.board === "exterieur") {
      const duBoard = images.filter((p) => p.section === "exterieur");
      h += chipsHtml(compter(duBoard, (p) => PARTS[p.part]));
      Object.keys(PARTS).forEach((k) => {
        if (view.filtre && PARTS[k] !== view.filtre) return;
        h += section(PARTS[k], "", duBoard.filter((p) => p.part === k));
      });
    } else {
      const duBoard = images.filter((p) => p.section === view.board);
      h += chipsHtml(compter(duBoard, (p) => p.space));
      Object.keys(FLOORS).forEach((f) => {
        const liste = duBoard.filter((p) => p.floor === f &&
          (!view.filtre || p.space === view.filtre));
        if (view.filtre && !liste.length) return;
        h += section(FLOORS[f], CODE[f], liste);
      });
      if (view.filtre && !duBoard.some((p) => p.space === view.filtre)) {
        h += '<p class="empty">aucune photo pour ce filtre</p>';
      }
    }
    h += "</div>";
  }
  if (view.menu) h += menuHtml();
  app.innerHTML = h;
  wire();
}


/* Les filtres ne listent que ce qui existe : un espace sans photo n'a pas
   de raison d'encombrer la barre. Filtrer traverse les étages — c'est ce
   qu'on veut quand on cherche toutes les salles de bain d'un coup. */
function chipsHtml(presentes) {
  if (presentes.length < 2) return "";
  const total = presentes.reduce((n, [, c]) => n + c, 0);
  return '<div class="chips">' +
    '<button class="chip' + (view.filtre ? "" : " on") + '" data-filtre="">Tout<b>' + total + "</b></button>" +
    presentes.map(([nom, n]) =>
      '<button class="chip' + (view.filtre === nom ? " on" : "") + '" data-filtre="' + esc(nom) + '">' +
      esc(nom) + "<b>" + n + "</b></button>").join("") + "</div>";
}

function compter(liste, cle) {
  const m = new Map();
  liste.forEach((p) => { const k = cle(p); if (k) m.set(k, (m.get(k) || 0) + 1); });
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
}

function section(title, code, list) {
  return '<div class="fsec"><div class="fhead"><span class="t">' + esc(title) + "</span>" +
    (code ? '<span class="n">' + code + "</span>" : "") +
    '<span class="c">' + list.length + "</span></div>" +
    (list.length
      ? '<div class="grid">' + list.map(tile).join("") + "</div>"
      : '<div class="empty">aucune photo</div>') + "</div>";
}

function tile(p) {
  const dims = (p.width && p.height) ? ' width="' + p.width + '" height="' + p.height + '"' : "";
  return '<button data-full="' + p.id + '">' +
    '<img src="' + esc(url(p.thumb_path)) + '" alt=""' + dims + ' loading="lazy" decoding="async">' +
    '<span class="ov"><span class="k">' + esc(label(p)) + "</span>" +
    (p.description ? '<span class="d">' + esc(p.description) + "</span>" : "") +
    "</span></button>";
}

function menuHtml() {
  const chev = (o) => "<s>" + (o ? "▴" : "▾") + "</s>";
  let h = '<div class="menu"><nav>';
  h += '<div class="msec"><button class="lbl" data-sec="brief">Brief' + chev(view.open === "brief") + "</button>";
  if (view.open === "brief") {
    h += '<div class="floors">' + ["lovera", "walder"].map((v) =>
      '<button data-go="brief" data-villa="' + v + '">' +
      VILLAS[v].replace("Villa ", "") + "</button>").join("") + "</div>";
  }
  h += "</div>";
  h += '<div class="msec"><button class="lbl" data-sec="exterieur">Extérieur' + chev(view.open === "exterieur") + "</button>";
  if (view.open === "exterieur") {
    h += '<div class="floors">' +
      '<button data-go="brief" data-villa="exterieur">Brief</button>' +
      '<button data-go="exterieur">Mood board</button>' +
      "</div>";
  }
  h += "</div>";
  ["walder", "lovera"].forEach((v) => {
    h += '<div class="msec"><button class="lbl" data-sec="' + v + '">' + VILLAS[v] + chev(view.open === v) + "</button>";
    if (view.open === v) {
      h += '<div class="floors">' + Object.keys(FLOORS).map((f) =>
        '<button data-go="' + v + '"><b>' + CODE[f] + "</b>" + FLOORS[f] + "</button>").join("") + "</div>";
    }
    h += "</div>";
  });
  h += '<div class="msec add"><button class="lbl" data-add>Ajouter une photo<s>+</s></button></div>';
  return h + "</nav></div>";
}

function wire() {
  const m = app.querySelector("[data-menu]");
  if (m) m.onclick = () => { view.menu = !view.menu; render(); };
  app.querySelectorAll("[data-sec]").forEach((el) => el.onclick = () => {
    view.open = view.open === el.dataset.sec ? null : el.dataset.sec;
    render();
  });
  app.querySelectorAll("[data-go]").forEach((el) => el.onclick = () =>
    go(el.dataset.go, el.dataset.villa || null));
  const a = app.querySelector("[data-add]");
  if (a) a.onclick = () => { view.menu = false; render(); openDialog({ mode: "add" }); };
  const at = app.querySelector("[data-add-top]");
  if (at) at.onclick = () => { view.menu = false; openDialog({ mode: "add" }); };
  wireBrief();
  app.querySelectorAll("[data-filtre]").forEach((el) => el.onclick = () => {
    view.filtre = el.dataset.filtre || null;
    render();
  });
  app.querySelectorAll("[data-full]").forEach((el) => el.onclick = () => openFull(el.dataset.full));
}


const addBtn = () =>
  '<button class="addbtn" data-add-top aria-label="Ajouter une photo">+</button>';

/* ------------------------------------------------------------------ brief */

/* Le texte vient de notre propre éditeur, mais on le lave quand même :
   seules les balises de mise en forme survivent, aucun attribut. */
const BLOCS = ["P", "DIV", "UL", "OL", "LI", "H1", "H2", "H3", "H4"];

function laver(html) {
  const gardees = ["H1", "H2", "H3", "H4", "P", "UL", "OL", "LI",
                   "B", "STRONG", "I", "EM", "U", "BR"];
  const d = document.createElement("div");
  d.innerHTML = html || "";
  d.querySelectorAll("script,style,iframe,object,embed,link,meta").forEach((el) => el.remove());

  /* L'éditeur du navigateur fabrique parfois des structures impossibles :
     une liste enfermée dans un titre, par exemple. Les puces héritent
     alors du style du titre. On ressort la liste et on jette le titre
     s'il ne lui restait rien. */
  d.querySelectorAll("h1 ul, h2 ul, h3 ul, h4 ul, h1 ol, h2 ol, h3 ol, h4 ol")
    .forEach((liste) => {
      const titre = liste.closest("h1,h2,h3,h4");
      if (!titre) return;
      titre.parentNode.insertBefore(liste, titre.nextSibling);
      if (!titre.textContent.trim()) titre.remove();
    });

  /* Un div qui ne contient que du texte est un paragraphe ; un div qui en
     enveloppe d'autres ne sert à rien. */
  d.querySelectorAll("div").forEach((v) => {
    const enveloppe = [...v.children].some((c) => BLOCS.includes(c.tagName));
    if (enveloppe) { v.replaceWith(...v.childNodes); return; }
    const para = document.createElement("p");
    para.innerHTML = v.innerHTML;
    v.replaceWith(para);
  });

  d.querySelectorAll("*").forEach((el) => {
    if (!gardees.includes(el.tagName)) {
      el.replaceWith(...el.childNodes);
      return;
    }
    [...el.attributes].forEach((a) => el.removeAttribute(a.name));
  });

  // Les balises de style restées vides n'ont plus rien à habiller.
  d.querySelectorAll("b,strong,i,em,u").forEach((el) => {
    if (!el.textContent.trim() && !el.querySelector("br")) el.remove();
  });

  return d.innerHTML.trim();
}

/* ------------------------------------------------------------- le collage */

/* Coller depuis Word, Docs ou Notes dépose un balisage etranger que le
   navigateur insere tel quel. On le reconstruit nous-memes, bloc par bloc et
   dans l'ordre, pour ne garder que ce que le brief sait afficher : titres,
   paragraphes, listes, et le gras / italique / souligne a l'interieur. */

const INLINE_OK = ["B", "STRONG", "I", "EM", "U", "BR"];

function interieur(el) {
  const frag = document.createElement("div");
  frag.innerHTML = el.innerHTML;
  frag.querySelectorAll("*").forEach((n) => {
    if (!INLINE_OK.includes(n.tagName)) { n.replaceWith(...n.childNodes); return; }
    [...n.attributes].forEach((a) => n.removeAttribute(a.name));
  });
  return frag.innerHTML.replace(/\s+/g, " ").trim();
}

function reconstruire(html) {
  const src = document.createElement("div");
  src.innerHTML = html;
  src.querySelectorAll("script,style,meta,link,title,head").forEach((e) => e.remove());

  const sortie = document.createElement("div");
  const poser = (tag, el) => {
    const n = document.createElement(tag);
    n.innerHTML = interieur(el);
    if (n.textContent.trim()) sortie.appendChild(n);
  };

  const parcourir = (noeud) => {
    noeud.childNodes.forEach((enfant) => {
      if (enfant.nodeType === 3) {
        const t = enfant.textContent.replace(/\s+/g, " ").trim();
        if (t) { const p = document.createElement("p"); p.textContent = t; sortie.appendChild(p); }
        return;
      }
      if (enfant.nodeType !== 1) return;
      const tag = enfant.tagName;

      if (/^H[1-6]$/.test(tag)) {
        poser(tag === "H5" || tag === "H6" ? "h4" : tag.toLowerCase(), enfant);
        return;
      }

      if (tag === "UL" || tag === "OL") {
        const liste = document.createElement(tag.toLowerCase());
        /* Les listes imbriquees sont aplaties sur un seul niveau, mais
           gardent leur place dans l'ordre du texte. */
        enfant.querySelectorAll("li").forEach((li) => {
          const copie = li.cloneNode(true);
          copie.querySelectorAll("ul,ol").forEach((n) => n.remove());
          const item = document.createElement("li");
          item.innerHTML = interieur(copie);
          if (item.textContent.trim()) liste.appendChild(item);
        });
        if (liste.children.length) sortie.appendChild(liste);
        return;
      }

      if (["TABLE", "TBODY", "THEAD", "TR", "SECTION", "ARTICLE", "MAIN", "BODY", "HTML"].includes(tag)) {
        parcourir(enfant);
        return;
      }
      if (tag === "TD" || tag === "TH") { poser("p", enfant); return; }
      if (tag === "BR" || tag === "HR") return;

      if (["P", "DIV", "BLOCKQUOTE", "PRE", "FIGURE"].includes(tag)) {
        if (enfant.querySelector("p,div,ul,ol,h1,h2,h3,h4,h5,h6,table,li")) parcourir(enfant);
        else poser("p", enfant);
        return;
      }

      /* Docs et Word enveloppent parfois tout le document dans une balise
         de style. On descend dedans plutot que d'aplatir la page entiere. */
      if (enfant.querySelector("p,div,ul,ol,h1,h2,h3,h4,h5,h6,table,li")) {
        parcourir(enfant);
        return;
      }
      if (enfant.textContent.trim()) poser("p", enfant);
    });
  };

  parcourir(src);
  return sortie.innerHTML;
}

/* Du texte brut : une ligne qui commence par un tiret, une puce ou un numero
   devient un element de liste, le reste devient un paragraphe. */
function texteVersBlocs(texte) {
  const lignes = String(texte || "").replace(/\r/g, "").split("\n");
  const sortie = document.createElement("div");
  let liste = null;

  lignes.forEach((brute) => {
    const ligne = brute.trim();
    if (!ligne) { liste = null; return; }

    const puce = ligne.match(/^[-–—*•·]\s+(.*)$/);
    const numero = ligne.match(/^(\d+)[.)]\s+(.*)$/);

    if (puce || numero) {
      const tag = puce ? "ul" : "ol";
      if (!liste || liste.tagName.toLowerCase() !== tag) {
        liste = document.createElement(tag);
        sortie.appendChild(liste);
      }
      const item = document.createElement("li");
      item.textContent = puce ? puce[1] : numero[2];
      liste.appendChild(item);
      return;
    }

    liste = null;
    const p = document.createElement("p");
    p.textContent = ligne;
    sortie.appendChild(p);
  });

  return sortie.innerHTML;
}

function renderBrief() {
  const v = view.villa;
  const texte = laver(briefs[v] || "");
  let h = '<div class="brief"><div class="briefhead">' +
    '<span class="t">Brief · ' + esc(BRIEFS[v] || "") + "</span>" +
    (briefEdit
      ? '<span class="btn quiet" data-brief-cancel>Annuler</span>' +
        '<span class="btn solid" data-brief-save>Enregistrer</span>'
      : '<span class="btn" data-brief-edit>Modifier</span>') +
    "</div>";

  if (briefEdit) {
    h += '<div class="toolbar">' +
      '<button data-cmd="h1" title="Titre 1" style="font-size:15px">H1</button>' +
      '<button data-cmd="h2" title="Titre 2" style="font-size:14px">H2</button>' +
      '<button data-cmd="h3" title="Titre 3" style="font-size:12.5px">H3</button>' +
      '<button data-cmd="h4" title="Titre 4" style="font-size:12px">H4</button>' +
      '<button data-cmd="p" title="Paragraphe" style="font-family:var(--serif);font-size:14px">P</button>' +
      '<span class="sep"></span>' +
      '<button data-cmd="bold" title="Gras" style="font-weight:500">G</button>' +
      '<button data-cmd="italic" title="Italique" style="font-family:var(--serif);font-style:italic">I</button>' +
      '<button data-cmd="underline" title="Souligné" style="text-decoration:underline">S</button>' +
      '<span class="sep"></span>' +
      '<button data-cmd="ul" title="Liste à puces">•</button>' +
      '<button data-cmd="ol" title="Liste numérotée" style="font-size:11px;font-family:var(--mono)">1.</button>' +
      '<span class="sep"></span>' +
      '<button data-cmd="clear" title="Enlever la mise en forme" style="font-size:12px">Aa</button>' +
      "</div>";
    h += '<div class="doc" id="brief-doc" contenteditable="true">' +
      (briefDraft !== null ? briefDraft : (texte || "<h2>Entrée</h2><ul><li></li></ul>")) + "</div>";
  } else {
    h += '<div class="doc">' + (texte ||
      '<p class="vide">Rien pour l\'instant. Cliquez sur « Modifier » et décrivez ' +
      "la maison : les pièces, l'ambiance, ce qui compte et ce dont vous ne voulez pas.</p>") + "</div>";
  }
  return h + "</div>";
}

function wireBrief() {
  const box0 = app.querySelector("#brief-doc");
  if (box0) {
    box0.oninput = () => { briefDraft = box0.innerHTML; };
    box0.onpaste = (e) => {
      e.preventDefault();
      const presse = e.clipboardData;
      if (!presse) return;
      const html = presse.getData("text/html");
      const brut = presse.getData("text/plain");
      const propre = html ? laver(reconstruire(html)) : texteVersBlocs(brut);
      document.execCommand("insertHTML", false, propre || "");
      briefDraft = box0.innerHTML;
    };
  }

  const ed = app.querySelector("[data-brief-edit]");
  if (ed) ed.onclick = () => {
    briefEdit = true;
    briefDraft = null;
    render();
    const box = app.querySelector("#brief-doc");
    if (box) box.focus();
  };
  const cancel = app.querySelector("[data-brief-cancel]");
  if (cancel) cancel.onclick = () => { briefEdit = false; briefDraft = null; render(); };

  const save = app.querySelector("[data-brief-save]");
  if (save) save.onclick = async () => {
    const box = app.querySelector("#brief-doc");
    const html = laver(box.innerHTML);
    save.textContent = "Un instant…";
    const { error } = await sb.from("confignon_briefs")
      .upsert({ villa: view.villa, html, updated_at: new Date().toISOString() },
              { onConflict: "villa" });
    if (error) { save.textContent = "Enregistrer"; return oops(error); }
    briefs[view.villa] = html;
    briefEdit = false;
    briefDraft = null;
    render();
    toast("Brief enregistré");
  };

  app.querySelectorAll("[data-cmd]").forEach((el) => {
    el.onmousedown = (e) => {
      e.preventDefault();
      const map = {
        h1: ["formatBlock", "h1"], h2: ["formatBlock", "h2"],
        h3: ["formatBlock", "h3"], h4: ["formatBlock", "h4"],
        p: ["formatBlock", "p"],
        bold: ["bold", null], italic: ["italic", null], underline: ["underline", null],
        ul: ["insertUnorderedList", null], ol: ["insertOrderedList", null],
        clear: ["removeFormat", null],
      };
      const [cmd, arg] = map[el.dataset.cmd];
      document.execCommand(cmd, false, arg);
    };
  });
}

/* ----------------------------------------------------------- plein écran */

function openFull(id) {
  const p = images.find((x) => x.id === id);
  if (!p) return;
  closeFull();
  full = document.createElement("div");
  full.className = "full";
  full.innerHTML =
    '<button class="x" aria-label="Fermer">×</button>' +
    '<img src="' + esc(url(p.large_path)) + '" alt="">' +
    (p.description ? '<p class="lgd">' + esc(p.description) + "</p>" : "") +
    '<span class="cnt">' + esc(label(p)) + "</span>" +
    '<span class="facts"><button data-edit>Modifier</button>' +
    '<button class="del" data-del>Supprimer</button></span>';
  full.onclick = (e) => {
    if (e.target === full || e.target.classList.contains("x")) closeFull();
  };
  full.querySelector("[data-edit]").onclick = () => { closeFull(); openDialog({ mode: "edit", photo: p }); };
  full.querySelector("[data-del]").onclick = () => { closeFull(); askDelete(p); };
  document.body.appendChild(full);
}

function closeFull() { if (full) { full.remove(); full = null; } reprendre(); }

/* Une question avant d'effacer, puis un sursis : la ligne part tout de suite
   mais les fichiers restent le temps du délai, si bien qu'« Annuler » remet
   tout en place. */
function askDelete(p) {
  const box = document.createElement("div");
  box.className = "ask";
  box.innerHTML = '<div class="askcard">' +
    "<h4>Supprimer cette photo ?</h4>" +
    "<p>" + (p.description ? "« " + esc(p.description.slice(0, 70)) +
      (p.description.length > 70 ? "…" : "") + " »<br>" : "") + esc(label(p)) + "</p>" +
    '<div class="row"><button class="btn quiet" data-no>Annuler</button>' +
    '<button class="btn solid" data-yes>Supprimer</button></div></div>';
  const close = () => { box.remove(); reprendre(); };
  box.onclick = (e) => { if (e.target === box) close(); };
  box.querySelector("[data-no]").onclick = close;
  box.querySelector("[data-yes]").onclick = () => { close(); remove(p); };
  document.body.appendChild(box);
}

async function remove(p) {
  const i = images.findIndex((x) => x.id === p.id);
  if (i < 0) return;
  images.splice(i, 1);
  render();

  const { error } = await sb.from("confignon_images").delete().eq("id", p.id);
  if (error) { images.splice(i, 0, p); render(); return oops(error); }

  let undone = false;
  toast("Photo supprimée", "Annuler", async () => {
    undone = true;
    const { error: e2 } = await sb.from("confignon_images").insert(record(p, p.id));
    if (e2) return oops(e2);
    images.splice(i, 0, p);
    render();
  });
  setTimeout(() => {
    if (!undone) sb.storage.from(BUCKET).remove([p.thumb_path, p.large_path]);
  }, GRACE_MS);
}

const record = (p, id) => ({
  id, section: p.section, floor: p.floor || null, space: p.space || null,
  villa: p.villa || null, part: p.part || null, description: p.description || "",
  thumb_path: p.thumb_path, large_path: p.large_path,
  width: p.width, height: p.height, position: p.position || 0,
});

/* ------------------------------------------------- photos : compression */

/* Deux tailles produites sur l'appareil. Envoyer 400 Ko au lieu de 5 Mo,
   c'est la différence entre quelques secondes et une minute en 4G. */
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
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d").drawImage(src, 0, 0, w, h);
  if (src.close) src.close();
  const blob = await new Promise((r) => canvas.toBlob(r, "image/webp", quality));
  if (!blob) throw new Error("conversion impossible");
  return { blob, w, h };
}

async function upload(file, section, onStep) {
  const id = crypto.randomUUID();
  const base = section + "/" + id;
  if (onStep) onStep("Compression…");
  const [thumb, large] = await Promise.all([
    shrink(file, THUMB_SIDE, 0.72),
    shrink(file, LARGE_SIDE, 0.82),
  ]);
  if (onStep) onStep("Envoi…");
  const put = async (path, blob) => {
    const { error } = await sb.storage.from(BUCKET).upload(path, blob, {
      contentType: "image/webp", cacheControl: "31536000", upsert: false,
    });
    if (error) throw error;
  };
  await put(base + "-t.webp", thumb.blob);
  await put(base + "-l.webp", large.blob);
  return {
    thumb_path: base + "-t.webp", large_path: base + "-l.webp",
    width: thumb.w, height: thumb.h,
  };
}

/* ------------------------------------------------------ ajouter/modifier */

function openDialog(opt) {
  const edit = opt.mode === "edit";
  const p = opt.photo;
  const d = {
    file: null,
    preview: edit ? url(p.thumb_path) : null,
    section: edit ? p.section : null,
    floor: edit ? p.floor : null,
    space: edit ? p.space : null,
    villa: edit ? p.villa : null,
    part: edit ? p.part : null,
    description: edit ? (p.description || "") : "",
  };

  dlg = document.createElement("div");
  dlg.className = "dlg";
  document.body.appendChild(dlg);
  const close = () => { if (dlg) { dlg.remove(); dlg = null; } reprendre(); };

  const paint = (busy) => {
    const ext = d.section === "exterieur";
    let h = '<div class="card"><div class="cardbody"><span class="ttl">' +
      (edit ? "Modifier la photo" : "Ajouter une photo") + "</span>";
    h += '<button class="drop' + (d.preview ? " filled" : "") + '" data-pick>' +
      (d.preview
        ? '<img src="' + esc(d.preview) + '" alt=""><span class="swap">changer</span>'
        : '<span class="plus">+</span><span>Choisir une photo</span>') + "</button>";

    h += '<div class="frow"><span class="flab">Section</span><div class="seg">' +
      [["exterieur", "Extérieur"], ["walder", "Villa Walder"], ["lovera", "Villa Lovera"]]
        .map(([k, v]) => '<button data-sec="' + k + '"' + (d.section === k ? ' class="on"' : "") + ">" + v + "</button>").join("") +
      "</div></div>";

    if (ext) {
      h += '<div class="frow"><span class="flab">Partie</span><div class="seg">' +
        Object.keys(PARTS).map((k) => '<button data-part="' + k + '"' +
          (d.part === k ? ' class="on"' : "") + ">" + PARTS[k] + "</button>").join("") +
        "</div></div>";
    } else {
      h += '<div class="frow"><span class="flab">Étage</span><div class="seg">' +
        Object.keys(FLOORS).map((f) => '<button data-floor="' + f + '"' +
          (d.floor === f ? ' class="on"' : "") + ">" + FLOORS[f] + "</button>").join("") +
        "</div></div>";
      h += '<div class="frow"><span class="flab">Espace</span>' +
        '<select class="sel" data-space' + (d.floor ? "" : " disabled") + ">" +
        (d.floor
          ? '<option value="">Choisir un espace</option>' + SPACES[d.floor].map((x) =>
              "<option" + (d.space === x ? " selected" : "") + ">" + x + "</option>").join("")
          : "<option>Choisissez d'abord un étage</option>") +
        "</select></div>";
    }

    h += '<div class="frow"><span class="flab">Description <em>facultatif</em></span>' +
      '<textarea class="ta" data-desc placeholder="Une précision, si vous en avez une.">' +
      esc(d.description) + "</textarea></div>";
    h += '<p class="err" data-err hidden></p></div>';
    h += '<div class="menu2">' + (edit ? '<button class="btn danger" data-kill>Supprimer</button>' : "") +
      '<button class="btn quiet" data-cancel>Annuler</button>' +
      '<button class="btn solid" data-ok' + (busy ? " disabled" : "") + ">" +
      (busy || (edit ? "Enregistrer" : "Ajouter")) + "</button></div></div>";
    dlg.innerHTML = h;

    dlg.onclick = (e) => { if (e.target === dlg) close(); };
    dlg.querySelector("[data-pick]").onclick = () => {
      pick.onchange = () => {
        const f = (pick.files || [])[0];
        pick.value = "";
        if (!f) return;
        d.file = f;
        d.preview = URL.createObjectURL(f);
        paint();
      };
      pick.click();
    };
    dlg.querySelectorAll("[data-sec]").forEach((el) => el.onclick = () => {
      d.section = el.dataset.sec;
      if (d.section === "exterieur") { d.floor = null; d.space = null; }
      else { d.villa = null; d.part = null; }
      paint();
    });
    dlg.querySelectorAll("[data-villa]").forEach((el) => el.onclick = () => { d.villa = el.dataset.villa; paint(); });
    dlg.querySelectorAll("[data-part]").forEach((el) => el.onclick = () => { d.part = el.dataset.part; paint(); });
    dlg.querySelectorAll("[data-floor]").forEach((el) => el.onclick = () => {
      if (d.floor !== el.dataset.floor) d.space = null;
      d.floor = el.dataset.floor;
      paint();
    });
    const sp = dlg.querySelector("[data-space]");
    if (sp) sp.onchange = () => { d.space = sp.value || null; };
    const ta = dlg.querySelector("[data-desc]");
    ta.oninput = () => { d.description = ta.value; };
    dlg.querySelector("[data-cancel]").onclick = close;
    const kill = dlg.querySelector("[data-kill]");
    if (kill) kill.onclick = () => { close(); askDelete(p); };
    dlg.querySelector("[data-ok]").onclick = submit;
  };

  const fail = (m) => {
    const e = dlg.querySelector("[data-err]");
    if (!e) return;
    e.hidden = false;
    e.textContent = m;
  };

  async function submit() {
    if (!edit && !d.file) return fail("Choisissez une photo.");
    if (!d.section) return fail("Choisissez une section.");
    if (d.section === "exterieur") {
      if (!d.part) return fail("Choisissez une partie.");
    } else {
      if (!d.floor) return fail("Choisissez un étage.");
      if (!d.space) return fail("Choisissez un espace.");
    }

    try {
      let files = null;
      if (d.file) {
        paint("Compression…");
        files = await upload(d.file, d.section, (s) => paint(s));
      }
      paint("Enregistrement…");

      const row = {
        section: d.section,
        floor: d.section === "exterieur" ? null : d.floor,
        space: d.section === "exterieur" ? null : d.space,
        villa: null,
        part: d.section === "exterieur" ? d.part : null,
        description: d.description.trim(),
        updated_at: new Date().toISOString(),
      };
      if (files) Object.assign(row, files);

      if (edit) {
        const old = { thumb_path: p.thumb_path, large_path: p.large_path };
        const { data, error } = await sb.from("confignon_images")
          .update(row).eq("id", p.id).select().single();
        if (error) throw error;
        images[images.findIndex((x) => x.id === p.id)] = data;
        if (files) sb.storage.from(BUCKET).remove([old.thumb_path, old.large_path]);
      } else {
        row.position = images.length ? Math.max(...images.map((x) => x.position || 0)) + 1 : 0;
        const { data, error } = await sb.from("confignon_images")
          .insert(row).select().single();
        if (error) throw error;
        images.push(data);
      }

      close();
      if (row.section === "exterieur") go("exterieur");
      else go(row.section);
      toast(edit ? "Photo modifiée" : "Photo ajoutée");
    } catch (e) {
      paint();
      fail(e.message || "Échec de l'envoi.");
    }
  }

  paint();
}

/* La hauteur réellement visible, mesurée plutôt que devinée.

   Les unités CSS mentent sur téléphone : vh ignore la barre d'outils du
   navigateur, dvh la suit mais pas le clavier. visualViewport, lui, donne
   exactement ce que l'œil voit. On la publie en variable CSS, et les
   fenêtres s'y accrochent — le bouton « Ajouter » reste atteignable, même
   clavier ouvert. */
function suivreEcran() {
  const vv = window.visualViewport;
  const poser = () => document.documentElement.style.setProperty(
    "--vvh", Math.round(vv ? vv.height : window.innerHeight) + "px");
  poser();
  if (vv) {
    vv.addEventListener("resize", poser);
    vv.addEventListener("scroll", poser);
  } else {
    window.addEventListener("resize", poser);
    window.addEventListener("orientationchange", poser);
  }
}

/* ---------------------------------------------------------------- clavier */

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (full) closeFull();
  else if (dlg) { dlg.remove(); dlg = null; }
});

window.addEventListener("hashchange", () => { if (entered) route(); });

sb.auth.onAuthStateChange((event) => {
  if (event === "SIGNED_OUT" && entered) { entered = false; renderGate(); }
});

(async () => {
  suivreEcran();
  const { data } = await sb.auth.getSession();
  entered = !!(data && data.session);
  if (entered) { await load(); ecouter(); }
  route();
})();
