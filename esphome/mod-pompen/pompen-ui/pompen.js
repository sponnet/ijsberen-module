// Eigen webpagina voor de pompenmodule.
// Toont een Hoog/Laag-knop voor het relais "Pompen hoog debiet" en daaronder een overzicht van
// het gemeten debiet en de ingangen (pompen, storingen, waterniveau). Alles komt live binnen via
// /events (Server-Sent Events van ESPHome); de knop stuurt turn_on / turn_off naar de REST-API.
// Verborgen extra: http://<ip>/#logs toont de live logs van de module.

// De HTML van ESPHome heeft geen viewport-tag: zonder deze regel toont een gsm de pagina als
// een uitgezoomde desktoppagina van 980 px breed.
if (!document.querySelector('meta[name="viewport"]')) {
  const m = document.createElement("meta");
  m.name = "viewport";
  m.content = "width=device-width, initial-scale=1, viewport-fit=cover";
  document.head.prepend(m);
}

const NAAM = "Pompen hoog debiet"; // naam van de switch in de YAML (voor de REST-API)
const TITEL = "Debiet pompen";      // titel op de pagina
const URL = "/switch/" + encodeURIComponent(NAAM);
// Relais aan = hoog debiet, relais af = laag debiet.
const debiet = (v) => (v ? "Hoog" : "Laag");

const app = document.createElement("main");
app.id = "pomp";
app.innerHTML =
  '<h1></h1><button id="knop" type="button" disabled>…</button>' +
  '<div id="status" role="status" aria-live="polite">Verbinden…</div>' +
  '<dl id="overzicht"></dl>';
app.querySelector("h1").textContent = TITEL;
document.body.appendChild(app);

// Overzicht onder de knop. "naam" = naam van de entiteit in de YAML; tekst(aan) geeft de
// weergave van een binaire sensor, alarm = true kleurt de regel rood wanneer hij aan staat.
const RIJEN = [
  { domein: "sensor", naam: "Debiet", label: "Gemeten debiet" },
  { domein: "binary_sensor", naam: "Pomp 1", label: "Pomp 1", tekst: (a) => (a ? "Draait" : "Stil") },
  { domein: "binary_sensor", naam: "Pomp 2", label: "Pomp 2", tekst: (a) => (a ? "Draait" : "Stil") },
  { domein: "binary_sensor", naam: "Storing 1", label: "Storing 1", tekst: (a) => (a ? "Storing" : "OK"), alarm: true },
  { domein: "binary_sensor", naam: "Storing 2", label: "Storing 2", tekst: (a) => (a ? "Storing" : "OK"), alarm: true },
  { domein: "binary_sensor", naam: "Waterniveau", label: "Waterniveau", tekst: (a) => (a ? "Contact dicht" : "Contact open") },
];
const overzicht = document.getElementById("overzicht");
for (const rij of RIJEN) {
  const dt = document.createElement("dt");
  dt.textContent = rij.label;
  rij.el = document.createElement("dd");
  rij.el.textContent = "–";
  overzicht.append(dt, rij.el);
}

// Herkent een /events-bericht voor een entiteit: name_id = huidige notatie ("domein/Naam"),
// id = oude notatie ("domein-object_id"; vanaf ESPHome 2026.8 gelijk aan name_id).
function isEntiteit(d, domein, naam) {
  const objectId = naam.toLowerCase().replace(/[^a-z0-9]+/g, "_");
  const nieuw = domein + "/" + naam;
  return d.name_id === nieuw || d.id === nieuw || d.id === domein + "-" + objectId;
}

function werkRijBij(d) {
  for (const rij of RIJEN) {
    if (!isEntiteit(d, rij.domein, rij.naam)) continue;
    if (rij.domein === "sensor") {
      const ok = typeof d.value === "number" && isFinite(d.value);
      rij.el.textContent = ok ? d.state || d.value.toFixed(1) : "–";
      rij.el.className = "";
    } else {
      const aan = d.value === true || d.state === "ON";
      rij.el.textContent = rij.tekst(aan);
      rij.el.className = aan ? (rij.alarm ? "alarm" : "aan") : "";
    }
    return true;
  }
  return false;
}

// Logpagina (#logs): live logs van de module, alleen nieuwe regels sinds het openen.
const logboek = document.createElement("section");
logboek.id = "logboek";
logboek.innerHTML =
  '<header><a href="#">← Terug naar de knop</a><span>Live logs</span>' +
  '<button id="wis" type="button">Wissen</button></header><div id="regels"></div>';
document.body.appendChild(logboek);
const regels = document.getElementById("regels");
const MAX_REGELS = 1000;

document.getElementById("wis").addEventListener("click", () => { regels.textContent = ""; });

function logRegel(tekst) {
  const schoon = tekst.replace(/\x1b\[[0-9;]*m/g, "");
  const niveau = (schoon.match(/^\[([EWIDVC])\]/) || [])[1] || "I";
  const onderaan = regels.scrollHeight - regels.scrollTop - regels.clientHeight < 40;
  const r = document.createElement("div");
  r.className = "lv-" + niveau;
  r.textContent = new Date().toLocaleTimeString("nl-BE") + "  " + schoon;
  regels.appendChild(r);
  while (regels.childElementCount > MAX_REGELS) regels.firstElementChild.remove();
  if (onderaan) regels.scrollTop = regels.scrollHeight;
}

function kiesWeergave() {
  const logs = location.hash === "#logs";
  document.body.classList.toggle("logmodus", logs);
  document.title = logs ? TITEL + " – logs" : TITEL;
  if (logs) regels.scrollTop = regels.scrollHeight;
}
window.addEventListener("hashchange", kiesWeergave);
kiesWeergave();

const knop = document.getElementById("knop");
const status = document.getElementById("status");

let aan = null;        // huidige toestand van het relais (null = onbekend)
let verbonden = false; // SSE-verbinding actief
let bezig = false;     // commando onderweg, wacht op bevestiging
let bezigTimer = null;

function toon() {
  knop.classList.toggle("on", aan === true);
  knop.textContent = aan === null ? "…" : debiet(aan);
  knop.setAttribute("aria-pressed", aan === true ? "true" : "false");
  knop.disabled = !verbonden || aan === null || bezig;

  status.className = "";
  if (!verbonden) {
    status.className = "fout";
    status.textContent = "Geen verbinding met de module";
  } else if (aan === null) {
    status.textContent = "Status ophalen…";
  } else {
    status.className = aan ? "on" : "";
    status.innerHTML = "Huidige debiet: <b>" + debiet(aan) + "</b>";
  }
}

function zetStatus(waarde) {
  aan = waarde;
  bezig = false;
  clearTimeout(bezigTimer);
  toon();
}

function isOnzeSwitch(d) {
  return isEntiteit(d, "switch", NAAM);
}

knop.addEventListener("click", async () => {
  if (aan === null || bezig) return;
  bezig = true;
  toon();
  // Na 5 s zonder bevestiging de knop weer vrijgeven.
  bezigTimer = setTimeout(() => { bezig = false; toon(); }, 5000);
  try {
    const r = await fetch(URL + (aan ? "/turn_off" : "/turn_on"), { method: "POST" });
    if (!r.ok) throw new Error("HTTP " + r.status);
  } catch (e) {
    bezig = false;
    clearTimeout(bezigTimer);
    toon();
    status.className = "fout";
    status.textContent = "Schakelen mislukt, probeer opnieuw";
  }
});

function verbind() {
  const es = new EventSource("/events");
  es.onopen = () => { verbonden = true; toon(); };
  es.addEventListener("state", (ev) => {
    try {
      const d = JSON.parse(ev.data);
      if (isOnzeSwitch(d)) zetStatus(d.value === true || d.state === "ON");
      else werkRijBij(d);
    } catch (e) { /* andere berichten negeren */ }
  });
  es.addEventListener("log", (ev) => logRegel(ev.data));
  es.onerror = () => {
    verbonden = false;
    toon();
    // EventSource probeert zelf opnieuw; lukt dat niet (gesloten), dan zelf herstarten.
    if (es.readyState === EventSource.CLOSED) setTimeout(verbind, 3000);
  };
}

// Startwaarde ophalen (voor het geval /events er even over doet), daarna live volgen.
fetch(URL)
  .then((r) => (r.ok ? r.json() : null))
  .then((d) => { if (d && aan === null) { verbonden = true; zetStatus(d.value === true || d.state === "ON"); } })
  .catch(() => {});

toon();
verbind();
