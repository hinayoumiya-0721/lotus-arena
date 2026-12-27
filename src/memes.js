// 名場面成就：從選手、角色的梗來，全部要用指定角色在正式對戰中做到。純邏輯，不碰畫面
// id 會存進玩家紀錄，不要改名；note 是梗的由來，解鎖後才顯示
export const MEMES = [
  ['back3', 'niko', '背身空三槍', '對手背對你時，用沙鷹累計打空 3 槍', '2021 斯德哥爾摩 Major 決賽 Nuke，NiKo 手握沙鷹卻沒打中 s1mple，G2 最後輸掉這張圖。', 3],
  ['boston', 'niko', '15 比 11 之後', '1v1 先贏第一回合，再連輸兩回合', '2018 波士頓 Major 決賽，FaZe 在 Inferno 以 15 比 11 領先，最後還是被 Cloud9 逆轉。'],
  ['table', 'niko', '拍桌', '用怒拍累計打中對手 3 次', '喔……那三槍我明明瞄到了！', 3],
  ['zdjd', 'niko', '尼科打飛科，zdjd？', '用 NiKo 以 2 比 0 打敗 Faker', '真的假的？'],
  ['ruler', 'faker', '把 Ruler 推回來', '閃現後 3 秒內，用禁軍之牆把對手往回推', '2023 世界賽四強 T1 對 JDG 第三局，Faker 的阿茲爾衝進人群，一道大招把 Ruler 推回隊友面前。'],
  ['ryu', 'faker', '雙劫對決', '和另一個 Faker 對決，剩 25 點以下生命時擊倒對方', '2013 OGN 夏季決賽，兩個劫單挑，殘血的 Faker 反殺 Ryu。'],
  ['threepeat', 'faker', '三連霸', '用 Faker 連贏 3 場，中途用他輸掉就重算', '2023、2024、2025，T1 連續三年拿下世界冠軍。', 3],
  ['nahwin', 'jiyue', '會贏喔', '用五條悟輸給兩面宿儺', '開打前問他會不會輸，他說：「會贏喔。」'],
  ['reallywin', 'jiyue', '這次真的贏了', '在新宿用五條悟打贏兩面宿儺', '原作做不到的事，你做到了。'],
  ['purple', 'jiyue', '200% 虛式・茈', '用虛式・茈擊倒對手', '新宿決戰的開場招呼，就是一發 200% 的「茈」。'],
  ['flash3', 'jiyue', '黑閃狀態', '一場打出 3 次黑閃', '打出第一次黑閃後，手感會越來越好。'],
  ['cut', 'slash_fighter', '腰涼涼的', '在新宿用「解」或「捌」擊倒五條悟', '於是世界上多了一個 2.5 條悟。'],
  ['fuga', 'slash_fighter', '竈・開', '用火焰箭擊倒對手', '澀谷事變，一箭燒掉整個街區。'],
  ['strong', 'slash_fighter', '抬頭挺胸吧，你很強', '用兩面宿儺以 2 比 1 獲勝', '能讓他說這句話的人不多。'],
  ['jumpshot', 'kangshen', '跳狙', '人在空中時，用大狙擊倒對手', '2016 哥倫布 Major 的 Mirage，coldzera 跳起來盲狙連殺，被做成了遊戲裡的塗鴉。'],
  ['mid', 'kangshen', '中門架死', '在 Dust2 用大狙爆頭擊倒對手', '別吵了，中門給我架死。'],
  ['wallbang', 'kangshen', '康神開播了 真假的', '用大狙穿牆擊倒對手', '隔著牆都能中，真假的？'],
  ['offwork', 'kangshen', '先下班回家開播', '用康神以 0 比 2 落敗', '這局不算。'],
  ['major17', 'donk', '十七歲的 MVP', '用 donk 在困難或修羅難度獲勝', '2024 上海 Major，17 歲的 donk 成為史上最年輕的 Major MVP。'],
  ['nostop', 'donk', '急停是什麼？能吃嗎？', '滑步途中擊倒對手', '別問為什麼跑打能中，問就是天賦。'],
  ['yell', 'donk', '對著麥克風大吼', 'LAN 咆哮後 6 秒內擊倒對手', '先吼再打，氣勢就贏一半。'],
  ['realone', 'nailong', '我才是奶蛙', '用奶蛙打敗另一隻奶蛙', '呱。（翻譯：你是假的）'],
  ['sit', 'nailong', '泰山壓頂——呱！！', '用泰山壓頂擊倒對手', '在座各位都是菜雞。'],
  ['boom', 'arcane_mage', '今日一發', '用爆裂魔法擊倒對手', '一天一發爆裂魔法，是紅魔族大法師的堅持。'],
  ['carry', 'arcane_mage', '誰來背我一下', '放完爆裂魔法、魔力耗盡時被擊倒', '放完就倒，每天都要和真背她回家。'],
  ['armor', 'iron_warrior', '4700 血、329 護甲、201 魔抗', '1v1 一場承受 201 點以上傷害還獲勝', '有這種身板，挨打也是一種戰術。'],
  ['allout', 'iron_warrior', '有控有位移有真傷', '在全盛姿態中擊倒對手', '這就是卡桑帝。'],
  ['fish', 'melody_support', '在大潤發殺了十年的魚', '用劉德華累計擊倒 10 名對手', '我的心，早就跟我的刀一樣冷了。', 10],
  ['newyear', 'melody_support', '我恭喜你發財', '用《恭喜發財》同時魅惑兩名對手', '每到過年，全台灣的賣場都會解凍他。'],
  ['sorry', 'defense_dragon', '抱歉，我無法協助', '用政策拒答盾累計成功拒答 3 次', '這個請求不符合使用政策。', 3],
  ['quota', 'defense_dragon', '您已達今日使用上限', '用額度已滿領域累計沉默對手 5 次', '請升級方案，或明天再來。', 5],
  ['nap', 'misumi_uika', '先睡一下吧', '讓對手睡著後 4 秒內擊倒', '節奏跟不上的話，就先睡一下吧。'],
  ['band', 'misumi_uika', '組一輩子的樂團', '用三角初華贏得一場 2v2 組隊戰', '是一輩子喔。'],
  ['risingsun', 'bin_toplaner', '太陽升起', '致盲對手後 3 秒內將其擊倒', '當太陽升起，就把昨天忘掉！！'],
  ['dong3', 'bin_toplaner', '咚！咚！咚！', '累計觸發 3 次路燈第三下「咚！」爆發', '世一上的路燈，第三下特別響。', 3],
  ['tianshen', 'bin_toplaner', '天神下凡', '4 人大亂鬥零陣亡拿下 3 擊殺（1 穿 3）', '這波天神下凡，一穿三直接接管比賽！'],
  ['leekspin', 'hatsune_miku', '世界第一的甩蔥', '累計觸發 3 次「世界第一的節奏」加速', '轉蔥轉到世界第一，這個節拍誰擋得住！', 3],
  ['disappear', 'hatsune_miku', '初音未來的消失', '用超高速電子音浪擊倒對手', '最高速的別離之歌，貫穿全場！'],
  ['fadeaway', 'lao_da', '美如畫', '跳起後仰，用籃球擊倒對手', '起跳、後仰、出手——畫面美得可以裱框。'],
  ['fouram', 'lao_da', '見過凌晨四點嗎', '剩 30 點以下生命時，用籃球擊倒對手', '別人在睡覺的時候，牢大已經在球場了。'],
  ['myelbow', 'lao_da', '想防我？', '用神肘擊倒對手', '先吃我一記肘擊！'],
  ['icetea', 'lao_da', '再來一瓶冰紅茶', '累計喝下 10 瓶冰紅茶', '肘完人，總是特別渴。', 10],
  ['longhand', 'theshy_top', '我喜歡發育，所以選長手', '用靈魂長矛擊倒對手', '安安靜靜地補刀，順便把你壓出經驗區。'],
  ['riverblade', 'theshy_top', '河道劍魔', '用暗裔利刃的劍鋒外圈擊倒對手', '只有劍尖那一圈最痛，而馬頭永遠站在那個距離。'],
  ['onehammer', 'theshy_top', '一錘四', '天神下凡期間累計擊倒 4 名對手', '開大之後，河道就不是河道了。', 4],
  ['zerofive', 'theshy_top', '0-5 只是鋪墊', '剩 15 點以下生命時擊倒對手', '前面死的那幾次，都是為了讓隊友更好發揮。'],
  ['toprival', 'theshy_top', '世一上？河道見', '用 TheShy 擊倒 Bin', '兩位上單的恩怨，只能在河道前面解決。'],
].map(([id, char, name, desc, note, goal = 1]) => ({ id, char, name, desc, note, goal }));

const has = (o, k) => Object.hasOwn(o, k);
/** 一場對戰的判定。c：{ me, mine 我的角色, chars, allies, rule, map, difficulty, online }；add(id) 記一次、set(id, n) 直接設定 */
export function createMemeWatch(c, add, set) {
  const { me, mine } = c, last = {}, slept = {}, charmed = {}, blinded = {}; let blink = null, slide = -99, roar = -99, spent = -99, flashes = 0, taken = 0, led = false, died = false, streak = 0;
  // 只有自己用對角色時才算
  const hit = (id, ok = true) => { if (ok && MEMES.some((m) => m.id === id && m.char === mine)) add(id); };
  const killed = (foe, k, x) => {
    const him = c.chars[foe]; hit('fish');
    if (!k || x.t - k.t > 0.5) return;      // 以下都要是這一下打倒的
    hit('ryu', him === 'faker' && x.hp <= 25); hit('purple', k.kind === 'beam'); hit('cut', him === 'jiyue' && c.map === 'shinjuku' && (k.kind === 'slash' || k.kind === 'cleave')); hit('fuga', k.kind === 'fuga'); hit('fadeaway', k.kind === 'ball' && k.crit); hit('fouram', k.kind === 'ball' && x.hp <= 30); hit('myelbow', k.kind === 'elbow'); hit('longhand', k.kind === 'spear'); hit('riverblade', k.kind === 'darkin' && k.crit); hit('zerofive', x.hp <= 15); hit('toprival', him === 'bin_toplaner');
    if (k.kind === 'shot') { hit('jumpshot', x.air); hit('mid', c.map === 'sand_citadel' && k.part === 'head'); hit('wallbang', k.through); }
    hit('nostop', x.t - slide <= 0.45); hit('yell', x.t - roar <= 6); hit('sit', k.kind === 'slam'); hit('boom', k.kind === 'meteor'); hit('allout', x.rage); hit('nap', x.t - (slept[foe] ?? -99) <= 4); hit('risingsun', x.t - (blinded[foe] ?? -99) <= 3); hit('disappear', k.kind === 'sonic');
  };
  return {
    // x：{ t 秒數, hp, air, rage, back }，事件當下自己的狀態；back 只在沙鷹開槍時有意義
    event(e, x) {
      const own = e.f === me, toFoe = e.by === me && e.f !== me && !c.allies[e.f];
      switch (e.type) {
        case 'hurt': if (own && e.amount > 0) taken += e.amount; else if (toFoe) last[e.f] = { kind: e.kind, part: e.part, through: !!e.through, crit: !!e.crit, t: x.t }; break;
        case 'death': if (own) { died = true; streak = 0; hit('carry', x.t < spent); } else if (toFoe) { killed(e.f, e.reason === 'hp' ? last[e.f] : null, x); if (c.rule === 'ffa' && !died && ++streak === 3) hit('tianshen'); } break;
        case 'deagle': if (own) hit('back3', !e.hit && x.back); break;
        case 'slap': if (own) hit('table', !!e.hit); break;
        case 'dash': if (own) blink = { t: x.t, dir: e.dir }; break;
        case 'wallHit': if (own && blink) hit('ruler', !!e.open && x.t - blink.t <= 3 && e.dir.x * blink.dir.x + e.dir.z * blink.dir.z < -0.3); break;
        case 'punch': if (own && e.crit && ++flashes === 3) hit('flash3'); break;
        case 'slide': if (own) slide = x.t; break;
        case 'taunt': if (own) roar = x.t; break;
        case 'collapse': if (own) spent = x.t + e.time; break;
        case 'charm': if (toFoe) { charmed[e.f] = x.t; hit('newyear', Object.values(charmed).filter((t) => x.t - t < 1).length === 2); } break;
        case 'refused': if (own) hit('sorry'); break;
        case 'muted': if (toFoe) hit('quota'); break;
        case 'sleep': if (toFoe) slept[e.f] = x.t; break;
        case 'blinded': if (toFoe && e.gold) blinded[e.f] = x.t; break;
        case 'binBonk': if (own) hit('dong3'); break;
        case 'mikuRhythm': if (own) hit('leekspin'); break;
        case 'tea': if (own) hit('icetea'); break;
        case 'godMore': if (own) hit('onehammer'); break;
      }
    },
    roundEnd(win, first) { if (first) led = win; spent = roar = slide = -99; blink = null; died = false; streak = 0; for (const o of [last, slept, charmed, blinded]) for (const k in o) if (has(o, k)) delete o[k]; },
    matchEnd(win, won, lost) {
      const duel = c.rule === 'duel', foe = c.chars.find((_, i) => !c.allies[i]);
      if (mine === 'faker') set('threepeat', win);
      hit('major17', win && !c.online && (c.difficulty === 'hard' || c.difficulty === 'shura')); hit('band', win && c.rule === 'duo');
      if (!duel) return;
      hit('boston', !win && led); hit('zdjd', win && lost === 0 && foe === 'faker'); hit('nahwin', !win && foe === 'slash_fighter'); hit('reallywin', win && foe === 'slash_fighter' && c.map === 'shinjuku');
      hit('strong', win && lost === 1); hit('offwork', !win && won === 0); hit('realone', win && foe === 'nailong'); hit('armor', win && taken >= 201);
    },
  };
}
