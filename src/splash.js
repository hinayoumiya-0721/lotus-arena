// 電競賽事扁平 2D 全身透明立繪資源（全部 16 位由 Gemini Web 生成並去背為透明 WebP；僅自訂 Mod 角色由 renderSplash 產生備援立繪）
import nailong from '../assets/splash-nailong.webp';
import kangshen from '../assets/splash-kangshen.webp';
import jiyue from '../assets/splash-jiyue.webp';
import niko from '../assets/splash-niko.webp';
import faker from '../assets/splash-faker.webp';
import slash_fighter from '../assets/splash-slash_fighter.webp';
import donk from '../assets/splash-donk.webp';
import arcane_mage from '../assets/splash-arcane_mage.webp';
import iron_warrior from '../assets/splash-iron_warrior.webp';
import melody_support from '../assets/splash-melody_support.webp';
import defense_dragon from '../assets/splash-defense_dragon.webp';
import misumi_uika from '../assets/splash-misumi_uika.webp';
import bin_toplaner from '../assets/splash-bin_toplaner.webp';
import hatsune_miku from '../assets/splash-hatsune_miku.webp';
import lao_da from '../assets/splash-lao_da.webp';
import theshy_top from '../assets/splash-theshy_top.webp';
import face_nailong from '../assets/face-nailong.webp';
import face_kangshen from '../assets/face-kangshen.webp';
import face_jiyue from '../assets/face-jiyue.webp';
import face_niko from '../assets/face-niko.webp';
import face_faker from '../assets/face-faker.webp';
import face_slash_fighter from '../assets/face-slash_fighter.webp';
import face_donk from '../assets/face-donk.webp';
import face_arcane_mage from '../assets/face-arcane_mage.webp';
import face_iron_warrior from '../assets/face-iron_warrior.webp';
import face_melody_support from '../assets/face-melody_support.webp';
import face_defense_dragon from '../assets/face-defense_dragon.webp';
import face_misumi_uika from '../assets/face-misumi_uika.webp';
import face_bin_toplaner from '../assets/face-bin_toplaner.webp';
import face_hatsune_miku from '../assets/face-hatsune_miku.webp';
import face_lao_da from '../assets/face-lao_da.webp';
import face_theshy_top from '../assets/face-theshy_top.webp';

// 立繪裁成的頭像（tools/face-tachie.mjs 產生）；沒有立繪的角色用 3D 模型算
export const FACE_ART = { nailong: face_nailong, kangshen: face_kangshen, jiyue: face_jiyue, niko: face_niko, faker: face_faker, slash_fighter: face_slash_fighter, donk: face_donk, arcane_mage: face_arcane_mage, iron_warrior: face_iron_warrior, melody_support: face_melody_support, defense_dragon: face_defense_dragon, misumi_uika: face_misumi_uika, bin_toplaner: face_bin_toplaner, hatsune_miku: face_hatsune_miku, lao_da: face_lao_da, theshy_top: face_theshy_top };

const BASE_SPLASH = {
  nailong,
  kangshen,
  jiyue,
  niko,
  faker,
  slash_fighter,
  donk,
  arcane_mage,
  iron_warrior,
  melody_support,
  defense_dragon,
  misumi_uika,
  bin_toplaner,
  hatsune_miku,
  lao_da,
  theshy_top,
};

export const SPLASH = { ...BASE_SPLASH };
export const hasStaticSplash = id => !!BASE_SPLASH[id];

const cache = new Map();
/**
 * 更新指定角色的立繪 URL（供 3D 棚拍備援與自訂 Mod 使用）；傳入 null 還原靜態 Nano Banana 立繪。
 */
export function setSplash(id, url) {
  if (url) SPLASH[id] = url;
  else if (BASE_SPLASH[id]) SPLASH[id] = BASE_SPLASH[id];
  else delete SPLASH[id];
  cache.delete(id);
}

/**
 * 取得已解碼的 Image 供 Canvas 繪製（例如東京巨蛋巨型 LED 螢幕）。
 * 尚未載入完成時回傳 null，並於完成後觸發 onReady。
 */
export function splashImg(id, onReady) {
  const src = SPLASH[id];
  if (!src) return null;
  let rec = cache.get(id);
  if (!rec || rec.src !== src) {
    const img = new Image();
    rec = { img, src, ok: false, waiters: [] };
    img.onload = () => {
      rec.ok = img.naturalWidth > 0;
      const list = rec.waiters.splice(0);
      if (rec.ok) for (const fn of list) fn();
    };
    img.src = src;
    cache.set(id, rec);
  }
  if (rec.ok) return rec.img;
  if (onReady && !rec.waiters.includes(onReady)) rec.waiters.push(onReady);
  return null;
}
