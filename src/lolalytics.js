// Live build-data van lolalytics (onofficiële JSON-endpoint die de site zelf
// gebruikt). Werkt met de champion-slug, niet het id.
//   ep=rune           runes (most played + highest winrate), optioneel vs=<slug>
//   ep=build-itemset  itemSetN = eerste N voltooide items (ongesorteerd!), itemBootSetN = idem met boots
//                     (startitems zitten hier niet in: die komen van u.gg)
//   ep=counter        matchups: per tegenstander vsWr, n, defaultLane
// Geldige tiers: bronze, silver, gold, gold_plus, platinum_plus, emerald_plus, all.

const BASE = "https://a1.lolalytics.com/mega/";
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36",
  Referer: "https://lolalytics.com/",
  Origin: "https://lolalytics.com",
};

const memo = new Map();
const TTL = 30 * 60 * 1000;

async function call(params) {
  const key = new URLSearchParams(params).toString();
  const hit = memo.get(key);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const r = await fetch(`${BASE}?${key}`, { headers: HEADERS });
  if (!r.ok) throw new Error(`lolalytics ${r.status} (${key})`);
  const v = await r.json();
  if (v && v.status && Object.keys(v).length <= 2) throw new Error(`lolalytics status ${v.status} (${key})`);
  memo.set(key, { t: Date.now(), v });
  return v;
}

// Let op: lolalytics' JSON-endpoint negeert matchup-parameters (getest 20-10-2026);
// runes/items zijn dus per champion+lane+tier, de matchup komt uit ep=counter.
// ep=counter kent wel vslane: de matchups tegen wie in díé lane van het andere team staat.
function base(ep, { patch, slug, lane, tier, vslane }) {
  return { ep, v: "1", patch, c: slug, lane, ...(vslane && vslane !== lane ? { vslane } : {}), tier, queue: "ranked", region: "all" };
}

async function runePages(opts) {
  const d = await call(base("rune", opts));
  const r = d?.summary?.runes;
  if (!r?.pick?.set) throw new Error("geen rune-data");
  const mk = (x, label) => x?.set && ({
    label, wr: x.wr, n: x.n,
    pri: (x.set.pri || []).map(Number), sec: (x.set.sec || []).map(Number), mod: (x.set.mod || []).map(Number),
  });
  const pages = [mk(r.pick, "Meest gespeeld")];
  // pick en win zijn vaak precies dezelfde page: dan niet twee keer tonen.
  if (r.win?.set && JSON.stringify(r.win.set) !== JSON.stringify(r.pick.set)) pages.push(mk(r.win, "Hoogste winrate"));
  return { pages: pages.filter(Boolean), analysed: d.analysed, avgWr: d.avgWinRate, header: d.header };
}

const ids = (entry) => String(entry[0]).split("_").map(Number).filter(Number.isFinite);
const rows = (list) => (list || []).map((e) => ({ items: ids(e), picks: Number(e[1]) || 0, wins: Number(e[2]) || 0 }))
  .filter((r) => r.items.length).sort((a, b) => b.picks - a.picks); // lolalytics levert ze ongesorteerd
const wr = (r) => (r.picks ? Math.round((r.wins / r.picks) * 1000) / 10 : 0);

// Rangschikken op wat WINT, niet op wat iedereen koopt: Wilson-ondergrens (95%) van de winrate,
// dus 56% over 4000 games gaat boven 65% over 60 games. Alleen opties die genoeg gespeeld worden
// (MIN_SHARE van die stap en MIN_STEP games), anders winnen niche-builds van een paar one-tricks.
// Vergelijken gebeurt alleen binnen dezelfde stap (alle 3-item-builds onderling): games met meer
// items duren langer en hebben sowieso een andere winrate.
const MIN_STEP = 150;
const MIN_SHARE = 0.02;
const SNOWBALL = new Set([3041]); // Mejai's: koop je alleen als je al voor staat, winrate zegt niks
const Z = 1.96;
function wilson(wins, n) {
  if (!n) return 0;
  const p = wins / n;
  return (100 * (p + (Z * Z) / (2 * n) - Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n)))) / (1 + (Z * Z) / n);
}
const lb = (r) => wilson(r.wins, r.picks);
const enough = (list) => { const tot = list.reduce((a, r) => a + r.picks, 0); return (r) => r.picks >= Math.max(MIN_STEP, tot * MIN_SHARE); };
const clean = (r) => !r.items.some((id) => SNOWBALL.has(id));

// itemSetN = de eerste N voltooide items (zonder boots), in koopvolgorde. Een build volgen we
// stap voor stap: bij elke stap de voortzetting die het best wint (met genoeg games).
// Geen voortzetting met genoeg games? Dan stoppen we; de rest vult main.js aan met u.gg.
function extend(path, sets, from) {
  const out = [...path];
  for (let n = from; n <= 5; n++) {
    const list = sets[n] || [];
    const ok = enough(list);
    const exact = list.filter((r) => r.items.length === n && out.every((id, i) => r.items[i] === id) && ok(r) && clean(r));
    // Geen exacte volgorde? Dan dezelfde items in een andere volgorde.
    const cand = exact.length ? exact : list.filter((r) => r.items.length === n && out.every((id) => r.items.includes(id)) && ok(r) && clean(r));
    const best = cand.sort((a, b) => lb(b) - lb(a))[0];
    if (!best) break;
    const next = best.items.find((id) => !out.includes(id));
    if (next == null) break;
    out.push(next);
  }
  return out;
}

async function itemBuild(opts, isBoot) {
  const d = await call(base("build-itemset", opts));
  const s = d?.itemSets || {};
  const sets = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, rows(s[`itemSet${n}`])]));
  if (!sets[1].length) throw new Error("geen item-data");

  // Boots: per boot de games en wins over de boot-sets, per stap vergeleken (boots als 2e/3e/4e
  // aankoop). Beste ondergrens over de stappen met genoeg games wint.
  const bootStat = new Map();
  for (let n = 2; n <= 4; n++) {
    const per = new Map();
    for (const r of rows(s[`itemBootSet${n}`])) for (const id of r.items) if (isBoot(id)) {
      const x = per.get(id) || { picks: 0, wins: 0 }; x.picks += r.picks; x.wins += r.wins; per.set(id, x);
    }
    const tot = [...per.values()].reduce((a, x) => a + x.picks, 0);
    for (const [id, x] of per) {
      if (x.picks < Math.max(100, tot * 0.03)) continue;
      const b = bootStat.get(id) || { picks: 0, wins: 0, steps: [] };
      b.picks += x.picks; b.wins += x.wins; b.steps.push(wilson(x.wins, x.picks) - wilson([...per.values()].reduce((a, y) => a + y.wins, 0), tot));
      bootStat.set(id, b);
    }
  }
  // Score = gemiddeld hoeveel beter dan de gemiddelde boot op dezelfde stap.
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const bootList = [...bootStat.entries()].map(([id, b]) => ({ id, picks: b.picks, wr: Math.round((b.wins / b.picks) * 1000) / 10, score: avg(b.steps) })).sort((a, b) => b.score - a.score);
  const boot = bootList[0]?.id || null;

  // Builds om uit te kiezen: eerste-3-items met genoeg games, op winrate-ondergrens, doorgetrokken naar 5.
  const ok3 = enough(sets[3]);
  const starts = sets[3].filter((r) => ok3(r) && clean(r)).sort((a, b) => lb(b) - lb(a)).slice(0, 40);
  const allBuilds = (starts.length ? starts : sets[2].filter(clean).sort((a, b) => lb(b) - lb(a)).slice(0, 4))
    .map((r) => ({ items: extend(r.items, sets, r.items.length + 1), picks: r.picks, wins: r.wins, wr: wr(r), lb: Math.round(lb(r) * 10) / 10 }))
    .filter((b, i, a) => a.findIndex((x) => JSON.stringify(x.items) === JSON.stringify(b.items)) === i);
  const builds = allBuilds.slice(0, 8);
  const main = builds[0]?.items || extend([sets[1].filter(clean)[0].items[0]], sets, 2);
  const core = [main[0], ...(boot ? [boot] : []), ...main.slice(1)];

  // Situationeel: items buiten de core, per stap (4 en 5 items) vergeleken met het gemiddelde van
  // die stap (5-item-games winnen sowieso vaker), dan gemiddeld over de stappen met genoeg games.
  const stat = new Map();
  for (const n of [4, 5]) {
    const per = new Map();
    for (const r of sets[n]) for (const id of r.items) {
      if (isBoot(id) || SNOWBALL.has(id)) continue;
      const x = per.get(id) || { picks: 0, wins: 0 }; x.picks += r.picks; x.wins += r.wins; per.set(id, x);
    }
    const tot = sets[n].reduce((a, r) => a + r.picks, 0), totW = sets[n].reduce((a, r) => a + r.wins, 0);
    for (const [id, x] of per) {
      if (main.includes(id) || x.picks < 100) continue;
      const st = stat.get(id) || []; st.push(wilson(x.wins, x.picks) - (100 * totW) / tot); stat.set(id, st);
    }
  }
  const situational = [...stat.entries()].map(([id, a]) => [id, avg(a)]).sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, 6);
  // Alles wat deze champ echt bouwt (min. 1% van de games), voor de live-reactie: vaakst gebouwd eerst.
  const seen = new Map();
  let games = 0;
  for (const n of [3, 4, 5]) for (const r of sets[n]) { games += r.picks; for (const id of new Set(r.items)) if (!isBoot(id) && !SNOWBALL.has(id)) seen.set(id, (seen.get(id) || 0) + r.picks); }
  const pool = [...seen.entries()].filter(([, n]) => n >= Math.max(50, games * 0.01)).sort((a, b) => b[1] - a[1]).map(([id]) => id);
  return { pool, starters: [], boot, bootList, core, situational, builds, allBuilds };
}

// Data tegen één tegenstander. De JSON-endpoint negeert vs=, maar de vs-pagina van de site
// heeft het wel: die rendert de data als Qwik-state (<script type="qwik/json">), met
// verwijzingen in base36 naar andere objecten.
const vsMemo = new Map();
async function vsObjects({ patch, slug, lane, tier, vs, vslane }) {
  const url = `https://lolalytics.com/lol/${slug}/vs/${vs}/build/?lane=${lane}&vslane=${vslane || lane}&tier=${tier}&patch=${patch}`;
  const hit = vsMemo.get(url);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const r = await fetch(url, { headers: { "User-Agent": HEADERS["User-Agent"] } });
  if (!r.ok) throw new Error(`lolalytics vs ${r.status}`);
  const html = await r.text();
  const m = html.match(/<script type="qwik\/json">([\s\S]*?)<\/script>/);
  if (!m) throw new Error("lolalytics vs: geen data in pagina");
  const objs = JSON.parse(m[1]).objs || [];
  const ref = (v) => (typeof v === "string" && /^[0-9a-z]+$/.test(v) && parseInt(v, 36) < objs.length ? objs[parseInt(v, 36)] : v);
  const v = { objs, ref };
  vsMemo.set(url, { t: Date.now(), v });
  return v;
}

// Runes: de rune-sets {wr, n, page, set}. Eerste = meest gespeeld, tweede = hoogste winrate.
async function vsRunePages(opts) {
  const { objs, ref } = await vsObjects(opts);
  const nums = (v) => { const a = ref(v); return Array.isArray(a) ? a.map(ref).map(Number).filter(Number.isFinite) : []; };
  const sets = [];
  for (const o of objs) {
    if (!o || typeof o !== "object" || Array.isArray(o) || !("set" in o && "wr" in o && "n" in o && "page" in o)) continue;
    const set = ref(o.set);
    if (!set || typeof set !== "object") continue;
    const page = { wr: Number(ref(o.wr)), n: Number(ref(o.n)), pri: nums(set.pri), sec: nums(set.sec), mod: nums(set.mod) };
    if (page.pri.length === 4 && page.sec.length === 2 && page.mod.length === 3 && Number.isFinite(page.n)) sets.push(page);
  }
  if (!sets.length) throw new Error("lolalytics vs: geen rune-data");
  return sets.slice(0, 2);
}

// Items tegen deze tegenstander: {pick, win} met per build items: {start, item1..3 (één item),
// item4..6 (opties)}, elk {id, n, wr}. pick = meest gespeeld, win = hoogste winrate per slot.
async function vsItems(opts) {
  const { objs, ref } = await vsObjects(opts);
  const root = objs.find((o) => o && typeof o === "object" && !Array.isArray(o) && "pick" in o && "win" in o && ref(ref(o.pick)?.items));
  if (!root) throw new Error("lolalytics vs: geen item-data");
  const slot = (v) => { const x = ref(v); return x && typeof x === "object" && !Array.isArray(x) ? { id: Number(ref(x.id)), n: Number(ref(x.n)) || 0, wr: Number(ref(x.wr)) || 0 } : null; };
  const opts3 = (v) => { const a = ref(v); return Array.isArray(a) ? a.map(slot).filter((x) => x && Number.isFinite(x.id)) : []; };
  const build = (b) => {
    const it = ref(ref(b)?.items) || {};
    const start = ref(it.start) || {};
    const set = ref(start.set);
    return {
      start: { ids: Array.isArray(set) ? set.map(ref).map(Number).filter(Number.isFinite) : [], n: Number(ref(start.n)) || 0, wr: Number(ref(start.wr)) || 0 },
      core: [slot(it.item1), slot(it.item2), slot(it.item3)].filter((x) => x && Number.isFinite(x.id)),
      options: { 4: opts3(it.item4), 5: opts3(it.item5), 6: opts3(it.item6) },
    };
  };
  return { pick: build(root.pick), win: build(root.win) };
}

async function counters(opts) {
  const d = await call(base("counter", opts));
  return { stats: d?.stats || null, list: Array.isArray(d?.counters) ? d.counters : [] };
}

// Welke patch-waarde heeft genoeg data? Direct na een nieuwe patch is de nieuwe
// bijna leeg; dan nemen we de vorige of "30" (laatste 30 dagen).
// De grens moet ook lage tiers halen: Bronze/Silver hebben ca. 4x minder games dan Gold+.
const MIN_PATCH_GAMES = 15000;
const patchMemo = new Map();
async function resolvePatch(ddPatch, slug, lane, tier) {
  const key = `${ddPatch}|${tier}`;
  if (patchMemo.has(key) && Date.now() - patchMemo.get(key).t < 60 * 60 * 1000) return patchMemo.get(key).v;
  const [maj, min] = ddPatch.split(".").map(Number);
  const candidates = [ddPatch, `${maj}.${min - 1}`, "30"];
  let best = { patch: "30", n: 0 };
  for (const patch of candidates) {
    try {
      const d = await call(base("rune", { patch, slug, lane, tier }));
      const n = d?.summary?.runes?.pick?.n || 0;
      if (n >= MIN_PATCH_GAMES) { best = { patch, n }; break; }
      if (n > best.n) best = { patch, n };
    } catch { /* volgende */ }
  }
  patchMemo.set(key, { t: Date.now(), v: best });
  return best;
}

// Lane-verdeling van een champion (uit de rune-header): om de tegenstander in jouw lane te vinden.
async function defaultLane(opts) {
  try { const d = await call(base("rune", opts)); return d?.header?.defaultLane || null; } catch { return null; }
}

// Matchup-feiten van de vs-pagina: winrate per gameduur (wie wint vroeg/laat) en first blood.
// time: buckets 1..7 = 15-20, 20-25, 25-30, 30-35, 35-40, 40-45, 45+ minuten.
// blood1: [% games dat jouw champ FB pakt, wr dan, % games dat de tegenstander hem pakt, wr dan].
async function vsInsights(opts) {
  const { objs, ref } = await vsObjects(opts);
  const plain = (o) => o && typeof o === "object" && !Array.isArray(o);
  const deep = (v) => { v = ref(v); if (Array.isArray(v)) return v.map(deep); if (plain(v)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x)])); return v; };
  const header = deep(objs.find((o) => plain(o) && "vsWinRate" in o && "wr" in o));
  const time = deep(objs.find((o) => plain(o) && "timeWin" in o && "time" in o));
  const obj = deep(objs.find((o) => plain(o) && "blood1" in o));
  const bucket = (keys) => {
    let n = 0, w = 0;
    for (const k of keys) { n += Number(time?.time?.[k]) || 0; w += Number(time?.timeWin?.[k]) || 0; }
    return n >= 60 ? { wr: Math.round((w / n) * 1000) / 10, n } : null;
  };
  const fb = Array.isArray(obj?.blood1) ? obj.blood1.map(Number) : null;
  return {
    wr: Number(header?.wr) || null, n: Number(header?.n) || 0,
    early: bucket(["1", "2"]), mid: bucket(["3", "4"]), late: bucket(["5", "6", "7"]),
    fb: fb && fb.every(Number.isFinite) ? { take: fb[0], wrTake: fb[1], give: fb[2], wrGive: fb[3] } : null,
  };
}

module.exports = { wilson, vsInsights, vsItems, vsRunePages, runePages, itemBuild, counters, resolvePatch, defaultLane };
