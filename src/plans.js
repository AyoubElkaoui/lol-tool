// Eigen spelplannen per champ (Ayoub + Danny): welk item wanneer en waarom, op basis van hun team.
// Gaat vóór de algemene "vs dit team"-build. Cijfers = lolalytics Bronze, patch 16.23.
const I = {
  botrk: 3153, kraken: 6672, terminus: 3302, wits: 3091, sundered: 6610, dd: 6333, maw: 3156, ga: 3026,
  hunger: 2517, steraks: 3053, jaksho: 6665, kaenic: 2504, hull: 3181,
  gluttonous: 3008, steelcaps: 3047, mercs: 3111,
  liandry: 6653, sunfire: 3068, abyssal: 8020, thornmail: 3075, despair: 2502, frozen: 3110, randuin: 3143,
  dmp: 3742, visage: 3065, blackfire: 2503, shadowflame: 4645, rabadon: 3089, voidstaff: 3135, zhonya: 3157,
};

const count = (team, k) => (team[k] || []).length;
// Hoeveel AP-dreiging: hun AP-champs, en de laner telt dubbel (die zie je de hele lane-fase).
const apThreat = (team, laner, dmg) => count(team, "ap") + (laner && dmg(laner) === "AP" ? 1 : 0);
const adThreat = (team, laner, dmg) => count(team, "ad") + (laner && dmg(laner) === "AD" ? 1 : 0);
const marksmen = (team) => count(team, "marksmen");

// Irelia, Bronze laatste 30 dagen (gecheckt 25-12-2026, lolalytics). Item 2 is altijd schade:
//   mid  2e item: Kraken 48,2% (6197) · Hullbreaker 48,0% (2213) · Death's Dance 42,7% · Wit's End 37,5%
//   top  2e item: Hullbreaker 45,2% (7528) · Kraken 42,0% (3660) · Wit's End 35,6%
//   Terminus als 2e (Gold+): 41,6% mid / 40,4% top, dus pas als 3e.
//   mid  3 items: Kraken>DD 54,9% (5867) · Hull>DD 56,4% (1606) · Hull>Wit's 53,4% (901) · Kraken>Wit's 51,6%
//   top  3 items: Hull>Kraken 58,2% (1103) · Hull>Wit's 54,3% (3493) · Hull>DD 53,1% (4549)
//   Met een puur tank-item bij 3 items: 41-43% · AP: 45-50% (te weinig games).
// Iron (25-12) geeft dezelfde volgorde: 2e item mid Kraken 41,2 / Hull 41,1 / DD 38,0 / Wit's 33,1; top Hull 41,1 / Kraken 40,1 / Wit's 34,4.
// De data is niet uitgesplitst op hun team: wélke variant bij welk team hoort is eigen afweging.
function irelia({ team, lane }) {
  const top = lane === "top";
  const ap = count(team, "ap"), tanks = count(team, "tanks"), cc = count(team, "cc");
  const why = { [I.botrk]: "altijd eerst" };
  const boots = cc >= 3 && ap >= 2
    ? { id: I.mercs, why: `${cc}x CC en ${ap} AP: 30% tenacity + MR` }
    : { id: I.gluttonous, why: "omnivamp, groeit per takedown; wint het best van alle boots" };
  let plan, items, alt;
  if (ap >= 3) {
    plan = "tegen AP";
    items = [I.hull, I.wits, I.kraken, I.ga];
    why[I.hull] = "500 HP helpt tegen AP én AD";
    why[I.wits] = `${ap} AP: 45 MR + 20% tenacity. Doet je laner AP: neem hem direct na je boots`;
    alt = [I.maw, I.hunger, I.dd];
  } else if (tanks >= 2) {
    plan = "tegen tanks";
    items = [top ? I.hull : I.kraken, I.terminus, I.dd, I.ga];
    why[I.terminus] = `${tanks} tanks (${team.tanks.join(", ")}): pen + armor/MR, als 3e item`;
    alt = [top ? I.kraken : I.hull, I.hunger];
  } else if (tanks === 0) {
    // Niemand die lang blijft staan: kills maken en doorhealen.
    plan = "tegen squishies";
    items = top ? [I.hull, I.kraken, I.hunger, I.ga] : [I.kraken, I.hunger, I.dd, I.ga];
    alt = top ? [I.dd, I.wits] : [I.hull, I.wits];
  } else {
    plan = "tegen AD";
    items = [top ? I.hull : I.kraken, I.dd, top ? I.kraken : I.hull, I.ga];
    alt = [I.hunger, I.wits];
  }
  why[I.kraken] = "schade: maakt lage doelwitten af";
  why[I.hull] ||= top ? "beste 2e item op top: 45,2% (7528 games)" : "sta je achter: 500 HP, even goed als Kraken (48,0% vs 48,2% in Bronze)";
  why[I.dd] = "overleven: schade komt vertraagd binnen, kill wist de rest";
  why[I.hunger] = "sta je voor: elke kill geeft omnivamp";
  why[I.ga] = "laat in de game: tweede leven";
  why[I.maw] = "één AP-champ killt je in één combo";
  why[I.wits] ||= "wordt hun AP fed: of bouwt je AP-laner armor: dan direct na Blade en boots";
  return { plan, boots, build: [I.botrk, boots.id, ...items], defensive: alt.filter((id) => !items.includes(id)), why };
}

function amumu({ team }) {
  const ap = count(team, "ap"), autos = marksmen(team) + count(team, "healers");
  const why = { [I.liandry]: "brandt % max HP, hoe langer de fight hoe meer", [I.sunfire]: "armor + HP, brandt alles om je heen" };
  let three;
  if (ap >= 2) { three = I.abyssal; why[three] = `${ap} AP: MR, en je hele team doet 12% meer magic schade bij jou (56,6%)`; }
  else if (autos >= 2) { three = I.thornmail; why[three] = "veel autos/heal: armor + minder heal voor hen"; }
  else { three = I.jaksho; why[three] = "gemengd team: armor + MR, na 5 sec nog meer"; }
  const boots = count(team, "ad") >= 3 ? { id: I.steelcaps, why: "veel AD" } : { id: I.mercs, why: "CC/AP" };
  const build = [I.liandry, boots.id, I.sunfire, three, I.despair, ap >= 3 ? I.kaenic : I.frozen, I.randuin].filter((v, i, a) => a.indexOf(v) === i).slice(0, 7);
  why[I.despair] = "heal in lange fights (57,3%)";
  return { plan: "tank", boots, build, defensive: [I.jaksho, I.kaenic, I.thornmail].filter((id) => !build.includes(id)), why };
}

function nunu({ team }) {
  const why = { [I.liandry]: "brand-schade terwijl je tankt", [I.dmp]: "armor + snelheid: sneller rollen naar lanes" };
  const three = count(team, "ad") >= 3 ? I.thornmail : I.visage;
  why[three] = three === I.visage ? "MR + 25% meer heal van je Q (51,8%)" : "veel AD: armor + minder heal voor hen";
  const boots = count(team, "ad") >= 3 ? { id: I.steelcaps, why: "veel AD" } : { id: I.mercs, why: "CC/AP" };
  const build = [I.liandry, boots.id, I.dmp, three, I.jaksho, I.kaenic, I.frozen].filter((v, i, a) => a.indexOf(v) === i).slice(0, 7);
  return { plan: "tank (beter dan full AP: 51,8% vs 47,8%)", boots, build, defensive: [I.thornmail, I.visage, I.randuin].filter((id) => !build.includes(id)), why };
}

function taliyah({ team }) {
  const why = { [I.blackfire]: "mana + brand op je abilities", [I.shadowflame]: "extra schade onder 40% HP", [I.rabadon]: "+30% AP (56,2% met deze 3)", [I.zhonya]: "pas laat: als 3e item maar 41,9%" };
  const boots = { id: 3020, why: "magic pen" };
  const build = [I.blackfire, boots.id, I.shadowflame, I.rabadon, I.voidstaff, I.zhonya];
  return { plan: "mage", boots, build, defensive: [], why };
}

const PLANS = { irelia, amumu, nunu, taliyah };

function forChamp(slug, ctx) {
  const f = PLANS[slug];
  if (!f) return null;
  const p = f(ctx);
  const build = p.build.filter((id) => id !== p.boots.id);
  // Zelfde vorm als analysis.teamBuild: boots als 2e item.
  const full = [build[0], p.boots.id, ...build.slice(1)].slice(0, 6);
  const rest = build.slice(5).filter((id) => !full.includes(id));
  return { build: full, boots: p.boots, defensive: [...rest, ...p.defensive].slice(0, 3), why: p.why, threats: Object.values(p.why), plan: p.plan, changed: true };
}

module.exports = { forChamp, I };
