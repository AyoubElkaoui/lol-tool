// Pick-advies voordat je lockt: counter picks zodra de tegenstander in jouw lane
// bekend is, anders de veiligste blind pick uit je pool. Zodra er tegenstanders bekend
// zijn telt het hele team mee (vslane), niet alleen de tegenstander in jouw lane.
// vsWr in ep=counter is de winrate van de opgevraagde champ; voor "wat counter X"
// halen we daarom de lijst van X op en daarna de eigen lijst van elke kandidaat.

const lol = require("./lolalytics");

const MIN_GAMES = 150;          // onder dit aantal is een matchup ruis
const MIN_LANE_SHARE = 15;      // % van de games in jouw lane om als laner te tellen
const CANDIDATES = 8;           // kandidaten waarvan we de eigen winrate ophalen
const SHOW = 5;
const HARD_MATCHUP = 46;       // main wint < 46% tegen de lane-tegenstander → counter als optie tonen

const round1 = (x) => Math.round(x * 10) / 10;

// Wie van de tegenstanders staat in jouw lane? We verdelen alle bekende tegenstanders
// tegelijk over de 5 lanes (elke lane maar één keer) en nemen de verdeling die het
// waarschijnlijkst is volgens hun lane-percentages. Per champ los kijken gaat mis bij
// flex-picks: Taliyah (47% jungle, 45% mid) + Sylas (44% mid) gaf Taliyah als mid.
const ALL_LANES = ["top", "jungle", "middle", "bottom", "support"];
async function laneOpponent({ enemyIds, lane, champs, patch, tier }) {
  const known = [];
  for (const id of enemyIds) {
    const c = champs[id]; if (!c) continue;
    let lanes = {};
    try { lanes = (await lol.counters({ patch, slug: c.lolaSlug, lane, tier })).stats?.lanes || {}; } catch { /* geen data */ }
    known.push({ champ: c, lanes });
  }
  if (!known.length) return null;
  const best = assignLanes(known);
  const pick = best.find((x) => x.lane === lane);
  return pick && (pick.lanes[lane] || 0) >= MIN_LANE_SHARE ? pick.champ : null;
}

// Rol van elke bekende tegenstander (champId -> lane), zelfde verdeling als hierboven.
async function enemyRoles({ enemyIds, champs, patch, tier, lane }) {
  const known = [];
  for (const id of enemyIds) {
    const c = champs[id]; if (!c) continue;
    let lanes = {};
    try { lanes = (await lol.counters({ patch, slug: c.lolaSlug, lane, tier })).stats?.lanes || {}; } catch { /* geen data */ }
    known.push({ champ: c, lanes });
  }
  return Object.fromEntries(assignLanes(known).map((x) => [x.champ.id, x.lane]));
}

// Alle manieren om k champs over k verschillende lanes te zetten (max. 5! = 120): hoogste
// product van de lane-percentages wint. Een champ zonder data telt als 0,5% overal.
function assignLanes(known) {
  let best = null, bestScore = -Infinity;
  const used = new Set(), cur = [];
  const walk = (i, score) => {
    if (i === known.length) { if (score > bestScore) { bestScore = score; best = [...cur]; } return; }
    for (const l of ALL_LANES) {
      if (used.has(l)) continue;
      used.add(l); cur.push({ ...known[i], lane: l });
      walk(i + 1, score + Math.log(Math.max(known[i].lanes[l] || 0, 0.5)));
      cur.pop(); used.delete(l);
    }
  };
  walk(0, 0);
  return best || [];
}

async function vsEnemy({ slug, enemyId, lane, patch, tier }) {
  try {
    const { list } = await lol.counters({ patch, slug, lane, tier });
    const row = list.find((r) => r.cid === enemyId);
    return row ? { wr: row.vsWr, n: row.n } : null;
  } catch { return null; }
}

const LANES = ["top", "jungle", "middle", "bottom", "support"];
const LANE_WEIGHT = 2;   // de directe tegenstander in jouw lane telt dubbel
const DOUBT = 1.0;       // binnen zoveel %-punt van de beste = twijfel → voorkeurs-champ

// Winrate van één pool-champ tegen elk bekend vijandelijk team-lid. Per tegenstander
// pakken we de lane waarin hij het vaakst tegen deze champ staat (vslane met de meeste games);
// de tegenstander in jouw eigen lane staat vast.
async function vsTeam({ slug, enemyIds, laneEnemyId, lane, patch, tier, champs }) {
  const lists = {};
  await Promise.all(LANES.map(async (vslane) => {
    try { lists[vslane] = (await lol.counters({ patch, slug, lane, vslane, tier })).list; } catch { lists[vslane] = []; }
  }));
  const vs = [];
  for (const id of enemyIds) {
    let best = null;
    for (const vslane of id === laneEnemyId ? [lane] : LANES) {
      const row = lists[vslane].find((r) => r.cid === id);
      if (row && row.n >= MIN_GAMES / 3 && (!best || row.n > best.n)) best = { ...row, vslane };
    }
    if (best) vs.push({ id, name: champs[id]?.name || "?", wr: best.vsWr, n: best.n, lane: best.vslane, laner: id === laneEnemyId });
  }
  const w = (v) => (v.laner ? LANE_WEIGHT : 1);
  const total = vs.reduce((s, v) => s + w(v), 0);
  const wr = total ? round1(vs.reduce((s, v) => s + v.wr * w(v), 0) / total) : null;
  return { wr, n: vs.reduce((s, v) => s + v.n, 0), vs };
}

// Volgorde van de pool:
// - one-trick (oneTrick): de main staat altijd bovenaan zolang hij vrij is, wat de winrate ook is.
// - comp-keuze (comp): past een champ uit je pool beter bij hun team (Malphite tegen veel AD),
//   dan wordt hij de voorkeur, met een ruimere marge (COMP_DOUBT) dan de gewone voorkeur.
// - anders: bij twijfel (geen data of binnen DOUBT van de beste) gaat de voorkeurs-champ bovenaan.
// Backups (backup: true) komen pas als de pool zelf weg is.
const COMP_DOUBT = 3.0;
function rank(rows, favorite, { oneTrick = false, comp = null, compStrict = false } = {}) {
  const byWr = (a, b) => (b.wr ?? -1) - (a.wr ?? -1);
  const main = rows.filter((r) => !r.backup).sort(byWr);
  const backups = rows.filter((r) => r.backup).sort(byWr);
  const pref = comp?.slug && main.some((r) => r.champ.lolaSlug === comp.slug && !r.taken) ? comp.slug : favorite;
  const fav = pref ? main.find((r) => r.champ.lolaSlug === pref && !r.taken) : null;
  const top = main.find((r) => !r.taken && r.wr != null);
  // compStrict: de comp-regel beslist altijd (Ayoub: AD-team = Irelia, AP-team = Galio).
  const margin = pref === comp?.slug && comp ? (compStrict || comp.strict ? Infinity : COMP_DOUBT) : DOUBT;
  if (fav && (oneTrick || !top || fav.wr == null || top.wr - fav.wr <= margin)) {
    fav.favorite = true;
    if (pref === comp?.slug) fav.compWhy = comp.why;
    main.splice(main.indexOf(fav), 1);
    main.unshift(fav);
  }
  const out = [...main, ...backups];
  // De rij die de tool zou hoveren/aanraden: eerst de pool, dan de backups.
  const pick = (fav && !fav.taken ? fav : null) || main.find((r) => !r.taken && r.wr != null) || main.find((r) => !r.taken)
    || backups.find((r) => !r.taken && r.wr != null) || backups.find((r) => !r.taken);
  if (pick) pick.pick = true;
  return out;
}

// Welke champ uit je pool past het best bij hun team? rules: [{ slug, when: "ad" | "ap" | "cc", why }].
// "ad": hun team (met de tegenstander in jouw lane dubbel) doet duidelijk vooral AD-damage.
function compChoice(rules, enemies, laner, dmgType) {
  if (!rules?.length || !enemies?.length) return null;
  const types = enemies.map((c) => dmgType(c));
  const lane = laner ? dmgType(laner) : null;
  const ad = types.filter((t) => t === "AD").length + (lane === "AD" ? 1 : 0);
  const ap = types.filter((t) => t === "AP").length + (lane === "AP" ? 1 : 0);
  for (const r of rules) {
    if (r.when === "ad" && ad >= 3 && ad >= ap + 2) return { slug: r.slug, why: r.why || `${ad - (lane === "AD" ? 1 : 0)} AD-champions bij hen` };
    if (r.when === "ap" && ap >= 3 && ap >= ad + 2) return { slug: r.slug, why: r.why || `${ap - (lane === "AP" ? 1 : 0)} AP-champions bij hen` };
  }
  return null;
}

// Tegenstanders bekend: jouw pool gescoord tegen het hele bekende team; bij een bekende
// tegenstander in jouw lane ook de 5 beste champs in die lane tegen hem.
async function counterAdvice({ hardWarn, enemy, enemyIds, lane, pool, backups = [], taken, champs, patch, tier, favorite, oneTrick, compRules, compStrict, laneRules, dmgType }) {
  const opts = { lane, patch, tier };
  const ids = enemyIds?.length ? enemyIds : [enemy.id];
  const poolRows = await Promise.all([...pool.map((c) => [c, false]), ...backups.map((c) => [c, true])].map(async ([c, backup]) => {
    const t = await vsTeam({ ...opts, slug: c.lolaSlug, enemyIds: ids, laneEnemyId: enemy?.id, champs });
    const laneRow = t.vs.find((v) => v.laner);
    return { champ: c, backup, taken: taken.has(c.id), wr: t.wr, n: t.n, vs: t.vs, laneWr: laneRow?.wr ?? null };
  }));
  // laneCounter: tegen een vaste lijst lane-tegenstanders altijd een andere champ uit je pool
  // (Ayoub: Irelia main, maar Illaoi tegen Malphite/Sett/Jax/...). Gaat voor de comp-regel.
  const laneRule = enemy && laneRules?.find((r) => r.vs.includes(enemy.lolaSlug));
  const comp = laneRule ? { slug: laneRule.slug, why: `${laneRule.why} (${enemy.name})`, strict: true }
    : dmgType ? compChoice(compRules, ids.map((id) => champs[id]).filter(Boolean), enemy, dmgType) : null;
  let best = [];
  if (enemy) {
    const { list } = await lol.counters({ ...opts, slug: enemy.lolaSlug });
    const inPool = new Set([...pool, ...backups].map((c) => c.id));
    const candidates = list
      .filter((r) => r.defaultLane === lane && r.n >= MIN_GAMES && !taken.has(r.cid) && !inPool.has(r.cid) && champs[r.cid])
      .sort((a, b) => a.vsWr - b.vsWr).slice(0, CANDIDATES);
    best = await Promise.all(candidates.map(async (r) => ({ champ: champs[r.cid], ...((await vsEnemy({ ...opts, slug: champs[r.cid].lolaSlug, enemyId: enemy.id })) || { wr: round1(100 - r.vsWr), n: r.n }) })));
    best = best.sort((a, b) => (b.wr ?? -1) - (a.wr ?? -1)).slice(0, SHOW);
  }
  // Moeilijke matchup: je main wint te weinig tegen je lane-tegenstander (genoeg games). Geen automatische
  // switch, alleen een melding met de counters als optie.
  const mainRow = poolRows.find((r) => r.champ.lolaSlug === favorite);
  const laneVs = mainRow?.vs.find((v) => v.laner);
  const hard = hardWarn && enemy && laneVs && laneVs.wr < HARD_MATCHUP && laneVs.n >= MIN_GAMES
    ? { champ: mainRow.champ, wr: laneVs.wr, n: laneVs.n, enemy, options: best.filter((b) => b.wr != null && b.wr >= 50).slice(0, 3) } : null;
  return { mode: "counter", lane, enemy: enemy || null, enemies: ids.map((id) => champs[id]).filter(Boolean), pool: rank(poolRows, favorite, { oneTrick, comp, compStrict }), best, comp, hard };
}

// Geen tegenstander bekend: verwachte winrate over alle matchups in de lane, gewogen
// naar hoe vaak je ze tegenkomt, plus de matchups waar je het meest van moet vrezen.
async function blindAdvice({ lane, pool, backups = [], taken, champs, patch, tier, favorite, oneTrick }) {
  const rows = await Promise.all([...pool.map((c) => [c, false]), ...backups.map((c) => [c, true])].map(async ([c, backup]) => {
    let list = [];
    try { list = (await lol.counters({ patch, slug: c.lolaSlug, lane, tier })).list; } catch { /* lege rij */ }
    const matchups = list.filter((r) => r.defaultLane === lane && r.n >= MIN_GAMES);
    const games = matchups.reduce((s, r) => s + r.n, 0);
    const wr = games ? round1(matchups.reduce((s, r) => s + r.vsWr * r.n, 0) / games) : null;
    const worst = [...matchups].sort((a, b) => a.vsWr - b.vsWr).slice(0, 3).map((r) => ({ name: champs[r.cid]?.name || "?", wr: r.vsWr }));
    return { champ: c, backup, taken: taken.has(c.id), wr, n: games, worst };
  }));
  return { mode: "blind", lane, enemy: null, pool: rank(rows, favorite, { oneTrick }), best: [] };
}

async function advice({ enemy, enemyIds, ...rest }) {
  return enemy || enemyIds?.length ? counterAdvice({ enemy, enemyIds, ...rest }) : blindAdvice(rest);
}

// Eigen record per champion uit de matchhistorie van de client (alleen Summoner's Rift).
const RIFT_QUEUES = new Set([400, 420, 430, 440, 490]);
function myStats(history) {
  const out = {};
  for (const g of history?.games?.games || []) {
    if (!RIFT_QUEUES.has(g.queueId)) continue;
    const p = g.participants?.[0];
    if (!p?.championId) continue;
    const s = (out[p.championId] ||= { wins: 0, games: 0 });
    s.games += 1;
    if (p.stats?.win) s.wins += 1;
  }
  return out;
}

module.exports = { laneOpponent, enemyRoles, assignLanes, advice, myStats, rank, compChoice };
