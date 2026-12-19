/**
 * Shared constants matching the authoritative server and 3D world exactly.
 */

export const CITY_CONFIG = {
  gridCount: 10,
  blockSize: 110,
  roadWidth: 34,
  worldSize: 1440,
  worldHalfSize: 720,
  maxPlayers: 100,
  minPlayers: 2,
  tickRate: 20,
  defaultRoundTime: 180
};

export const THEMES = {
  neon_night: {
    id: 'neon_night',
    label: 'شب نئونی'
  },
  iron_dust: {
    id: 'iron_dust',
    label: 'آهن و غبار صنعتی'
  }
};

export const GAME_MODES = {
  point_to_point: {
    id: 'point_to_point',
    label: 'رسیدن به مقصد',
    shortDesc: 'سریع‌ترین مسیر به برج هدف را پیدا کنید!'
  },
  last_car_standing: {
    id: 'last_car_standing',
    label: 'آخرین ماشین زنده',
    shortDesc: 'در محدوده کوچک‌شونده زنده بمانید و رقبا را نابود کنید!'
  },
  checkpoint_chaos: {
    id: 'checkpoint_chaos',
    label: 'آشوب چک‌پوینت',
    shortDesc: 'بیشترین چک‌پوینت را قبل از اتمام زمان جمع کنید!'
  },
  destruction_rush: {
    id: 'destruction_rush',
    label: 'یورش تخریب',
    shortDesc: 'با برخورد و قدرت ویژه بیشترین امتیاز تخریب را بگیرید!'
  }
};

export const VEHICLE_IDS = ['speedster', 'bruiser', 'juggernaut'];
