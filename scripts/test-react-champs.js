// node scripts/test-react-champs.js: live-advies voor andere champs, met echte builds van lolalytics.
const assert = require("assert");
const live = require("../src/live"), dd = require("../src/ddragon"), lol = require("../src/lolalytics"), an = require("../src/analysis");
const BOOTS = new Set([3005, 3006, 3008, 3009, 3010, 3020, 3047, 3111, 3117, 3158]);
const ME = [["aphelios", "bottom"], ["kalista", "bottom"], ["vayne", "bottom"], ["rengar", "jungle"], ["ahri", "middle"], ["darius", "top"], ["malphite", "top"], ["mordekaiser", "top"], ["zed", "middle"], ["amumu", "jungle"], ["cassiopeia", "middle"], ["leona", "support"]];
const POS = { top: "TOP", jungle: "JUNGLE", middle: "MIDDLE", bottom: "BOTTOM", support: "UTILITY" };
(async () => {
  const [itemData, champs, patch] = await Promise.all([dd.items(), dd.champions(), dd.lolalyticsPatch()]);
  const nm = (id) => itemData[id]?.name;
  await Promise.all(ME.map(async ([slug, lane]) => {
    const me = Object.values(champs).find((c) => c.lolaSlug === slug);
    const b = await lol.itemBuild({ patch, slug, lane, tier: "bronze" }, (id) => BOOTS.has(+id));
    const tb = an.teamBuild({ me, lane, core: b.core, situational: b.situational, itemData, team: an.analyseTeam([]), isBoot: (id) => BOOTS.has(+id) });
    const plan = { build: tb.build, extra: b.situational, pool: b.pool };
    const base = tb.build.filter((id) => !BOOTS.has(id));
    const P = (c, team, items) => ({ championName: c, rawChampionName: `game_character_displayname_${c}`, riotId: team + c, team, position: POS[lane], items: items.map((itemID) => ({ itemID, count: 1 })), level: 9, scores: {} });
    const out = [`${slug} (${an.myClass(me, tb.build, itemData)}) plan: ${tb.build.map(nm).join(" > ")}`];
    const foes = [["Teemo armor", "Teemo", [3075, 3068]], ["Garen armor", "Garen", [3075, 3143]], ["Syndra AP", "Syndra", [6653, 3089]], ["Zed AD", "Zed", [3142, 6699]], ["Galio MR", "Galio", [2504, 3065]]];
    for (const [label, foe, his] of foes) {
      const mine = [], seq = [];
      for (let k = 0; k < 7; k++) { // koop steeds wat hij zegt
        const r = live.analyse({ gameData: { gameTime: 700 }, activePlayer: { riotId: "ORDER" + me.slug, currentGold: 0 }, events: { Events: [] }, allPlayers: [P(me.slug, "ORDER", mine), P(foe, "CHAOS", his)] }, { itemData, champs, lane, plan, targets: {} })?.next;
        if (!r) break;
        assert(!mine.includes(r.id), `${slug}: ${r.name} dubbel`);
        const g = itemData[r.id].groups; assert(!mine.some((i) => itemData[i].groups.some((x) => g.includes(x))), `${slug}: ${r.name} mag niet samen`);
        assert(BOOTS.has(r.id) || base.includes(r.id) || b.pool.includes(r.id) || b.situational.includes(r.id), `${slug} bouwt ${r.name} nooit`);
        mine.push(r.id); seq.push(r.name + (r.why ? "*" : ""));
      }
      assert(seq.length >= 4, `${slug}: te weinig items (${seq})`);
      out.push(`   ${label}: ${seq.slice(0, 6).join(" > ")}`);
    }
    console.log(out.join("\n"));
  }));
  console.log("alles ok");
})().catch((e) => { console.error("FOUT", e.message); process.exit(1); });
