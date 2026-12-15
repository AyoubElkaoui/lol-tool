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

// Irelia mid, Bronze 16.23: winrate per item binnen de 3-item-builds (zelfde fase vergeleken),
// gerangschikt op Wilson-ondergrens, niet op hoe vaak het gekocht wordt. Gecheckt 7-12-2026:
//   Endless Hunger 60,5% (666) · Hullbreaker 56,0% (3210) · Kraken 55,2% (7577) · Terminus 59,1% (301)
//   Death's Dance 53,6% (8494) · Guardian Angel 58,4% (238) — Wit's End 49,8% (5319), Sterak's 49,8%,
//   Maw 47,3% en Sundered Sky (te weinig games) eruit. Boots: Gluttonous 53,7% vs Steelcaps 47,0% / Mercury's 41,6%.
function irelia(ctx) {
  return ctx.lane === "top" ? ireliaTop(ctx) : ireliaMid(ctx);
}

// Irelia TOP, Bronze 16.23 (gecheckt 15-12-2026), per item binnen de 3-item-builds:
//   Hullbreaker 55,6% (2532) · Kraken 53,9% (1577) · BotRK 52,9% · Death's Dance 52,2% (2252) · Wit's End 50,4%
//   Beste pad: BotRK > Hullbreaker > Kraken 60,4% (235). Top-Irelia wint in Bronze door torens te slopen.
function ireliaTop({ team, laner, dmg }) {
  const ap = apThreat(team, laner, dmg), tanks = count(team, "tanks");
  const why = {};
  const boots = { id: I.gluttonous, why: "wint het best van alle boots (top 50,0%, mid 53,7%; Steelcaps 40,7%, Mercury's 38,7%)" };
  why[I.hull] = "beste item voor top-Irelia: 55,6% (2532 games). Splitpush: jij sloopt torens, zij moeten 2 man sturen";
  let three;
  if (tanks >= 2) { three = I.terminus; why[three] = `${tanks} tanks (${team.tanks.join(", ")}): Terminus, armor/MR + pen in lange fights`; }
  else if (ap >= 3) { three = I.terminus; why[three] = `${ap} AP-dreigingen: Terminus geeft ook MR`; }
  else { three = I.kraken; why[three] = "BotRK > Hullbreaker > Kraken wint 60,4%"; }
  why[I.dd] = "52,2% (2252): overleven als ze met 2 komen";
  why[I.ga] = "tweede leven in de fight die de game beslist";
  why[I.hunger] = "teamfight in plaats van splitpush: 57,5% maar weinig games (167)";
  const build = [I.botrk, boots.id, I.hull, three, I.dd, I.ga];
  const defensive = [I.hunger, three === I.kraken ? I.terminus : I.kraken].filter((id) => !build.includes(id));
  return { plan: "splitpush (Hullbreaker)" + (tanks >= 2 ? " tegen tanks" : ap >= 3 ? " tegen AP" : ""), boots, build, defensive, why };
}

function ireliaMid({ team, laner, dmg }) {
  const ap = apThreat(team, laner, dmg), tanks = count(team, "tanks");
  const why = {};
  const boots = { id: I.gluttonous, why: "wint het best van alle boots: 53,7% (Steelcaps 47,0%, Mercury's 41,6%)" };
  // Item 2: Kraken, tenzij ze tanky zijn of veel AP hebben: dan Terminus (armor + MR terwijl je slaat).
  let two;
  if (tanks >= 2) { two = I.terminus; why[two] = `${tanks} tanks (${team.tanks.join(", ")}): Terminus 59,1%, armor/MR + pen in lange fights`; }
  else if (ap >= 3) { two = I.terminus; why[two] = `${ap} AP-dreigingen: Terminus geeft ook MR (59,1%); Wit's End wint maar 49,8%`; }
  else { two = I.kraken; why[two] = "Kraken: 55,2% over 7577 games, de vaste 2e"; }
  const other = two === I.kraken ? I.terminus : I.kraken;
  why[other] = other === I.terminus ? "tegen tanks / veel AP in plaats van Kraken (59,1%)" : "tegen squishies in plaats van Terminus (55,2%)";
  why[I.hunger] = "beste 3e item: 60,5% (666 games), heal op alle schade";
  why[I.dd] = "53,6% over 8494 games: kill = schade vervalt + heal";
  why[I.ga] = "58,4%: tweede leven in de fight die de game beslist";
  why[I.hull] = "56,0% (3210): lane verloren / splitpushen in plaats van Death's Dance";
  const build = [I.botrk, boots.id, two, I.hunger, I.dd, I.ga];
  const defensive = [I.hull, other].filter((id) => !build.includes(id));
  return { plan: tanks >= 2 ? "tegen tanks" : ap >= 3 ? "tegen AP" : "standaard (Kraken)", boots, build, defensive, why };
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
