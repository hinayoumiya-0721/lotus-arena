// 角色、技能、地圖、模式與操控說明的文字
import { FACES } from './icons.js';
import { linesOf } from './dialogue.js';

// ───────────────────────── 角色與技能文字 ─────────────────────────
export const CHARS = {
  nailong: {
    name: '奶蛙', role: '近戰坦克', intro: '皮硬到子彈像在搔癢：頂著火力走過去，丟石頭、踩地板、整隻砸下來。快倒下的時候最痛。', face: FACES.nailong,
    skills: [
      { icon: 'charge', name: '大肚衝撞', keys: ['左鍵', 'Shift'], desc: '短暫蓄勢後高速衝刺，可撞碎掩體、衝上矮階，並把對手撞飛。' },
      { icon: 'rock', name: '滾石', keys: ['G', '4'], desc: '往前滾出一顆大石頭，貼著地面走。砸中會讓對手變慢 1 秒，自己加速 0.8 秒，專門對付愛拉開距離的人。' },
      { icon: 'pound', name: '大地震擊', keys: ['E', '3'], desc: '原地重踏，身邊約 4 公尺的對手受傷並變慢，也會震碎身旁的掩體。' },
      { icon: 'slam', name: '泰山壓頂', keys: ['右鍵'], desc: '高高躍起，往前飛一大段再重重摔下，途中打不斷。起跳後可用方向鍵微調落點，震波把四周的人震飛。' },
      { icon: 'belly', name: '花崗岩皮', keys: ['被動'], desc: '受到的所有傷害減少 80%。血量越低，自己造成的傷害越高，最多增加 80%。掉下深淵還是會輸。' },
    ],
    slots: [
      { slot: 'primary', icon: 'charge', name: '大肚衝撞', keys: ['左鍵', 'Shift'] },
      { slot: 'g', icon: 'rock', name: '滾石', keys: ['G', '4'] },
      { slot: 'e', icon: 'pound', name: '大地震擊', keys: ['E', '3'] },
      { slot: 'secondary', icon: 'slam', name: '泰山壓頂', keys: ['右鍵'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  kangshen: {
    name: '康神', role: '高機動狙擊手', intro: '遠處架大狙，近處換手槍，被貼身就閃開。打完招牌手勢，下一槍最致命。', face: FACES.kangshen,
    skills: [
      { icon: 'sniper', name: '大狙', keys: ['1'], desc: '點一下直接腰射，按住開鏡、放開射擊。不用蓄力，每一槍傷害都一樣，爆頭最痛。可以穿牆，牆越厚傷害越低。' },
      { icon: 'pistol', name: '手槍', keys: ['2'], desc: '近距離連發，不必開鏡，打完要換彈。' },
      { icon: 'flash', name: '閃光彈', keys: ['4', 'G'], desc: '丟出後很快引爆，看到閃光的人會短暫失明。' },
      { icon: 'dash', name: '側向瞬移', keys: ['右鍵', 'Shift'], desc: '朝移動方向瞬間拉開距離。' },
      { icon: 'gesture', name: '招牌手勢', keys: ['E'], desc: '比出手勢，下一發狙擊傷害提升。' },
    ],
    slots: [
      { slot: 'primary', icon: 'sniper', name: '大狙', keys: ['1'] },
      { slot: 'pistol', icon: 'pistol', name: '手槍', keys: ['2'], ammo: true },
      { slot: 'g', icon: 'flash', name: '閃光彈', keys: ['4', 'G'] },
      { slot: 'secondary', icon: 'dash', name: '側向瞬移', keys: ['右鍵', 'Shift'] },
      { slot: 'e', icon: 'gesture', name: '招牌手勢', keys: ['E'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  jiyue: {
    name: '五條悟', role: '無下限術師', intro: '靠拳頭和引力說話的格鬥家。近身連拳，遠處一掌推開；把人拉到面前連打，招式接得越多傷害越高，最後用坍縮波收尾。', face: FACES.jiyue,
    skills: [
      { icon: 'push', name: '體術／術式反轉・赫', keys: ['1', '左鍵'], desc: '左鍵近身出拳（可按住連拳）、遠距推出壓力面；按 1 不論遠近都直接推出，把人震退。' },
      { icon: 'buffer', name: '無下限術式', keys: ['2', 'Shift'], desc: '短距離瞬移，並展開 1 秒緩衝場，擋下所有傷害。' },
      { icon: 'well', name: '術式順轉・蒼', keys: ['3'], desc: '在瞄準的位置放出引力點，把附近的對手拉過去，結束時短暫定住，正好接體術。' },
      { icon: 'collapse', name: '領域展開・無量空處 / 虛式・茈', keys: ['4'], desc: '先讓周圍的對手大幅減速，再單掌推出貫穿光束。冷卻很長。' },
      { icon: 'mend', name: '反轉術式', keys: ['被動'], desc: '一段時間沒受傷，就會慢慢回血。' },
      { icon: 'critical', name: '黑閃', keys: ['時機'], desc: '上一拳收勢時再按左鍵（早一點按也算），傷害大增並回血；第三拳是收尾，會把人打飛。2.5 秒內接上不同招式，每段傷害 +12%，最多 +60%。' },
    ],
    slots: [
      { slot: 'primary', icon: 'push', name: '術式反轉・赫', keys: ['1'] },
      { slot: 'secondary', icon: 'buffer', name: '無下限術式', keys: ['2'] },
      { slot: 'g', icon: 'well', name: '術式順轉・蒼', keys: ['3'] },
      { slot: 'e', icon: 'collapse', name: '虛式・茈', keys: ['4'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  niko: {
    name: 'NiKo', role: '精準步槍手', intro: '停穩才開槍的步槍手。AK 壓制、沙鷹點頭，急停橫移後瞬間打出精準一擊。', face: FACES.niko,
    skills: [
      { icon: 'ak', name: 'AK 精準點射', keys: ['1'], desc: '按住可連射。站定或急停後的那一發最準，而且會暴擊。' },
      { icon: 'deagle', name: '沙漠之鷹', keys: ['2', 'E'], desc: '切換為 7 發重型手槍，單發傷害高、爆頭兩倍且可打碎掩體。' },
      { icon: 'strafe', name: '急停橫移', keys: ['右鍵', 'Shift'], desc: '快速橫移閃槍，停下後 0.8 秒內保持精準。' },
      { icon: 'slap', name: '怒拍', keys: ['被動'], desc: '沙鷹在近距離落空時，自動拍出震波彈開對手（6 秒冷卻）。' },
    ],
    slots: [
      { slot: 'primary', icon: 'ak', name: 'AK 點射', keys: ['1'], ammo: true },
      { slot: 'e', icon: 'deagle', name: '沙鷹', keys: ['2', 'E'], ammo: true },
      { slot: 'secondary', icon: 'strafe', name: '急停橫移', keys: ['右鍵', 'Shift'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  donk: {
    name: 'donk', role: '高速突破手', intro: '停下來就輸了。邊跑邊掃、丟閃貼臉、滑步橫切出去，把每個轉角都變成自己的主場。', face: FACES.donk,
    skills: [
      { icon: 'spray', name: '狂風連射', keys: ['左鍵'], desc: '按住全自動掃射，跑動、滑步中都很穩。連續打中同一人傷害遞增，最多 +36%；距離越遠傷害越低。' },
      { icon: 'slide', name: '極速滑步拉槍', keys: ['右鍵', 'Shift'], desc: '壓低身子朝移動方向高速滑出一小段，往左右滑最遠，過程中可以繼續開火。' },
      { icon: 'pop', name: '貼臉瞬閃', keys: ['E'], desc: '丟出馬上就爆的閃光彈：面向它的人失明近 2 秒並短暫減速，自己進入 3 秒「破點狂熱」，跑更快、槍更穩。' },
      { icon: 'runner', name: '跑打法則', keys: ['被動'], desc: '移動時幾乎不散射，射速還會變快；站著不動反而打不準。' },
      { icon: 'roar', name: 'LAN 咆哮', keys: ['G'], desc: '嘲諷：雙拳緊握、張口怒吼。沒有任何戰鬥效果。' },
    ],
    slots: [
      { slot: 'primary', icon: 'spray', name: '狂風連射', keys: ['左鍵'], ammo: true },
      { slot: 'secondary', icon: 'slide', name: '滑步拉槍', keys: ['右鍵', 'Shift'] },
      { slot: 'e', icon: 'pop', name: '貼臉瞬閃', keys: ['E'] },
      { slot: 'g', icon: 'roar', name: 'LAN 咆哮', keys: ['G'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  faker: {
    name: 'Faker', role: '不死大魔王', intro: '冷靜到讓人發毛的中距離法師。脈衝連發又快又痛，看準致命一擊再閃現躲開；一旦你站到崖邊，他會先比個「噓」。', face: FACES.faker,
    skills: [
      { icon: 'arc', name: '奧術脈衝', keys: ['1', '左鍵'], desc: '射出又快又準的金紅能量彈，按住可連發。打中頭部傷害 1.5 倍。' },
      { icon: 'gflash', name: '極限閃現', keys: ['2', 'Shift'], desc: '朝移動方向瞬間位移，0.3 秒內完全無敵，任何攻擊都會穿過去。' },
      { icon: 'guards', name: '禁軍之牆', keys: ['3', 'E'], desc: '先比「噓」，再推出一整排禁軍光牆：高傷害加超強擊退，可把人推下懸崖，也會撞碎掩體。' },
      { icon: 'hush', name: '噓', keys: ['4'], desc: '嘲諷：食指抵唇，頭頂亮起五顆金星。沒有任何戰鬥效果，純粹讓對手安靜。' },
    ],
    slots: [
      { slot: 'primary', icon: 'arc', name: '奧術脈衝', keys: ['1'] },
      { slot: 'secondary', icon: 'gflash', name: '極限閃現', keys: ['2'] },
      { slot: 'e', icon: 'guards', name: '禁軍之牆', keys: ['3'] },
      { slot: 'g', icon: 'hush', name: '噓', keys: ['4'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  slash_fighter: {
    name: '兩面宿儺', role: '詛咒之王', intro: '高侵略性的斬擊專家。遠程高速斬波強拆掩體，瞬步貼臉後三連重斬壓制；展開領域以密集亂斬與火焰箭收頭。', face: FACES.slash_fighter,
    skills: [
      { icon: 'dismantle', name: '解', keys: ['1', '左鍵'], desc: '向前高速射出極細斬擊波，冷卻短且對可破壞掩體具雙倍破壞力。' },
      { icon: 'cleave', name: '捌', keys: ['2', '右鍵', 'Shift'], desc: '向前極速突進，抵達敵人近戰範圍時自動觸發三連重斬並附帶硬直。' },
      { icon: 'shrine', name: '領域展開・伏魔御廚子 / 竈・開', keys: ['3', 'E'], desc: '結印展開暗紅斬擊領域，持續造成密集斬擊傷害與減速；結束瞬間補射高爆發火焰箭。' },
    ],
    slots: [
      { slot: 'primary', icon: 'dismantle', name: '解', keys: ['1'] },
      { slot: 'secondary', icon: 'cleave', name: '捌', keys: ['2'] },
      { slot: 'e', icon: 'shrine', name: '伏魔御廚子', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  arcane_mage: {
    name: '惠惠', role: '紅魔族大法師', intro: '以赤紅魔彈中距周旋，危急時撤步閃爍留陣減速。詠唱完成後施放覆蓋半場的爆裂魔法摧毀掩體，代價是強制魔力耗盡趴地硬直。', face: FACES.arcane_mage,
    skills: [
      { icon: 'mbolt', name: '赤紅魔彈', keys: ['1', '左鍵'], desc: '短冷卻施放微弧線魔彈（中距輕微修正追蹤），炸開時會波及旁邊的人，可穿透木門但減傷至 65%。' },
      { icon: 'blink', name: '撤步閃爍', keys: ['2', '右鍵', 'Shift'], desc: '朝移動方向短距瞬移，在原地留下赤紅魔法陣減速逼近的敵人。' },
      { icon: 'meteor', name: '爆裂魔法 Explosion!!', keys: ['3', 'E'], desc: '原地舉杖詠唱 1.5 秒（可被控場或高擊退打斷），完成後引爆巨型赤金炎柱並摧毀所有可破壞掩體，隨後強制進入 3.2 秒魔力耗盡硬直。' },
    ],
    slots: [
      { slot: 'primary', icon: 'mbolt', name: '赤紅魔彈', keys: ['1'] },
      { slot: 'secondary', icon: 'blink', name: '撤步閃爍', keys: ['2'] },
      { slot: 'e', icon: 'meteor', name: '爆裂魔法', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  iron_warrior: {
    name: '卡桑帝', role: '納祖瑪之傲', intro: '血量厚實的納祖瑪守護者。架起恩托浮頂著子彈推進，蓄力開闢之路撞飛打斷施法；殘血或崖邊展開全盛姿態，卸下防禦以利刃全力換血。', face: FACES.iron_warrior,
    skills: [
      { icon: 'smash', name: '恩托浮打擊', keys: ['1', '左鍵'], desc: '前兩下大範圍橫掃，可砸碎身前掩體；第三下踏步砸地，往前推出一道會把人震飛的直線震波。' },
      { icon: 'bulwark', name: '開闢之路', keys: ['2', '右鍵', 'Shift'], desc: '按住舉盾：正面傷害減少 68%，也不怕輕微控場，但側面、背後擋不住，走路變慢。放開衝撞，蓄越久撞越遠，能打斷詠唱和狙擊瞄準。' },
      { icon: 'rampage', name: '全盛姿態 All Out', keys: ['3', 'E'], desc: '短突進抓住對手，一路拖行摔出去；接著進入全盛姿態 6.5 秒：跑得更快、雙刃連斬不停、附帶無視減傷的真實傷害，但自己受到的傷害也多 25%。' },
      { icon: 'ironbody', name: '納祖瑪之傲', keys: ['被動'], desc: '生命值 145，全場最高；未開全盛姿態時，被擊退的距離也比較短。' },
    ],
    slots: [
      { slot: 'primary', icon: 'smash', name: '恩托浮打擊', keys: ['1'] },
      { slot: 'secondary', icon: 'bulwark', name: '開闢之路', keys: ['2'] },
      { slot: 'e', icon: 'rampage', name: '全盛姿態', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  melody_support: {
    name: '劉德華', role: '舞台控場者', intro: '紅金舞台西裝的天王歌神。每放兩招就累積出一次強化，用忘情音波騷擾、用巨星護盾拉開距離，再以《恭喜發財》魅惑對手反打。', face: FACES.melody_support,
    skills: [
      { icon: 'note', name: '忘情音波', keys: ['1', '左鍵'], desc: '朝準星射出一發快速的音符，可以穿過木門（傷害剩 65%）。強化版會在命中或落點炸開一圈和弦震波，打得到躲在掩體後的人，並短暫減速。' },
      { icon: 'aegis', name: '巨星護盾', keys: ['2', '右鍵', 'Shift'], desc: '套上 2.5 秒音波護罩，吸收 26 點傷害，跑速增加 27%。強化版另外回復 9 點生命，並推開貼身的人。' },
      { icon: 'finale', name: '安可！《恭喜發財》', keys: ['3', 'E'], desc: '往前推出寬大的扇形音浪，會撞碎可破壞的掩體，每命中一人就推得更遠。命中的人被魅惑 1.2～1.6 秒：不能出招，只能慢慢走向你。' },
      { icon: 'trio', name: '天王返場', keys: ['被動'], desc: '每放一次忘情音波或巨星護盾就累積 1 層。滿 2 層時麥克風和腳下會發光，下一招自動變成強化版並清空層數。' },
    ],
    slots: [
      { slot: 'primary', icon: 'note', name: '忘情音波', keys: ['1'] },
      { slot: 'secondary', icon: 'aegis', name: '巨星護盾', keys: ['2'] },
      { slot: 'e', icon: 'finale', name: '安可！《恭喜發財》', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  defense_dragon: {
    name: 'GPT娘', role: '防禦龍・重裝法坦', intro: '用護欄打防守反擊的龍娘。邊吐字邊穩穩推進，看準大招舉盾拒答、龍尾掃開貼身的人，再用一句「額度已滿」鎖住全場技能。', face: FACES.defense_dragon,
    skills: [
      { icon: 'token', name: '串流吐字', keys: ['1', '左鍵'], desc: '連續射出 3 發筆直的能量針，可以穿過木門（傷害剩 65%）。連續命中同一個人會累積上下文，最多 6 層，每層讓能量針快 5%。' },
      { icon: 'policy', name: '政策拒答盾', keys: ['2', '右鍵', 'Shift'], desc: '在身前展開 1.3 秒對話框護盾，正面的遠程與直射攻擊減傷 85%，也不會被擊退、打斷或催眠；側面和背後擋不住。同時甩動龍尾，打傷並掃飛身邊的人。擋下重招或夠多傷害時回復 6～8 點生命。' },
      { icon: 'quota', name: '額度已滿領域', keys: ['3', 'E'], desc: '讀條 0.9 秒，期間減傷 50% 而且不會被打斷。完成後向四周放出衝擊脈衝，震碎掩體、打斷蓄力，並讓範圍內的對手沉默 2 秒：不能用右鍵技能和 E。' },
      { icon: 'guardrail', name: '安全護欄', keys: ['被動'], desc: '最大生命 120，受到的所有攻擊固定減傷 15%。在空中按住跳躍會展開龍翼，慢慢滑翔下來。' },
    ],
    slots: [
      { slot: 'primary', icon: 'token', name: '串流吐字', keys: ['1'] },
      { slot: 'secondary', icon: 'policy', name: '政策拒答盾', keys: ['2'] },
      { slot: 'e', icon: 'quota', name: '額滿領域', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  misumi_uika: {
    name: '三角初華', role: '外圈風箏法核', intro: '高機動脆皮吉他手。外圈掃弦疊加焦躁舞步跑速並附加夢塵，架起小心初華路障擋彈且唯有自己能自動蹲滑穿障加速，再推復仇滾木（cos 睦）昏睡打醒收頭。', face: FACES.misumi_uika,
    skills: [
      { icon: 'guitar', name: '失真吉他・外圈掃弦', keys: ['1', '左鍵'], desc: '揮出暗紫紅失真弦波，會跟著視線上下傾斜，要看著對手才掃得到。內圈傷害溫和；外圈甜區造成高爆發傷害、疊加 1 層跑速並施加「夢塵」持續灼燒。' },
      { icon: 'barrier', name: '小心初華的路障', keys: ['2', '右鍵', 'Shift'], desc: '架設 45 HP／7 秒半身警示路障（最多 2 塊）阻擋敵人與直射子彈。初華靠近自家路障時自動低姿態蹲滑穿透並獲得 1.1 秒加速。' },
      { icon: 'log', name: '復仇滾木・搖籃驚夢', keys: ['3', 'E'], desc: '推出帶刺「復仇滾木（cos 睦）」輾碎木箱與敵我路障，強烈擊退並附著夢塵使目標昏睡 1.35 秒；下一發外圈吉他或高傷打醒可觸發爆發傷害。' },
      { icon: 'pace', name: '焦躁舞步・夢塵', keys: ['被動'], desc: '外圈掃弦或復仇滾木命中獲得 1 層移速加成（上限 4 層，每層 +6%，持續 3.5 秒），並使敵人陷入夢塵灼燒。' },
    ],
    slots: [
      { slot: 'primary', icon: 'guitar', name: '外圈掃弦', keys: ['1'] },
      { slot: 'secondary', icon: 'barrier', name: '小心初華', keys: ['2'] },
      { slot: 'e', icon: 'log', name: '復仇滾木', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  bin_toplaner: {
    name: 'Bin', role: '世一上・近戰單挑', intro: '白黑青藍戰袍的純血上路單挑戰士。右手路燈格擋反擊、左手大剪刀破盾穿透、背後剛背龜甲減傷 40%，太陽升起旋風致盲全場並獲得 5 秒強化。', face: FACES.bin_toplaner,
    skills: [
      { icon: 'lamp', name: '路燈剪刀二刀流', keys: ['1', '左鍵'], desc: '交替揮擊黃銅路燈（擊退破木箱）與青藍大剪刀（Gwen Q 風格三連快剪，末剪中線重爆＋對護盾與高減傷額外穿透）；每第 3 下命中觸發「咚！」爆發。' },
      { icon: 'counter', name: '反擊風暴・跳斬', keys: ['2', '右鍵', 'Shift'], desc: '高舉路燈頭頂水平高速旋轉 1.1 秒，免疫正面與側面所有遠程子彈普攻（每閃避一發反擊傷害 +20%，上限 +100%）；可再按前撲跳斬，結束震暈周圍 0.8 秒。' },
      { icon: 'risingsun', name: '太陽升起・把昨天忘掉', keys: ['3', 'E'], desc: '背後金色光環擴張突進旋風斬、切碎輕型掩體，致盲正面朝向你的敵人 0.6 秒，並進入 5 秒「世一上」強化（攻速提升＋全方向減傷 20%）。' },
      { icon: 'bristle', name: '剛背裝甲・宗師之威', keys: ['被動'], desc: '來自背後半球的所有傷害減免 40%（龜甲閃出金色火花），搭配第 3 下普攻「咚！」爆發。' },
    ],
    slots: [
      { slot: 'primary', icon: 'lamp', name: '二刀流', keys: ['1'] },
      { slot: 'secondary', icon: 'counter', name: '反擊風暴', keys: ['2'] },
      { slot: 'e', icon: 'risingsun', name: '太陽升起', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  hatsune_miku: {
    name: '初音未來', role: '高機動甩蔥游擊', intro: '蔥綠色雙馬尾的虛擬歌姬。高速連擲旋轉大蔥累積節奏，音階衝刺殘影高跳閃避，再開《初音未來的消失》超高速電子音浪貫穿全場！', face: FACES.hatsune_miku,
    skills: [
      { icon: 'leek', name: '甩蔥連射', keys: ['1', '左鍵'], desc: '朝準星中高速投擲高速旋轉的大蔥（微弧彈道、支援 Dust2 木門穿射 65% 傷害），命中伴隨清脆電子節拍音效。' },
      { icon: 'notedash', name: '音階衝刺・高跳', keys: ['2', '右鍵', 'Shift'], desc: '朝移動方向高速衝刺並留下青色音符殘影，1.5 秒內短暫提升跳躍高度，方便上高台或閃避地面控場。' },
      { icon: 'sonicbeam', name: '初音未來的消失・超高速音浪', keys: ['3', 'E'], desc: '雙手前推持續 1.6 秒釋放貫穿全場的高頻電子音浪，造成多段傷害、輕微擊退與減速，可穿透木門（65% 傷害）。' },
      { icon: 'rhythm', name: '世界第一的節奏', keys: ['被動'], desc: '每累積 4 次普攻命中，獲得 2.5 秒移速提升（腳下泛青色音符微光），且下一次普攻或音浪獲得強化與加速。' },
    ],
    slots: [
      { slot: 'primary', icon: 'leek', name: '甩蔥連射', keys: ['1'] },
      { slot: 'secondary', icon: 'notedash', name: '音階衝刺', keys: ['2'] },
      { slot: 'e', icon: 'sonicbeam', name: '超高速音浪', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  lao_da: {
    name: '牢大', role: '跳投・制空', intro: '跳起來後仰投籃又快又痛；被貼近就肘開對手，再喝口冰紅茶。半血以下跑更快、跳更高。', face: FACES.lao_da,
    skills: [
      { icon: 'fadeaway', name: '無解後仰跳投', keys: ['1', '左鍵'], desc: '朝準星投出高拋物線籃球。跳起來出手會變成「美如畫後仰」：球速更快、傷害 +25%，身體輕輕往後飄。' },
      { icon: 'elbow', name: '神肘開路・冰紅茶續航', keys: ['2', '右鍵', 'Shift'], desc: '往前衝刺重肘：擊退對手並打斷蓄力和讀條。結束後喝一口冰紅茶，回 10 點生命並加速 1.2 秒。' },
      { icon: 'airdunk', name: '制空權・曼巴灌籃', keys: ['3', 'E'], desc: '升空約 0.9 秒，地面近戰打不到；移動準星選落點後帶著紫金烈焰砸下，震碎輕型掩體，把範圍內的敵人擊飛 0.7 秒。再按一次可以提早墜下。' },
      { icon: 'mamba', name: '曼巴精神・凌晨四點', keys: ['被動'], desc: '生命低於一半時移動速度 +12%、跳得更高，腳下出現紫金氣場。' },
    ],
    slots: [
      { slot: 'primary', icon: 'fadeaway', name: '後仰跳投', keys: ['1'] },
      { slot: 'secondary', icon: 'elbow', name: '神肘開路', keys: ['2'] },
      { slot: 'e', icon: 'airdunk', name: '曼巴灌籃', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
  theshy_top: {
    name: 'TheShy', role: '上單・壓線', intro: '外號馬頭。往敵人走會變快又能吸血，往後退反而變慢。先丟長矛壓血，再用巨劍的劍尖把人砸飛；開大後一路殺到底。', face: FACES.theshy_top,
    skills: [
      { icon: 'soulspear', name: '長手上單的優雅', keys: ['1', '左鍵'], desc: '快速擲出靈魂長矛，中距離穩定傷害，並讓對手輕微減速 0.5 秒。' },
      { icon: 'darkin', name: '河道劍魔・暗裔利刃', keys: ['2', '右鍵', 'Shift'], desc: '換上赤紅巨劍，往前小步突進重砸。劍鋒最外圈是甜區：傷害高一倍、擊飛 0.6 秒，還能打斷讀條。太貼近只有普通傷害。' },
      { icon: 'godfall', name: '天神下凡・一錘四', keys: ['3', 'E'], desc: '展開赤紅巨翼並立刻重置暗裔利刃。5 秒內身體變大、吸血 35%、利刃範圍更大且冷卻縮短 35%；每擊倒一人再延長 2 秒。' },
      { icon: 'bloodlust', name: '沒有後退鍵・進攻本能', keys: ['被動'], desc: '朝最近的敵人前進時移動速度 +15%，所有攻擊吸血 15%；背對敵人逃跑時移動速度 -10%。' },
    ],
    slots: [
      { slot: 'primary', icon: 'soulspear', name: '靈魂長矛', keys: ['1'] },
      { slot: 'secondary', icon: 'darkin', name: '暗裔利刃', keys: ['2'] },
      { slot: 'e', icon: 'godfall', name: '天神下凡', keys: ['3'] },
      { slot: 'jump', icon: 'jump', name: '跳躍', keys: ['空白鍵'] },
    ],
  },
};
// 技能鍵：順序與上面各角色的 skills 相同，slots 直接用 slot 名稱
export const SKILL_KEYS = { nailong: ['primary', 'g', 'e', 'secondary', 'passive'], kangshen: ['primary', 'pistol', 'g', 'secondary', 'e'], jiyue: ['primary', 'secondary', 'g', 'e', 'passive', 'crit'], niko: ['primary', 'e', 'secondary', 'passive'], donk: ['primary', 'secondary', 'e', 'passive', 'g'], faker: ['primary', 'secondary', 'e', 'g'], slash_fighter: ['primary', 'secondary', 'e'], arcane_mage: ['primary', 'secondary', 'e'], iron_warrior: ['primary', 'secondary', 'e', 'passive'], melody_support: ['primary', 'secondary', 'e', 'passive'], defense_dragon: ['primary', 'secondary', 'e', 'passive'], misumi_uika: ['primary', 'secondary', 'e', 'passive'], bin_toplaner: ['primary', 'secondary', 'e', 'passive'], hatsune_miku: ['primary', 'secondary', 'e', 'passive'], lao_da: ['primary', 'secondary', 'e', 'passive'], theshy_top: ['primary', 'secondary', 'e', 'passive'] };
for (const id of Object.keys(CHARS)) Object.assign(CHARS[id], linesOf(id));      // 台詞統一寫在 dialogue.js
export const DEFAULT_TEXT = Object.fromEntries(Object.entries(CHARS).map(([id, c]) => [id, { name: c.name, skills: c.skills.map((s) => s.name), slots: c.slots.map((s) => s.name), win: c.win, lose: c.lose, select: c.select || '', cast: c.cast || '', exhausted: c.exhausted || '' }]));
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const CHAR_IDS = ['nailong', 'kangshen', 'jiyue', 'niko', 'faker', 'slash_fighter', 'donk', 'arcane_mage', 'iron_warrior', 'melody_support', 'defense_dragon', 'misumi_uika', 'bin_toplaner', 'hatsune_miku', 'lao_da', 'theshy_top'];
export const MAPS = [['lotus', '蓮華古城'], ['shinjuku', '新宿'], ['sand_citadel', 'Dust2（烈日沙城）'], ['emerald_rift', '召喚峽谷（中路河道）'], ['tokyo_dome_live', '東京巨蛋（LIVE 演唱會）']];
export const TRAIN_MAPS = [['training', '訓練場'], ...MAPS];
export const MODES = [['duel', '1v1 經典對決', '(BO3)'], ['duo', '2v2 組隊戰', '(BO3)'], ['ffa', '4 人大亂鬥', '(FFA)'], ['online', '線上對戰', '(1v1／4 人)'], ['train', '訓練場']];
export const DUMMIES = [['still', '站立'], ['walk', '走動'], ['jump', '跳躍'], ['fight', '還手']];
// 選角的職業篩選：每個角色屬於一類；新增角色時要補上
export const ROLES = [['all', '全部'], ['duel', '突破'], ['range', '遠程'], ['mage', '法術'], ['tank', '坦克']];
export const ROLE_OF = { nailong: 'tank', kangshen: 'range', jiyue: 'duel', niko: 'range', faker: 'mage', slash_fighter: 'duel', donk: 'duel', arcane_mage: 'mage', iron_warrior: 'tank', melody_support: 'mage', defense_dragon: 'tank', misumi_uika: 'mage', bin_toplaner: 'duel', hatsune_miku: 'range', lao_da: 'range', theshy_top: 'duel' };
// 選角的能力刻度（1～5）：距離、機動、爆發、好上手
export const TRAITS = ['距離', '機動', '爆發', '好上手'];
export const RATE = { nailong: [1, 3, 4, 5], kangshen: [5, 4, 5, 2], jiyue: [2, 4, 5, 2], niko: [4, 3, 4, 3], faker: [3, 5, 5, 4], slash_fighter: [3, 4, 5, 4], donk: [2, 5, 4, 4], arcane_mage: [4, 3, 5, 3], iron_warrior: [1, 3, 4, 4], melody_support: [4, 4, 3, 4], defense_dragon: [4, 2, 3, 4], misumi_uika: [3, 5, 5, 3], bin_toplaner: [1, 4, 4, 4], hatsune_miku: [4, 5, 4, 4], lao_da: [3, 4, 4, 3], theshy_top: [3, 5, 4, 2] };

// 操控表：[按鍵, 說明]，依目前角色顯示；第三欄是地圖 ID，那一列只在該地圖出現
export const MOVE_D = [['WASD', '移動'], ['滑鼠', '轉動視角']];
export const TAIL_D = [['F', '轉動石門（靠近時）', 'lotus'], ['F', '檢查 C4（A 點包區）', 'sand_citadel'], ['F', '引爆球果、摘蜜果、符文石打問號（靠近時）', 'emerald_rift'], ['升降台', '踩上舞台發光圓形升降台彈射高跳（冷卻 4 秒）', 'tokyo_dome_live'], ['V', '切換第一／第三人稱'], ['M', '下一首歌'], ['N', '上一首歌'], ['H', '顯示／隱藏碰撞箱'], ['Esc', '暫停']];
export const KEYS_DESKTOP = {
  nailong: [['左鍵、Shift', '大肚衝撞'], ['G、4', '滾石：砸中讓對手變慢、自己加速'], ['E、3', '大地震擊：身邊的人受傷並變慢'], ['右鍵', '泰山壓頂：往前飛撲重摔，途中打不斷'], ['空白鍵', '跳躍']],
  kangshen: [['左鍵', '大狙：點一下腰射，按住開鏡、放開射擊；手槍：連點'], ['右鍵、Shift', '側向瞬移'], ['1／2／Q', '換大狙、手槍（滾輪也可以）'], ['R', '手槍換彈'], ['4、G', '閃光彈'], ['E', '招牌手勢，下一發狙擊增傷'], ['空白鍵', '跳躍']],
  jiyue: [['左鍵', '近身出拳（按住連拳），遠距推出術式反轉・赫'], ['抓準時機', '節奏條走到金色區再按左鍵：黑閃，第三拳收尾打飛'], ['1', '術式反轉・赫：不論遠近直接推出'], ['2、右鍵、Shift', '無下限術式：瞬移，並展開 1 秒緩衝場'], ['3、G', '術式順轉・蒼：把附近的對手拉過去'], ['4、E', '無量空處 / 虛式・茈：減速後射出光束'], ['空白鍵', '跳躍，空中按住可緩降']],
  niko: [['左鍵', 'AK：按住連射；沙鷹：半自動點射，停步精準'], ['右鍵、Shift', '急停橫移，之後 0.8 秒精準'], ['E／1／2／Q', '切換 AK、沙鷹（滾輪也可以）'], ['R', '換彈'], ['空白鍵', '跳躍']],
  donk: [['左鍵', '狂風連射：按住掃射，邊跑邊打最準'], ['右鍵、Shift', '滑步拉槍：朝移動方向滑出，可同時開火'], ['E、3', '貼臉瞬閃：爆開後自己進入狂熱'], ['R', '換彈'], ['G、4', 'LAN 咆哮：嘲諷'], ['空白鍵', '跳躍']],
  faker: [['左鍵、1', '奧術脈衝：按住連發'], ['右鍵、Shift、2', '極限閃現：朝移動方向瞬移，0.3 秒無敵'], ['E、3', '禁軍之牆：先「噓」，再推出光牆'], ['G、4', '噓：嘲諷'], ['空白鍵', '跳躍']],
  slash_fighter: [['左鍵、1', '解：高速細斬，雙倍破壞掩體'], ['右鍵、Shift、2', '捌：瞬步貼臉自動觸發三連重斬'], ['E、3', '伏魔御廚子 / 竈・開：展開斬擊領域並補射火焰箭'], ['空白鍵', '跳躍']],
  iron_warrior: [['左鍵、1', '恩托浮打擊：第三下推出震波；全盛姿態時變成快速連斬'], ['按住右鍵、Shift', '開闢之路：舉盾正面減傷 68%，側面和背後擋不住'], ['放開', '衝撞：蓄越久撞越遠，可打斷詠唱與瞄準'], ['E、3', '全盛姿態 All Out：拖行摔飛對手，之後進入全盛姿態 6.5 秒'], ['空白鍵', '跳躍']],
  melody_support: [['左鍵、1', '忘情音波：強化版會炸開和弦震波'], ['右鍵、Shift、2', '巨星護盾：吸收傷害並加速；強化版回血、推開貼身的人'], ['E、3', '安可！《恭喜發財》：扇形音浪，命中後魅惑對手'], ['滿 2 層', '下一招自動變成強化版'], ['空白鍵', '跳躍']],
  defense_dragon: [['左鍵、1', '串流吐字：連射 3 發能量針，連續命中會越飛越快'], ['右鍵、Shift、2', '政策拒答盾：正面減傷 85%，同時用龍尾掃開身邊的人'], ['E、3', '額度已滿領域：讀條 0.9 秒後放出脈衝，沉默周圍對手 2 秒'], ['空白鍵', '跳躍；在空中按住會展翼滑翔']],
  arcane_mage: [['左鍵、1', '赤紅魔彈：弧線輕微追蹤，穿木門減傷至 65%'], ['右鍵、Shift、2', '撤步閃爍：短距瞬移並留下赤紅減速魔法陣'], ['E、3', '爆裂魔法 Explosion!!：詠唱 1.5 秒破掩體大爆發，隨後強制趴地硬直'], ['空白鍵', '跳躍']],
  misumi_uika: [['左鍵、1', '外圈掃弦：外圈甜區高傷、疊跑速並上夢塵'], ['右鍵、Shift、2', '小心初華路障：擋人擋彈；靠近自家路障自動蹲滑穿透加速'], ['E、3', '復仇滾木（cos 睦）：擊退破障、昏睡打醒爆發'], ['空白鍵', '跳躍']],
  bin_toplaner: [['左鍵、1', '路燈剪刀二刀流：破木箱／破盾穿透，第 3 下「咚！」爆發'], ['右鍵、Shift、2', '反擊風暴・跳斬：1.1 秒免疫遠程子彈，再按跳斬，結束暈眩 0.8 秒'], ['E、3', '太陽升起：突進旋風斬、0.6 秒日光致盲＋5 秒強化'], ['空白鍵', '跳躍']],
  hatsune_miku: [['左鍵、1', '甩蔥連射：中高速投擲旋轉大蔥（支援木門 65% 穿射）'], ['右鍵、Shift、2', '音階衝刺・高跳：高速衝刺留下音符殘影，1.5 秒內提升跳躍高度'], ['E、3', '超高速音浪：持續 1.6 秒前推貫穿音浪，多段傷害＋輕微擊退減速'], ['空白鍵', '跳躍']],
  lao_da: [['左鍵、1', '後仰跳投：跳起來投更快、傷害 +25%'], ['右鍵、Shift、2', '神肘開路：打斷讀條、擊退，再喝冰紅茶回 10 血並加速'], ['E、3', '曼巴灌籃：升空後用準星選落點，左鍵或 E 提早墜下'], ['空白鍵', '跳躍（比別人高）']],
  theshy_top: [['左鍵、1', '擲出長矛：中距離消耗，命中會減速'], ['右鍵、Shift、2', '暗裔利刃：用劍尖那一圈砸中才會擊飛並打斷讀條'], ['E、3', '天神下凡：重置利刃，5 秒內變大、吸血 35%'], ['朝敵人走', '移速 +15% 並吸血；往後逃會變慢'], ['空白鍵', '跳躍']],
};
export const MOVE_T = [['左側搖桿', '移動'], ['右側滑動', '轉動視角']];
export const TAIL_T = [['石門鈕', '轉動石門（靠近時出現）', 'lotus'], ['C4 鈕', '檢查 C4（靠近時出現）', 'sand_citadel'], ['互動鈕', '引爆球果、摘蜜果、符文石打問號（靠近時出現）', 'emerald_rift'], ['升降台', '踩上舞台發光圓形升降台彈射高跳（冷卻 4 秒）', 'tokyo_dome_live'], ['視角鈕', '切換第一／第三人稱']];
export const KEYS_TOUCH = {
  nailong: [['衝撞鈕', '大肚衝撞'], ['滾石鈕', '砸中讓對手變慢、自己加速'], ['震擊鈕', '身邊的人受傷並變慢'], ['壓頂鈕', '泰山壓頂：往前飛撲重摔'], ['跳躍鈕', '跳躍']],
  kangshen: [['攻擊鈕', '大狙：點一下腰射，按住開鏡、放開射擊；手槍：連點'], ['換槍鈕', '換大狙、手槍（打完自動換彈）'], ['閃光鈕', '閃光彈'], ['瞬移鈕', '側向瞬移'], ['手勢鈕', '招牌手勢，下一發狙擊增傷'], ['跳躍鈕', '跳躍']],
  jiyue: [['體術鈕', '近身出拳，遠距推出術式反轉・赫；剛收拳時再按是黑閃'], ['無下限鈕', '瞬移，並展開 1 秒緩衝場'], ['蒼鈕', '把附近的對手拉過去'], ['茈鈕', '減速後射出光束'], ['跳躍鈕', '跳躍，空中按住可緩降']],
  donk: [['連射鈕', '按住掃射，邊跑邊打最準（打完自動換彈）'], ['滑步鈕', '朝搖桿方向滑出，可同時開火'], ['瞬閃鈕', '丟出馬上就爆的閃光彈，自己進入狂熱'], ['咆哮鈕', '嘲諷'], ['跳躍鈕', '跳躍']],
  faker: [['脈衝鈕', '奧術脈衝：按住連發'], ['閃現鈕', '朝搖桿方向瞬移，0.3 秒無敵'], ['禁軍牆鈕', '先「噓」，再推出光牆'], ['噓鈕', '嘲諷'], ['跳躍鈕', '跳躍']],
  slash_fighter: [['解鈕', '高速斬擊波，雙倍破壞掩體'], ['捌鈕', '瞬步貼臉觸發三連重斬'], ['領域鈕', '展開伏魔御廚子並補射火焰箭'], ['跳躍鈕', '跳躍']],
  niko: [['攻擊鈕', 'AK：按住連射；沙鷹：點射（打完自動換彈）'], ['換槍鈕', '切換 AK、沙鷹'], ['急停鈕', '急停橫移，之後 0.8 秒精準'], ['跳躍鈕', '跳躍']],
  iron_warrior: [['打擊鈕', '恩托浮打擊，第三下推出震波；按住連續出招'], ['開闢鈕', '開闢之路：按住舉盾正面減傷；放開衝撞'], ['全盛鈕', '全盛姿態 All Out：拖行摔飛對手，之後 6.5 秒強化'], ['跳躍鈕', '跳躍']],
  melody_support: [['音波鈕', '忘情音波：按住連發；強化版會炸開和弦震波'], ['護盾鈕', '巨星護盾：吸收傷害並加速；強化版回血、推開貼身的人'], ['恭喜發財鈕', '扇形音浪，命中後魅惑對手'], ['按鈕發光', '已滿 2 層，下一招自動變成強化版'], ['跳躍鈕', '跳躍']],
  defense_dragon: [['吐字鈕', '串流吐字：按住連續射出能量針'], ['拒答盾鈕', '正面減傷 85%，同時用龍尾掃開身邊的人'], ['思考鈕', '讀條 0.9 秒後放出脈衝，沉默周圍對手 2 秒'], ['跳躍鈕', '跳躍；在空中按住會展翼滑翔']],
  arcane_mage: [['魔彈鈕', '赤紅魔彈：弧線輕微追蹤'], ['閃爍鈕', '撤步閃爍：瞬移並留下赤紅減速法陣'], ['爆裂鈕', '詠唱 1.5 秒引爆爆裂魔法破掩體，隨後魔力耗盡硬直'], ['跳躍鈕', '跳躍']],
  misumi_uika: [['掃弦鈕', '外圈掃弦：外圈甜區高傷、疊跑速並上夢塵'], ['路障鈕', '小心初華路障：擋人擋彈；靠近自家路障自動蹲滑穿透加速'], ['滾木鈕', '復仇滾木（cos 睦）：擊退破障、昏睡打醒爆發'], ['跳躍鈕', '跳躍']],
  bin_toplaner: [['二刀流鈕', '路燈剪刀交替揮斬，第 3 下「咚！」爆發'], ['開轉鈕', '反擊風暴：免疫正面／側面子彈，再按跳斬，結束暈眩'], ['太陽升起鈕', '突進旋風斬、致盲正面敵人並獲得 5 秒強化'], ['跳躍鈕', '跳躍']],
  hatsune_miku: [['甩蔥鈕', '連續投擲旋轉大蔥，累積 4 次命中觸發節奏加速'], ['音階衝鈕', '高速衝刺並短暫提升跳躍高度'], ['音浪鈕', '持續 1.6 秒釋放高頻電子音浪貫穿敵人'], ['跳躍鈕', '跳躍']],
  lao_da: [['跳投鈕', '朝準星投籃，跳起來投更快更痛'], ['肘擊鈕', '往前重肘、打斷讀條，再喝冰紅茶回血'], ['墜擊鈕', '升空後拖曳畫面選落點，再按一次提早墜下'], ['跳躍鈕', '跳躍（比別人高）']],
  theshy_top: [['擲矛鈕', '朝準星丟長矛，命中會減速'], ['重砸鈕', '往前突進砸巨劍，劍尖那一圈最痛'], ['下凡鈕', '重置重砸並強化 5 秒'], ['搖桿朝敵人推', '加速並吸血；往後逃會變慢'], ['跳躍鈕', '跳躍']],
};

export const DIFFS = [['easy', '簡單'], ['normal', '普通'], ['hard', '困難'], ['shura', '修羅']];
export const STORE = 'lotus-duel.v1';
