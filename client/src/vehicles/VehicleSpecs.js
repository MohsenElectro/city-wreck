/**
 * @file VehicleSpecs.js
 * Specifications and upgrade scaling for all playable vehicle classes.
 */

/**
 * @typedef {Object} EffectiveStats
 * @property {number} maxSpeed
 * @property {number} accel
 * @property {number} armorHp
 * @property {number} ramPower
 * @property {number} nitroCapacity
 * @property {number} nitroPower
 * @property {number} handling
 * @property {number} mass
 * @property {number} radius
 * @property {string} abilityName
 * @property {string} abilityDesc
 * @property {number} abilityCooldown
 * @property {string} abilityType
 */

export const VEHICLE_SPECS = {
  speedster: {
    id: 'speedster',
    nameFa: 'صاعقه نئون',
    nameEn: 'Neon Interceptor',
    role: 'interceptor',
    defaultColor: 0x00e5ff,
    accentColor: 0xff2a85,
    dimensions: { width: 2.0, height: 1.15, length: 4.4 },
    radius: 2.15,
    mass: 1150,
    baseStats: {
      maxSpeed: 58,
      accel: 38,
      armorHp: 95,
      ramPower: 1.0,
      nitroCapacity: 115,
      nitroPower: 26,
      handling: 3.1,
    },
    ability: {
      type: 'overdrive',
      name: 'Overdrive Surge',
      nameFa: 'جهش اووردرایو',
      desc: 'Short burst of extreme top speed and instant acceleration with neon afterburners.',
      cooldown: 10.0,
      duration: 2.6,
    },
  },
  bruiser: {
    id: 'bruiser',
    nameFa: 'شکارچی آهنین',
    nameEn: 'Iron Muscle',
    role: 'brawler',
    defaultColor: 0xff6b00,
    accentColor: 0xffd000,
    dimensions: { width: 2.25, height: 1.38, length: 4.75 },
    radius: 2.4,
    mass: 1850,
    baseStats: {
      maxSpeed: 49,
      accel: 31,
      armorHp: 145,
      ramPower: 1.45,
      nitroCapacity: 100,
      nitroPower: 22,
      handling: 2.45,
    },
    ability: {
      type: 'ram_charge',
      name: 'Ram Charge',
      nameFa: 'یورش کوبنده',
      desc: 'Locks forward momentum and empowers the front bullbar for devastating ramming damage.',
      cooldown: 12.0,
      duration: 2.2,
    },
  },
  juggernaut: {
    id: 'juggernaut',
    nameFa: 'غول زرهی',
    nameEn: 'Titan Rig',
    role: 'tank',
    defaultColor: 0x5c7c47,
    accentColor: 0xff3b30,
    dimensions: { width: 2.75, height: 2.2, length: 5.8 },
    radius: 2.95,
    mass: 3200,
    baseStats: {
      maxSpeed: 41,
      accel: 22,
      armorHp: 235,
      ramPower: 1.9,
      nitroCapacity: 90,
      nitroPower: 19,
      handling: 1.85,
    },
    ability: {
      type: 'shockwave_shield',
      name: 'Shockwave Shield',
      nameFa: 'سپر شوک‌ویو',
      desc: 'Activates an armored energy shell that cuts incoming damage and blasts nearby rivals away.',
      cooldown: 15.0,
      duration: 3.5,
    },
  },
};

/**
 * Clamp an upgrade level to valid integer range [0..5].
 * @param {number} value
 * @returns {number}
 */
function clampLevel(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(5, Math.round(n)));
}

/**
 * Compute effective vehicle stats from base spec and upgrade levels (0..5).
 * @param {string} carId
 * @param {{engine?: number, armor?: number, bumper?: number, nitro?: number, handling?: number}} [upgrades={}]
 * @returns {EffectiveStats}
 */
export function computeEffectiveStats(carId, upgrades = {}) {
  const spec = VEHICLE_SPECS[carId] || VEHICLE_SPECS.bruiser;
  const base = spec.baseStats;

  const engineLvl = clampLevel(upgrades.engine ?? 0);
  const armorLvl = clampLevel(upgrades.armor ?? 0);
  const bumperLvl = clampLevel(upgrades.bumper ?? 0);
  const nitroLvl = clampLevel(upgrades.nitro ?? 0);
  const handlingLvl = clampLevel(upgrades.handling ?? 0);

  return {
    maxSpeed: base.maxSpeed * (1 + engineLvl * 0.055),
    accel: base.accel * (1 + engineLvl * 0.075),
    armorHp: Math.round(base.armorHp * (1 + armorLvl * 0.14)),
    ramPower: base.ramPower * (1 + bumperLvl * 0.13),
    nitroCapacity: Math.round(base.nitroCapacity * (1 + nitroLvl * 0.12)),
    nitroPower: base.nitroPower * (1 + nitroLvl * 0.09),
    handling: base.handling * (1 + handlingLvl * 0.065),
    mass: spec.mass * (1 + armorLvl * 0.04 + bumperLvl * 0.025),
    radius: spec.radius,
    abilityName: spec.ability.name,
    abilityDesc: spec.ability.desc,
    abilityCooldown: spec.ability.cooldown,
    abilityType: spec.ability.type,
    abilityDuration: spec.ability.duration,
  };
}
