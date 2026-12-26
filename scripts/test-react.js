// node scripts/test-react.js: welk item zegt de overlay bij welke tegenstander?
const assert = require("assert");
const live = require("../src/live"), dd = require("../src/ddragon");
(async () => {
  const [itemData, champs] = await Promise.all([dd.items(), dd.champions()]);
  const it = (ids) => ids.map((itemID) => ({ itemID, count: 1 }));
  const P = (c, team, position, items) => ({ championName: c, rawChampionName: `game_character_displayname_${c}`, riotId: c, team, position, items: it(items), level: 9, scores: {} });
  const run = (t, lane, mine, foes) => live.analyse({ gameData: { gameTime: t }, activePlayer: { riotId: "Irelia", currentGold: 1000 }, events: { Events: [] },
    allPlayers: [P("Irelia", "ORDER", lane === "top" ? "TOP" : "MIDDLE", mine), ...foes.map(([c, pos, i]) => P(c, "CHAOS", pos, i))] },
  { itemData, champs, lane, plan: { build: [3153, 3008, 3181, 6672], extra: [] }, targets: {} })?.next;
  const cases = [
    ["Teemo, niks af", 300, "top", [], [["Teemo", "TOP", []]], 3153],
    ["Teemo, na Blade", 600, "top", [3153, 1001], [["Teemo", "TOP", [3075]]], 3111],
    ["Teemo Thornmail", 700, "top", [3153, 3111], [["Teemo", "TOP", [3075]]], 3091],
    ["Teemo Thornmail+Sunfire", 800, "top", [3153, 3111, 3091], [["Teemo", "TOP", [3075, 3068]]], 3302],
    ["Teemo vol AP", 700, "top", [3153, 3111], [["Teemo", "TOP", [6653]]], 3091],
    ["Darius, boots", 600, "top", [3153], [["Darius", "TOP", []]], 3047],
    ["Darius met armor-item", 700, "top", [3153, 3047], [["Darius", "TOP", [3076]]], 3302],
    ["Darius zonder armor", 700, "top", [3153, 3047], [["Darius", "TOP", [1036]]], 3181],
    ["Zed mid zonder armor", 700, "middle", [3153, 3047], [["Zed", "MIDDLE", [1036]]], 6672],
    ["Na 15:00 telt fed Jinx, niet Teemo", 1300, "top", [3153, 3111, 3091], [["Teemo", "TOP", [3075]], ["Jinx", "BOTTOM", [3031, 3094, 3036]]], 3181],
    ["Alles af", 2000, "top", [3153, 3111, 3091, 3302, 3181, 6672, 3026, 6333], [["Teemo", "TOP", [3075]]], undefined],
  ];
  for (const [n, t, lane, mine, foes, want] of cases) {
    const r = run(t, lane, mine, foes);
    console.log(r?.id === want ? "ok  " : "FOUT", n, "->", r?.name, "|", r?.why);
    if (want) assert.strictEqual(r?.id, want, n);
  }
})().catch((e) => { console.error(e.message); process.exit(1); });
