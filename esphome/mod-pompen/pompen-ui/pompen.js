// Eigen webpagina voor het relais "Pompen hoog debiet".
// Toont alleen een Hoog/Laag-knop en het huidige debiet. De status komt live binnen via /events
// (Server-Sent Events van ESPHome); de knop stuurt turn_on / turn_off naar de REST-API.
// Verborgen extra: http://<ip>/#logs toont de live logs van de module.

const NAAM = "Pompen hoog debiet"; // naam van de switch in de YAML (voor de REST-API)
const TITEL = "Debiet pompen";      // titel op de pagina
const URL = "/switch/" + encodeURIComponent(NAAM);
// Relais aan = hoog debiet, relais af = laag debiet.
const debiet = (v) => (v ? "Hoog" : "Laag");

const app = document.createElement("main");
app.id = "pomp";
app.innerHTML =
  '<h1></h1><button id="knop" type="button" disabled>…</button>' +
  '<div id="status" role="status" aria-live="polite">Verbinden…</div>';
app.querySelector("h1").textContent = TITEL;
document.body.appendChild(app);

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
  // name_id = huidige notatie; id = oude notatie (vanaf ESPHome 2026.8 gelijk aan name_id)
  const nieuw = "switch/" + NAAM;
  return d.name_id === nieuw || d.id === nieuw || d.id === "switch-pompen_hoog_debiet";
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
