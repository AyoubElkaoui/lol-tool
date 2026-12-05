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

function irelia({ team, laner, dmg }) {
  const ap = apThreat(team, laner, dmg), ad = adThreat(team, laner, dmg), tanks = count(team, "tanks");
  const why = {};
  // Boots: Gluttonous Greaves wint het best (56,6% Bronze): omnivamp = healen in teamfights.
  let boots = { id: I.gluttonous, why: "omnivamp: healen in teamfights (56,6% vs Mercury's 47,0%)" };
  if (ap >= 4) boots = { id: I.mercs, why: `${ap} AP-dreigingen: MR + tenacity` };
  // Item 2 = schade, gekozen op hun team.
  let two;
  if (tanks >= 2) { two = I.terminus; why[two] = `${tanks} tanks (${team.tanks.join(", ")}): AS + pen, en zelf armor/MR in lange fights`; }
  else if (ap >= 3) { two = I.wits; why[two] = `${ap} AP-dreigingen: AS + magic resist`; }
  else { two = I.kraken; why[two] = "squishy team: Kraken maakt ze af"; }
  // Item 3 = teamfight: elke nieuwe champ waar je naar Q't is een crit + heal.
  why[I.sundered] = "teamfights (Bronze al vanaf ~18 min): crit + heal op elke nieuwe champ";
  // Item 4 = overleven tegen wat jou killt.
  const four = ap > ad ? I.maw : I.dd;
  why[four] = ap > ad ? "AP killt jou: schild onder 30% HP" : "AD killt jou: kill = schade vervalt + heal";
  why[I.ga] = "tweede leven in de fight die de game beslist";
  const six = count(team, "cc") >= 3 || count(team, "assassins") >= 2 ? I.steraks : I.hunger;
  why[six] = six === I.steraks ? "ze focussen jou met CC/burst: groot schild" : "omnivamp: hoe meer schade, hoe meer heal";
  const build = [I.botrk, boots.id, two, I.sundered, four, I.ga, six].filter((v, i, a) => a.indexOf(v) === i).slice(0, 7);
  const defensive = [ap >= 3 ? I.kaenic : I.jaksho, I.steraks, I.hull].filter((id) => !build.includes(id));
  why[I.hull] = "lane verloren / moeilijke matchup: splitpushen";
  return { plan: tanks >= 2 ? "tegen tanks" : ap >= 3 ? "tegen AP" : "tegen squishies", boots, build, defensive, why };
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
