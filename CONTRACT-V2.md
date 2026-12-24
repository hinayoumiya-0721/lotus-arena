# 擴充版介面約定（五角色、兩地圖）

> 2026-12-24 新增 `faker`，其規則、事件與檔案見 `HANDOFF.md` 最上面一節；模型沿用同一套骨架與動畫命名，網格前綴 `F_`。

> 2026-12-24 `createMatch(layout, ids, training)` 第三參數 `{ noCd }` 為訓練場規則，多出事件 `ko`、`respawn`；不傳就和以前完全相同。

先讀 `CONTRACT.md`（座標、骨架、既有介面），本檔只列新增與變更。每個檔案只有一位負責人，**不要改別人的檔案**；介面不合用就在回報裡說。
同人作品。不要下載外部模型、貼圖。介面、註解用繁體中文。

## 護欄
- 不得改動奶蛙、康神的模型動畫與蓮華古城的外觀。備份在 `backup-20261224-3/`。
- 風格化低多邊形。每個 Blender 資產「修模＋檢查」最多 2 輪，看過預覽、確認沒有破面和穿模就停。
- 體積：jiyue.glb、niko.glb 各 ≤ 1.3 MB，shinjuku.glb ≤ 2 MB。貼圖盡量用頂點色，必要的貼圖 ≤ 512px。
- 暫存與預覽圖放專案外的暫存資料夾。
- 瀏覽器：伺服器已在 http://localhost:4780（專案根目錄靜態檔）。自己開新分頁、只關自己的分頁，不要停伺服器。測試打包輸出用 `--out=dev-<名字>.html`，完成後刪掉自己的。

## 負責人
| 檔案 | 負責 |
|---|---|
| blender/jiyue.py、assets/jiyue.* | jiyue |
| blender/niko.py、assets/niko.* | niko |
| tools/layout-shinjuku.mjs、src/layout-shinjuku.json、blender/shinjuku.py、assets/shinjuku.*、src/stage-shinjuku.js | map |
| src/audio.js、src/fx.js | av |
| src/ui.js、src/style.css、src/input.js、tools/ui-demo.html | ui |
| src/ai.js、src/nav.js、tools/ai-sim.mjs | ai |
| src/sim.js、src/world.js、src/main.js、src/actor.js、src/minimap.js、src/stage.js、tools/build.mjs、tools/combat-test.mjs、tools/debug-helpers.js | 主控 |

## 識別字
角色 `nailong` `kangshen` `jiyue` `niko`（顯示：奶蛙、康神、眼罩老師、NiKo）；地圖 `lotus`（蓮華古城）`shinjuku`（新宿）。任意組合，含內戰。

## 角色模型共通
骨架名稱與 kangshen 相同（root hips spine chest neck head clavicle/upperarm/forearm/hand_L/R、手指、thigh/shin/foot_L/R、`eye`），`eye` 根部＝第一人稱相機位置（頭骨子骨）。面向 Blender -Y。腳底 z=0。
第一人稱畫面只顯示手臂與武器網格，相機在 rest 的 eye 位置朝正前方、垂直視角約 60 度，手必須在畫面下半部清楚可見，不可擋住準星。
每個動畫一個 action；表列秒數必須一致。`idle/run/jump` 等會用上下半身分層混合（下半身＝hips、腿；上半身＝spine 以上），所以上半身動作不要靠移動 hips 完成。

### assets/jiyue.glb（原創角色「眼罩老師」，高 1.82 m；eye 高 1.68）
定位：操縱引力與斥力的格鬥家，不是法師。**沒有火、法杖、斗篷、咒文**。外型為本專案自行設計，不得像任何現有動漫角色：不要白或銀色頭髮、豎髮、蒙住雙眼的布、深藍黑高領制服、發光藍眼、交叉手指手勢。
成年男性，精實格鬥體格；墨綠黑色頭髮往後梳成短髻、兩側推短；左眼單眼銅製月牙眼罩＋細皮繩，右眼琥珀色、大小自然；象牙白無領短版練功外套（斜襟、朱紅滾邊、捲袖到手肘），前臂纏深灰繃帶、指節有銅色護片，朱紅腰帶，炭灰寬褲收腳，深棕軟底短靴。
網格：`J_Body` `J_Head` `J_Arms` `J_Mark`（繃帶與指節上的幾何發光線條，青綠自發光；施放大招與勝利時由程式顯示）。額外骨 `palm`（hand_R 子骨，右掌心前方）、`sign`（chest 子骨，胸前雙掌之間）。
第三人稱：`idle`(循環，身體挺直、雙臂垂於腹前、雙手交疊輕握手腕) `run`(循環 0.8) `jump`(循環) `cast`(0.45，右掌直推，0.14 秒到位) `punch`(0.4，右直拳，0.03 秒內到位) `punch2`(0.4，左拳) `well`(0.5，左手張開後往回收握成拳) `dash`(0.25) `tide`(1.7：0–0.4 雙掌往兩側撐開，0.45 震開；0.7–1.05 雙掌在胸前上下相對壓縮；1.15 右掌單手前推；之後收手) `hit`(0.4) `win`(循環，同待機站姿、微微抬頭) `lose`(1.3)
第一人稱：`fp_idle fp_run fp_cast fp_punch fp_punch2 fp_well fp_dash fp_tide`（秒數同上）

### assets/niko.glb（高 1.83 m；eye 高 1.68）
網格：`N_Body` `N_Head` `N_Arms` `N_AK` `N_Deagle`。骨 `weapon`（chest 子骨，AK）`muzzle`（weapon 子骨，AK 槍口）`weaponD`（hand_R 子骨，沙鷹）`muzzleD`（weaponD 子骨，沙鷹槍口）。
第三人稱：`select`(循環，招牌站姿：挺直、雙臂垂於腹前、一手輕握另一手腕；程式會隱藏槍) `win`(循環，同上) `idle`(循環，雙手持 AK 抵肩架點) `run`(循環) `jump`(循環) `shoot`(0.18，小後座) `reload`(2.0) `dash`(0.25，壓低側移、槍保持架點) `deagle`(0.9：0–0.3 右手抽出沙鷹平舉，0.32 開火上揚，之後收回) `slap`(0.5：0.12 時雙掌向前怒拍空氣) `hit`(0.4) `lose`(1.3)
第一人稱：`fp_idle` `fp_run` `fp_shoot`(0.18) `fp_reload`(2.0) `fp_dash`(0.25) `fp_deagle`(0.9) `fp_slap`(0.5)

## 地圖 新宿
`src/layout-shinjuku.json` 格式同 layout.json；`doors: []`；`bounds` 44×30（minX -22…maxX 22、minZ -15…maxZ 15），點對稱求公平（可破壞物也要對稱）；`killY: -14`；`spawns`、`perches`（好的狙擊點 6 個左右）比照原檔。
- 地板要比 bounds 每邊多延伸 10 m（kind `floor`，頂面 y=0），四周有封閉的隱形氣牆方塊 kind `veil`（內側面貼齊 bounds，高 0～14 m），所以不可能掉出去。
- 階梯每階 ≤ 0.3 m（角色可直接走上 0.46 m），斜坡用密集小階近似。角色跳躍高度約 1.35～1.6 m。
- 中央 12×10 m 以上保持開闊。兩側各一座低樓平台（1.5～1.8 m，可走階梯上去）、塌陷天橋（斜坡走上去，橋面 2.4～2.8 m，橋下可通行，有橋柱）、翻倒車輛、混凝土掩體、護欄。
- 可破壞掩體 4 個：方塊加 `"brk": 0..3`（同一物件的多個方塊用同一編號），kind `breakable`。碎掉後該編號所有方塊失效。
- 碰撞一律軸對齊方塊與圓柱（kind 自訂：car、concrete、bridge、pillar、platform、stair、low、rail、lamp…）；歪斜的外觀模型要貼合碰撞，擋不住子彈的裝飾必須很細或在場外。
- 走道寬至少 1.3 m，兩個出生點要能走到所有平台。
`assets/shinjuku.glb`：節點 `Arena`（靜態）、`Break_0..3`（完整掩體，各自獨立節點）、`Rubble_0..3`（碎裂後的低矮碎塊 ≤ 0.12 m 高、無碰撞，預設顯示與否由程式控制）、`Scenery`（場外：破損摩天樓群、蠶繭形大樓輪廓、招牌；不投影）。
`src/stage-shinjuku.js`：`export function createShinjukuStage(gltf, layout)`，回傳與 `src/stage.js` 的 createStage 相同介面 `{ scene, sun, sunDir, doors: [], setQuality(high), update(dt, world, camera) }`，另有 `setBroken(id, bool)`、`dispose()`。黃昏灰橘天空與陰雲、飄灰與餘燼、閃爍招牌、暗紫半透明「結界」（在 bounds 四周往上收成穹頂狀，內外都看得到淡淡流動紋路；不能暗到看不清對手）。平均亮度與對比要讓角色清楚可辨。

## 模擬狀態（主控實作；動畫、AI、介面、特效依此）
每位角色 `f`：既有欄位外新增 `shield`(剩餘秒)、`slow`(被減速剩餘秒)、`steady`(急停精準剩餘秒)、`still`(靜止秒數)；`weapon`：康神 `'sniper'|'pistol'`、NiKo `'ak'`、其他 null；`ammo` `reload` 康神手槍與 NiKo AK 共用。`match.orbs = [{id, owner, pos, vel}]`（流火）。
- 眼罩老師：左鍵「流火」cd.primary 1.3，飛行球（34 m/s）；右鍵／Shift「鏡步」閃現 state `dash` ＋ `shield` 1.0 s（擋所有傷害），cd.secondary 5.5；E 「星潮」state `tide`（1.7 s：0.45 展開星潮、12 m 內對手減速 2 s；1.15 射出「月貫」光束），cd.e 22。空中按住跳可緩降。
- NiKo：左鍵 AK（按住連發，每 0.12 s；30 發、換彈 2.0 s，R）；靜止 0.15 s 以上或 `steady>0`，且距上一發 ≥0.32 s 的那一發＝精準：零散布、暴擊；右鍵／Shift 急停橫移 state `dash` 0.16 s，結束後 `steady` 0.8 s，cd.secondary 2.6；E state `deagle`（0.9 s，0.32 開火），cd.e 12；沙鷹沒打中且對手 3.4 m 內 → state `slap`（0.5 s，0.12 震開）。
事件（新增）：`cast{pos,dir}` `orbHit{pos,n?}` `shield{on}` `blocked{kind,pos}` `tide{pos,radius}` `tideHit{time}`(f=被減速者) `beam{from,to,dir,hit}` `ak{from,to,dir,hit,part,crit,wall}` `strafe` `steady` `deagleDraw` `deagle{…同 ak}` `slap{pos,hit}` `break{id,pos,size}`。`hurt.kind` 新增 `orb beam ak deagle slap`，`hurt.crit`。

## 特效 `src/fx.js` 新增
```js
fx.makeOrb() -> { set(visible, pos), dispose() }        // 流火：琥珀橙色彗星狀火球＋火花尾跡，同時最多 4 顆
fx.orbCast(pos, dir) ; fx.orbBurst(pos, normal?)
fx.makeShield() -> { set(on, pos, scale=1, fp=false), dispose() } // 多片六角鏡面拼成的青綠半透明護罩，pos＝身體中心，半徑約 1.25 m；fp=true 時相機在球內，要很淡不擋視線；開關有漸變；最多 2 個
fx.shieldBlock(pos, dir)                                // 被格擋時的漣漪火花
fx.tide(pos, radius, time)                              // 星潮：銀青色潮汐光環一圈圈由地面往外湧、水面般波紋與上飄光點（不是星空半球），time 秒後消散；不可讓畫面看不到對手
fx.moonBeam(from, to)                                   // 月貫：銀白核心、青色外緣的粗光束，沿途新月形碎片，約 0.6 s 消散
fx.slap(pos, dir) ; fx.steady(pos)                      // 怒拍震波；急停時腳邊小揚塵與白色弧光
fx.shatter(pos, size)                                   // 混凝土碎裂：碎石＋塵土；size {x,y,z}
```
## 音效音樂 `src/audio.js` 新增
音效名：orb_cast orb_hit blink shield_on shield_block tide beam ak ak_crit ak_reload(2.0 s) strafe deagle slap shatter。
`audio.music('shinjuku')`：新宿戰鬥曲。`audio.setCustomMusic(blobOrNull)`：新宿改播使用者自己選的音檔（循環、跟著音量），null 回到內建曲；要在 file:// 下能用。

## 介面 `src/ui.js` 新增與變更
```js
handlers: { onSelect({char, foe, map, side}), onStart({char, foe, map, difficulty}), onRestart, onMenu, onResume, onSettings, onSound, onMusicFile(blob|null) }   // onSelect 取代 onHover
ui.showSelect({char, foe, map}) ; ui.showHUD(char, foe) ; ui.showEnd({win, reason, char, foe, time})   // reason 'hp'|'fall'
ui.updateHUD({ me, foe, view, time })   // me/foe 另有 shield slow steady（秒）、maxShield 等同上；ammo mag reload reloadMax weapon
ui.hitMarker({amount, big, part, crit})
```

## 眼罩老師改版（以本節為準，取代上文流火／鏡步／星潮／月貫的外觀）
**嚴禁火焰、火花、火球、燃燒、煙、魔法陣、星空。** 視覺語言＝空間扭曲與精準幾何：細線多面體、等高線、網格被擠壓、同心多邊形、折射感邊緣。自訂配色：拉力＝墨青綠、推力＝銅金到白、坍縮＝黑白反差加青綠與銅金錯位邊。不要用藍／紅／紫三色組。
技能名：左鍵近身「體術」、左鍵遠距「斥力衝擊」、右鍵／Shift「緩衝閃現」、G「引力點」、E「資訊過載・坍縮波」；被動「逆流自癒」；拳擊時機正確「臨界重擊」。
模擬：f.cd.g；match.wells=[{id,owner,t,pos}]；事件 punch{pos,crit,side} well{id,pos,radius,time} wellEnd{id,pos,hit} heal{amount}；hurt.kind 另有 punch well。臨界重擊：上一拳後 0.42–0.55 秒內再按左鍵，傷害 ×2.2 並回血 4。
特效：makeOrb＝斥力衝擊波（往前飛的彎曲壓力面：3 層銅金到白的同心六角環加中央折射鼓面，set(visible,pos,dir)，不是球）；orbCast／orbBurst＝多邊形壓力環與被推開的塵土；makeShield＝六角緩衝場，子彈停滯的漣漪；tide＝白底細線等高線與數字刻度般的網格往外擴張再向內收；moonBeam＝坍縮波（黑色核心、白色細邊、青綠與銅金錯位稜線的多角柱光束）；新增 fx.makeWell()->{set(visible,pos,k01),dispose()}（墨青綠多面體線框向內旋轉收縮、周圍線條被吸入，最多 2 個）、fx.wellBurst(pos)、fx.critHit(pos,dir)（白與銅金的碎裂平面稜角，不是黑紅閃電）、fx.heal(pos)（青綠細環上升）。
音效：orb_cast／orb_hit 改為低頻氣壓推擠聲（無火聲）；新增 punch crit_punch well well_end heal。


## 賽制與線上（2026-12-24）
- `createMatch(layout, ids, training, ffa)`：`fighters` 可超過兩人；`resetRound()` 還原整個回合。角色新增 `dealt／kills／lives／respawnT／safe`。
- 事件 `hurt／blocked／evaded／blinded／tideHit／death` 帶 `by`（來源角色編號，-1 為無），`bellyHit` 帶 `on`。
- 線上訊息 `t`：大廳 hi、pick、map、ready、go、loaded、start、again、lobby；對戰 i（輸入）、s（快照）、e（事件）、ph（階段）；連線 p、q、bye、full。收到的內容一律先驗證再使用。
