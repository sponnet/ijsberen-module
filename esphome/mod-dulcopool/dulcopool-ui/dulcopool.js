// Eigen startpagina van mod-dulcopool (http://mod-dulcopool.local).
// Drie blokken (Zwembad, Pompen, Beheer) en daaronder de live logs. Alle waarden komen live
// binnen via /events (Server-Sent Events van ESPHome); de schakelaar en de herstartknop sturen
// een POST naar de REST-API van de webserver. Onderaan, ingeklapt, alle andere waarden van de
// module (ruwe Modbus-registers e.d.) voor wie ter plaatse iets moet nakijken.

const TITEL = "Zwembad – IJsberen Boom";

// De HTML van ESPHome heeft geen viewport-tag: zonder deze regel toont een gsm de pagina als
// een uitgezoomde desktoppagina van 980 px breed.
if (!document.querySelector('meta[name="viewport"]')) {
  const m = document.createElement("meta");
  m.name = "viewport";
  m.content = "width=device-width, initial-scale=1, viewport-fit=cover";
  document.head.prepend(m);
}
const kleur = document.createElement("meta");
kleur.name = "color-scheme";
kleur.content = "light dark";
document.head.append(kleur);

// Entiteiten zoals ze in mod-dulcopool.yaml heten ("domein/Naam").
const SCHAKELAAR = "switch/Pompen: hoog debiet";
const HERSTART = "button/Herstarten";

const tekstPomp = (a) => (a ? "Draait" : "Draait niet");
const tekstStoring = (a) => (a ? "Storing" : "OK");

// Per blok de rijen; "alarm" kleurt een binaire waarde rood als ze aan staat,
// "alarmUit" kleurt ze rood als ze uit staat.
const BLOKKEN = [
  {
    titel: "Zwembad",
    rijen: [
      { id: "sensor/pH", label: "pH" },
      { id: "sensor/Vrij chloor", label: "Vrije chloor" },
      { id: "sensor/Watertemperatuur", label: "Temperatuur" },
      { id: "sensor/Redox", label: "Redox" },
    ],
  },
  {
    titel: "Pompen",
    rijen: [
      { id: "sensor/Pompen: debiet", label: "Debiet" },
      { id: "binary_sensor/Pompen: storing 1", label: "Storing pomp 1", tekst: tekstStoring, alarm: true },
      { id: "binary_sensor/Pompen: storing 2", label: "Storing pomp 2", tekst: tekstStoring, alarm: true },
      { id: "binary_sensor/Pompen: pomp 1", label: "Pomp 1", tekst: tekstPomp, aan: true },
      { id: "binary_sensor/Pompen: pomp 2", label: "Pomp 2", tekst: tekstPomp, aan: true },
      { id: "binary_sensor/Pompen: verbinding", label: "Verbinding",
        tekst: (a) => (a ? "OK" : "Geen verbinding"), alarmUit: true },
    ],
    schakelaar: true,
  },
  { titel: "Beheer", herstart: true },
];

// ---------- hulpfuncties ----------

// Oude notatie van ESPHome ("domein-object_id"), voor het geval name_id ontbreekt.
function oudeId(id) {
  const i = id.indexOf("/");
  const naam = id.slice(i + 1).toLowerCase().replace(/ /g, "_").replace(/[^a-z0-9_-]/g, "_");
  return id.slice(0, i) + "-" + naam;
}
function sleutel(d) {
  if (d.name_id) return d.name_id;
  return d.id || "";
}
const restUrl = (id) => {
  const i = id.indexOf("/");
  return "/" + id.slice(0, i) + "/" + encodeURIComponent(id.slice(i + 1));
};
function el(tag, cls, tekst) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (tekst !== undefined) e.textContent = tekst;
  return e;
}

// ---------- opbouw van de pagina ----------

const app = el("main");
app.id = "dulco";
const kop = el("header", "kop");
kop.append(el("h1", "", TITEL));
const verbinding = el("div", "verbinding", "Verbinden…");
verbinding.setAttribute("role", "status");
kop.append(verbinding);
app.append(kop);

const velden = new Map(); // id -> lijst van {el, rij}
const kaarten = el("div", "kaarten");
app.append(kaarten);

let schakelaarKnoppen = null;
let herstartKnop = null;

for (const blok of BLOKKEN) {
  const kaart = el("section", "kaart");
  kaart.append(el("h2", "", blok.titel));
  const dl = el("dl");
  for (const rij of blok.rijen || []) {
    const dd = el("dd", "", "–");
    dl.append(el("dt", "", rij.label), dd);
    const sleutels = [rij.id, oudeId(rij.id)];
    for (const s of sleutels) {
      if (!velden.has(s)) velden.set(s, []);
      velden.get(s).push({ el: dd, rij });
    }
  }
  if (dl.childElementCount) kaart.append(dl);

  if (blok.schakelaar) {
    const wrap = el("div", "schakelaar");
    wrap.append(el("span", "schak-label", "Debiet pompen"));
    const groep = el("div", "segment");
    groep.setAttribute("role", "group");
    groep.setAttribute("aria-label", "Debiet pompen");
    const laag = el("button", "", "Laag");
    const hoog = el("button", "", "Hoog");
    laag.type = hoog.type = "button";
    groep.append(laag, hoog);
    wrap.append(groep);
    const melding = el("div", "melding");
    melding.setAttribute("aria-live", "polite");
    kaart.append(wrap, melding);
    schakelaarKnoppen = { laag, hoog, melding };
    laag.addEventListener("click", () => schakel(false));
    hoog.addEventListener("click", () => schakel(true));
  }

  if (blok.herstart) {
    herstartKnop = el("button", "herstart", "Module herstarten");
    herstartKnop.type = "button";
    herstartKnop.addEventListener("click", herstart);
    kaart.append(herstartKnop);
    kaart.append(el("p", "uitleg", "De module start opnieuw op; de pagina verbindt daarna vanzelf opnieuw."));
  }
  kaarten.append(kaart);
}

// Logs
const logboek = el("section", "kaart logboek");
const logKop = el("div", "log-kop");
logKop.append(el("h2", "", "Logs"));
const wis = el("button", "klein", "Wissen");
wis.type = "button";
logKop.append(wis);
const regels = el("div", "regels");
logboek.append(logKop, regels);
app.append(logboek);

// Alle andere waarden (ingeklapt)
const alles = el("details", "kaart alles");
alles.append(el("summary", "", "Alle waarden van de module"));
const allesLijst = el("dl");
alles.append(allesLijst);
app.append(alles);
const allesRijen = new Map();

document.body.append(app);
document.title = TITEL;

// ---------- toestand ----------

let verbonden = false;
let hoogDebiet = null; // true / false / null (onbekend)
let bezig = false;
let bezigTimer = null;

function toonVerbinding() {
  verbinding.textContent = verbonden ? "Live" : "Geen verbinding met de module";
  verbinding.classList.toggle("fout", !verbonden);
}

function toonSchakelaar() {
  if (!schakelaarKnoppen) return;
  const { laag, hoog } = schakelaarKnoppen;
  laag.classList.toggle("actief", hoogDebiet === false);
  hoog.classList.toggle("actief", hoogDebiet === true);
  laag.setAttribute("aria-pressed", hoogDebiet === false ? "true" : "false");
  hoog.setAttribute("aria-pressed", hoogDebiet === true ? "true" : "false");
  const uit = !verbonden || hoogDebiet === null || bezig;
  laag.disabled = uit || hoogDebiet === false;
  hoog.disabled = uit || hoogDebiet === true;
  if (!bezig) {
    schakelaarKnoppen.melding.className = "melding";
    schakelaarKnoppen.melding.textContent =
      hoogDebiet === null && verbonden ? "Stand van de pompen onbekend (geen verbinding met mod-pompen?)" : "";
  }
}

async function schakel(naarHoog) {
  if (bezig || hoogDebiet === null || hoogDebiet === naarHoog) return;
  bezig = true;
  schakelaarKnoppen.melding.className = "melding";
  schakelaarKnoppen.melding.textContent = "Schakelen…";
  toonSchakelaar();
  bezigTimer = setTimeout(() => {
    bezig = false;
    toonSchakelaar();
    schakelaarKnoppen.melding.className = "melding fout";
    schakelaarKnoppen.melding.textContent = "Geen bevestiging van mod-pompen";
  }, 8000);
  try {
    const r = await fetch(restUrl(SCHAKELAAR) + (naarHoog ? "/turn_on" : "/turn_off"), { method: "POST" });
    if (!r.ok) throw new Error("HTTP " + r.status);
  } catch (e) {
    clearTimeout(bezigTimer);
    bezig = false;
    toonSchakelaar();
    schakelaarKnoppen.melding.className = "melding fout";
    schakelaarKnoppen.melding.textContent = "Schakelen mislukt, probeer opnieuw";
  }
}

async function herstart() {
  if (!confirm("Module mod-dulcopool herstarten?")) return;
  herstartKnop.disabled = true;
  herstartKnop.textContent = "Herstarten…";
  try {
    const r = await fetch(restUrl(HERSTART) + "/press", { method: "POST" });
    if (!r.ok) throw new Error("HTTP " + r.status);
  } catch (e) {
    herstartKnop.textContent = "Herstarten mislukt";
  }
  setTimeout(() => {
    herstartKnop.disabled = false;
    herstartKnop.textContent = "Module herstarten";
  }, 15000);
}

function waardeTekst(d) {
  if (typeof d.value === "number") return isFinite(d.value) ? d.state || String(d.value) : "–";
  return d.state !== undefined && d.state !== "NA" ? String(d.state) : "–";
}

function verwerk(d) {
  const s = sleutel(d);
  if (!s) return;

  if (s === SCHAKELAAR || s === oudeId(SCHAKELAAR)) {
    const nieuw = d.state === "ON" || d.value === true ? true : d.state === "OFF" || d.value === false ? false : null;
    if (bezig && nieuw !== hoogDebiet) { bezig = false; clearTimeout(bezigTimer); }
    hoogDebiet = nieuw;
    toonSchakelaar();
  }

  for (const { el: dd, rij } of velden.get(s) || []) {
    if (rij.tekst) {
      const onbekend = d.value === undefined && d.state !== "ON" && d.state !== "OFF";
      const a = d.value === true || d.state === "ON";
      dd.textContent = onbekend ? "–" : rij.tekst(a);
      dd.className = onbekend ? "" : rij.alarm && a ? "alarm" : rij.alarmUit && !a ? "alarm" : rij.aan && a ? "aan" : "";
    } else {
      dd.textContent = waardeTekst(d);
    }
  }

  // Alle waarden (alleen meetwaarden)
  const domein = s.split(/[\/-]/)[0];
  if (["sensor", "binary_sensor", "text_sensor"].includes(domein)) {
    let rij = allesRijen.get(s);
    if (!rij) {
      const naam = d.name || (s.includes("/") ? s.slice(s.indexOf("/") + 1) : s);
      const dt = el("dt", "", naam);
      const dd = el("dd");
      rij = { dt, dd };
      allesRijen.set(s, rij);
      // alfabetisch invoegen
      const na = [...allesRijen.entries()].sort((a, b) => a[1].dt.textContent.localeCompare(b[1].dt.textContent, "nl"));
      allesLijst.textContent = "";
      for (const [, r] of na) allesLijst.append(r.dt, r.dd);
    }
    rij.dd.textContent = domein === "binary_sensor" && (d.state === "ON" || d.state === "OFF")
      ? (d.state === "ON" ? "aan" : "uit")
      : waardeTekst(d);
  }
}

// ---------- logs ----------

const MAX_REGELS = 500;
wis.addEventListener("click", () => { regels.textContent = ""; });
function logRegel(tekst) {
  const schoon = tekst.replace(/\x1b\[[0-9;]*m/g, "");
  const niveau = (schoon.match(/^\[([EWIDVC])\]/) || [])[1] || "I";
  const onderaan = regels.scrollHeight - regels.scrollTop - regels.clientHeight < 40;
  const r = el("div", "lv-" + niveau, new Date().toLocaleTimeString("nl-BE") + "  " + schoon);
  regels.append(r);
  while (regels.childElementCount > MAX_REGELS) regels.firstElementChild.remove();
  if (onderaan) regels.scrollTop = regels.scrollHeight;
}

// ---------- live verbinding ----------

function verbind() {
  const es = new EventSource("/events");
  es.onopen = () => { verbonden = true; toonVerbinding(); toonSchakelaar(); };
  es.addEventListener("state", (ev) => {
    try { verwerk(JSON.parse(ev.data)); } catch (e) { /* ander bericht */ }
  });
  es.addEventListener("log", (ev) => logRegel(ev.data));
  es.onerror = () => {
    verbonden = false;
    toonVerbinding();
    toonSchakelaar();
    if (es.readyState === EventSource.CLOSED) setTimeout(verbind, 3000);
  };
}

toonVerbinding();
toonSchakelaar();
verbind();
