// Volgend item op basis van wat de tegenstander NU koopt (Ayoubs eigen volgorde):
//   1. kernitem  2. boots voor deze lane  3. kijken wat hij koopt en daarop reageren.
// Irelia heeft vaste regels; elke andere champ kiest uit de items die hij zelf echt bouwt.
// Geredeneerd vanuit wat items doen, niet vanuit gemiddelde winrates.
const I = { botrk: 3153, wits: 3091, terminus: 3302, hull: 3181, kraken: 6672, dd: 6333, ga: 3026, mercs: 3111, steelcaps: 3047 };
const ARMOR_GOLD = 800; // vanaf Bramble Vest / Chain Vest telt het als "hij bouwt armor"

/** mine/his: item-ids. type: schade van de tegenstander (AP/AD). name: wie het is. */
function irelia({ mine, his, type, name, lane, itemData }) {
  const has = (id) => mine.includes(id);
  if (!has(I.botrk)) return { id: I.botrk, why: "altijd eerst" };
  const boots = mine.some((id) => itemData[id]?.tags.includes("Boots") && itemData[id].gold >= 900);
  if (!boots) return type === "AP"
    ? { id: I.mercs, why: `${name} doet magic damage: MR` }
    : { id: I.steelcaps, why: `${name} doet AD: armor` };

  const armor = his.map((id) => itemData[id]).filter((x) => x && x.tags.includes("Armor") && !x.tags.includes("Boots") && x.gold >= ARMOR_GOLD);
  const dmg = lane === "top" ? [I.hull, I.kraken] : [I.kraken, I.hull];
  const what = armor.map((x) => x.name).join(" + ");
  let order;
  const why = {
    [I.wits]: `${name} doet magic damage: 45 MR`,
    [I.terminus]: "armor + MR voor jou, pen tegen hen",
    [I.hull]: "schade + 500 HP", [I.kraken]: "schade, maakt lage doelwitten af",
    [I.dd]: "overleven: schade komt vertraagd binnen", [I.ga]: "tweede leven",
  };
  if (type === "AP") order = [I.wits, I.terminus, ...dmg, I.ga];
  else if (armor.length) order = [I.terminus, I.wits, I.dd, ...dmg, I.ga];
  else order = [dmg[0], I.dd, dmg[1], I.ga];
  if (armor.length) {
    why[I.wits] = `${name} heeft ${what}: magic damage gaat om armor heen` + (type === "AP" ? ", en 45 MR" : "");
    why[I.terminus] = `${name} heeft ${what}: magic damage + pen`;
  }
  const id = order.find((x) => itemData[x] && !has(x));
  return id ? { id, why: why[id] } : null;
}

const isBoots = (it) => !!it?.tags.includes("Boots");
const LEGENDARY = 2000;

// Wat voor schade doet hij? Zijn items zijn het bewijs; pas zonder schade-items telt de champ.
function damageType(ids, itemData, fallback) {
  let ap = 0, ad = 0;
  for (const it of ids.map((id) => itemData[id])) {
    if (!it || isBoots(it)) continue;
    if (it.tags.includes("SpellDamage")) ap += it.gold;
    else if (it.tags.includes("Damage") || it.tags.includes("CriticalStrike")) ad += it.gold;
  }
  return Math.abs(ap - ad) < 1000 ? fallback : ap > ad ? "AP" : "AD";
}

/**
 * Elke andere champ. cls: mage/marksman/assassin/fighter/tank. build: spelplan in volgorde (met boots).
 * pool: alles wat deze champ echt bouwt. team: item-ids per vijand.
 */
function general({ mine, his, type, name, itemData, cls, build, pool, team, slug }) {
  const item = (id) => itemData[id];
  const base = build.filter((id) => item(id) && !isBoots(item(id)) && item(id).gold >= LEGENDARY); // zonder support-/jungle-quest
  const done = mine.filter((id) => item(id) && !isBoots(item(id)) && item(id).gold >= LEGENDARY);
  const groups = done.flatMap((id) => item(id).groups || []);
  const free = (id) => item(id) && !mine.includes(id) && !(item(id).groups || []).some((g) => groups.includes(g));
  const plan = () => { const id = base.find(free); return id ? { id, why: null } : null; };

  if (!done.length) return base[0] ? { id: base[0], why: "je kernitem, altijd eerst" } : null;

  const melee = cls === "fighter" || cls === "tank";
  if (slug !== "Cassiopeia" && !mine.some((id) => isBoots(item(id)) && item(id).gold >= 900)) {
    if (melee) return type === "AP" ? { id: I.mercs, why: `${name} doet magic damage: MR` } : { id: I.steelcaps, why: `${name} doet AD: armor` };
    const b = build.find((id) => isBoots(item(id)));
    if (b) return { id: b, why: "boots voor jouw champ" };
  }

  const all = [...new Set([...base, ...pool])].filter((id) => free(id) && !isBoots(item(id)) && item(id).gold >= LEGENDARY);
  const mage = cls === "mage";
  const resTag = mage ? "SpellBlock" : "Armor", penTag = mage ? "MagicPenetration" : "ArmorPenetration", resName = mage ? "magic resist" : "armor";
  const resists = (ids) => ids.map(item).filter((x) => x && x.tags.includes(resTag) && !isBoots(x) && x.gold >= ARMOR_GOLD);

  // 1. Hij (of de helft van zijn team) houdt jouw schade tegen: penetratie. Tanks slaan dit over.
  if (cls !== "tank" && !done.some((id) => item(id).pctPen)) {
    const own = resists(his), n = team.filter((ids) => resists(ids).length).length;
    if (own.length || n >= 2) {
      const id = all.find((x) => item(x).pctPen && (item(x).tags.includes(penTag) || x === I.terminus));
      // Eén half item van hem is te weinig om bij carries het 2e kernitem voor te laten gaan.
      if (id && (melee || done.length >= 2 || own.length >= 2)) return { id, why: own.length ? `${name} heeft ${own.map((x) => x.name).join(" + ")}: penetratie` : `${n} van hen hebben ${resName}: penetratie` };
    }
  }
  // 2. Overleven: één item tegen zijn schade. Tanks na 1 item, vechters na 2, carries pas na 3.
  const defTag = type === "AP" ? "SpellBlock" : "Armor";
  if (done.length >= (cls === "tank" ? 1 : cls === "fighter" ? 2 : 3) && !done.some((id) => item(id).tags.includes(defTag))) {
    const id = all.find((x) => item(x).tags.includes(defTag));
    if (id) return { id, why: `${name} doet ${type === "AP" ? "magic damage: MR" : "AD: armor"}` };
  }
  return plan();
}

const nextItem = (ctx) => (ctx.slug === "Irelia" ? irelia(ctx) : general(ctx));

module.exports = { nextItem, damageType };
