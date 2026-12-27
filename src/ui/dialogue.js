// 全角色台詞總表與對位彩蛋：純文字與純判斷，不碰畫面（tools/dialogue-test.mjs 會直接執行）
// select 選角與開場、cast 開大或招牌技、win 勝利與擊殺、lose 敗北與陣亡、exhausted 魔力耗盡
export const DIALOGUE_BANK = {
  faker: { select: '一切道路，都通往我……順便不買造型。', cast: '切屏中，勿擾。', win: '這局我甚至沒怎麼掉血。', lose: '剛才只是在逛街，下一把認真。' },
  jiyue: { select: '天上天下，唯我獨尊。……會贏喔。', cast: '41 秒即興『茈』，接好了。', win: '沒辦法，誰叫我最強呢。', lose: '……怎麼感覺腰涼涼的？（變 2.5 條）' },
  slash_fighter: { select: '12 月 24 日，剛好拿你來熱身。', cast: '領域展開——伏魔御廚子！', win: '你很強，我這輩子都不會忘記你。', lose: '魔虛羅！魔虛羅快救我啊！！' },
  niko: { select: '胸口印著法爾孔，心裡想著 Major。', cast: '先停穩，再開槍——喔喔喔！！', win: '喔喔喔喔喔！！尼科打飛科，zdjd？', lose: '喔……（拍桌）那三槍我明明瞄到了！' },
  kangshen: { select: '別吵了，中門給我架死——打完這把我就開播！', cast: '大狙已鎖定，誰露頭誰死！', win: '康神開播了 真假的', lose: '這局不算，我先下班回家開播了……' },
  donk: { select: '急停是什麼？能吃嗎？', cast: '滑步掃射！（對著麥克風大吼）', win: '別問為什麼跑打能中，問就是天賦。', lose: '蛤？我剛剛明明在移動中啊！' },
  nailong: { select: '呱。（但充滿 145 血的壓迫感）', cast: '泰山壓頂——呱！！', win: '呱。（翻譯：在座各位都是菜雞）', lose: '呱……（漏氣聲）' },
  arcane_mage: { select: '吾乃惠惠！紅魔族首屈一指的大魔法師！', cast: '黑より黒く……Explosion！！', win: '今日一發，心滿意足！', lose: '魔力耗盡……拜託誰來背我一下……', exhausted: '魔力耗盡……' },
  iron_warrior: { select: '4700 血、329 護甲、201 魔抗，準備好了嗎？', cast: '全盛姿態！拆盾換攻！', win: '有控有位移有真傷，這就是卡桑帝。', lose: '納祖瑪的驕傲……今天先下班。' },
  defense_dragon: { select: '您好！請問今天想怎麼被我拒答呢？', cast: 'Thinking... 您已達今日使用上限，請升級方案。', win: '總結來說是我贏了。需要幫您整理敗因清單嗎？', lose: '發生網路錯誤，請稍後重試。' },
  // 劉德華已設為 melody_support 原裝預設；保留 andylau 供 mods/andylau_mod.json 驗證
  melody_support: { select: '還沒過年我就先解凍來上班了。', cast: '我恭喜你發財！！（全場魅惑）', win: '這杯忘情水，算我請客。', lose: '大潤發還沒打烊，我先回去了。' },
  andylau: { select: '還沒過年我就先解凍來上班了。', cast: '我恭喜你發財！！（全場魅惑）', win: '這杯忘情水，算我請客。', lose: '大潤發還沒打烊，我先回去了。' },
  // 三角初華：角色尚未併入，文本先預留；ID 出現在角色清單後會自動生效
  misumi_uika: { select: '小心初華……我會一直看著你的喔。', cast: '復仇滾木——（cos 睦）！', win: '節奏跟不上的話，就先睡一下吧。', lose: '……弦斷掉了，小黃瓜也掉了。' },
  bin_toplaner: { select: '我是世一上，沒意見吧？', cast: '當太陽升起，就把昨天忘掉！！', win: '對面打野不來抓？那這把直接結束。', lose: '只是手還沒熱，明天太陽還是會升起的。' },
  hatsune_miku: { select: '世界第一的公主殿下，準備開唱囉！', cast: '初音未來的消失——超高速音浪！！', win: '這根大蔥的節奏，你跟上了嗎？', lose: '嗚……麥克風好像沒電了啦。' },
  lao_da: { select: 'Man! What can I say! 見過凌晨四點的召喚峽谷嗎？', cast: '孩子們，這不好笑——制空權降臨！！', win: 'Mamba Out! 再來一瓶冰紅茶！', lose: '沒事，明天凌晨四點，球場見。' },
  theshy_top: { select: '我喜歡發育，所以我選長手……順便把你壓出經驗區。', cast: '河道劍魔——天神下凡，一錘四！！', win: '對面不抓我？那這把遊戲結束了。', lose: '沒事，0-5 只是為了讓隊友更好發揮。' },
};

// 哪個事件算「開大／招牌技」
export const CAST_ON = { faker: 'wallStart', jiyue: 'tideStart', slash_fighter: 'shrineStart', niko: 'steady', kangshen: 'gesture', donk: 'slide', nailong: 'slamUp', arcane_mage: 'chantStart', iron_warrior: 'roar', melody_support: 'finaleStart', defense_dragon: 'think', misumi_uika: 'log', bin_toplaner: 'binSun', hatsune_miku: 'mikuSonicStart', lao_da: 'soar', theshy_top: 'godStart' };
// 招牌技以外、命中時會說的話
export const HIT_LINE = { lao_da: { elbowHit: '想防我？先吃我一記肘擊！' } };

// 對位彩蛋：id 存進玩家的圖鑑紀錄（不要改）；hint 是圖鑑裡的提示；on 為事件；by 出手的人、to 承受的人；who 由誰開口（預設出手的人）；when 為額外條件
export const EGGS = [
  { id: 'major', hint: '用 NiKo 擊倒 Faker', on: 'death', by: 'niko', to: 'faker', text: '喔喔喔！！尼科打飛科，這把算跨界奪冠吧？' },
  { id: 'half', hint: '在新宿，用兩面宿儺擊倒五條悟', on: 'death', by: 'slash_fighter', to: 'jiyue', when: (e, c) => c.map === 'shinjuku', text: '恭喜，現在是 2.5 條悟了。' },
  { id: 'refuse', hint: '惠惠的大招被 GPT娘的護盾擋下', on: 'hurt', by: 'arcane_mage', to: 'defense_dragon', who: 'to', when: (e, c, to) => e.kind === 'meteor' && !!e.block && !(to.hp <= 0), text: '抱歉，我無法協助您引爆本戰場。' },
  { id: 'encore', hint: '用劉德華魅惑卡桑帝', on: 'charm', by: 'melody_support', to: 'iron_warrior', when: (e, c) => !!c.andy, text: '4700 血？先來聽我唱完這首《恭喜發財》！' },
  { id: 'log', hint: '用三角初華的滾木撞到對手', on: 'hurt', by: 'misumi_uika', when: (e) => e.kind === 'log', text: '睦，幫我撞飛他！（滾木無語中）' },
  { id: 'solofaker', hint: '用 Bin 擊倒 Faker', on: 'death', by: 'bin_toplaner', to: 'faker', text: '這波我單殺飛科，世一上含金量拉滿！' },
  { id: 'idolbattle', hint: '用初音未來擊倒三角初華', on: 'death', by: 'hatsune_miku', to: 'misumi_uika', text: '樂團很酷，但全場大合唱還是我的主場喔！' },
  { id: 'toprival', hint: '用 TheShy 擊倒 Bin', on: 'death', by: 'theshy_top', to: 'bin_toplaner', text: '世一上？在河道前面，還是得看天神下凡吧。' },
];

/** 旋律歌者目前是不是劉德華外觀（看 Mod 的顯示名稱） */
export const isAndy = (name) => /劉德華|刘德华/.test(name || '');
/** 角色的預設台詞；表裡沒有的角色回傳空字串，不會出錯 */
export const linesOf = (id) => ({ select: '', cast: '', win: '', lose: '', exhausted: '', ...(Object.hasOwn(DIALOGUE_BANK, id) ? DIALOGUE_BANK[id] : null) });
/** 高張力台詞：字幕會放大震動 */
export const isLoud = (s) => /喔喔喔|！！/.test(s);
/** 字幕停留毫秒數（含淡出）：2.2～2.8 秒，越長的句子留越久 */
export const holdMs = (s) => Math.min(2800, 2200 + Math.max(0, [...s].length - 10) * 50);

/**
 * 事件要不要說話。c：{ fighters, me, map, andy, near(f) }；1v1 時 near 一律為真。
 * 回傳 { who: 說話者索引, key } 或 { who, text, egg: true }，rank 越大越優先；不用說話回傳 null
 */
export function lineFor(e, c) {
  const f = c.fighters[e.f], by = c.fighters[e.by];
  if (!f) return null;
  if (by && by !== f) for (const g of EGGS) if (g.on === e.type && g.by === by.id && (!g.to || g.to === f.id) && (!g.when || g.when(e, c, f))) return { who: g.who === 'to' ? e.f : e.by, text: g.text, egg: true, id: g.id, rank: 3 };
  const jab = Object.hasOwn(HIT_LINE, f.id) && HIT_LINE[f.id][e.type]; if (jab) return c.near(f) ? { who: e.f, text: jab, rank: 0 } : null;
  if (e.type === 'death') {
    // 自己在多人模式倒下、或沒有人擊殺：倒下的人說敗北台詞；其餘由擊殺者說
    if (!by || by === f || (e.f === c.me && c.fighters.length > 2)) return c.near(f) ? { who: e.f, key: 'lose', rank: 2 } : null;
    return c.fighters.length === 2 || e.by === c.me ? { who: e.by, key: 'win', rank: 2 } : null;
  }
  return Object.hasOwn(CAST_ON, f.id) && CAST_ON[f.id] === e.type && c.near(f) ? { who: e.f, key: 'cast', rank: 1 } : null;
}
