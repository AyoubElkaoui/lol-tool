// Irelia: volgend item op basis van wat de tegenstander NU koopt (Ayoubs eigen volgorde):
//   1. Blade  2. boots voor deze lane  3. kijken wat hij koopt en daarop reageren.
// Geredeneerd vanuit wat items doen, niet vanuit gemiddelde winrates.
const I = { botrk: 3153, wits: 3091, terminus: 3302, hull: 3181, kraken: 6672, dd: 6333, ga: 3026, mercs: 3111, steelcaps: 3047 };
const ARMOR_GOLD = 800; // vanaf Bramble Vest / Chain Vest telt het als "hij bouwt armor"

/** mine/his: item-ids. type: schade van de tegenstander (AP/AD). name: wie het is. */
function nextItem({ mine, his, type, name, lane, itemData }) {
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

module.exports = { nextItem };
