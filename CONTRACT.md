# 模組介面約定（平行開發用）

每個檔案只有一個負責人；不要改別人的檔案。需要改介面時回報，不要自行更動。

## 座標與方向
- 遊戲：three.js 0.188，Y 向上，公尺。`yaw`：前方 = (sin yaw, 0, cos yaw)，因此 `model.rotation.y = yaw`。`pitch` 正值向上。
- Blender：Z 向上，角色面向 -Y、角色左側 +X → 匯出後面向 +Z。three (x,y,z) = blender (x, z, -y)。
- Blender 執行檔：`/c/Program Files/Blender Foundation/Blender 5.3/blender.exe -b -P 腳本.py -- <預覽目錄>`；共用工具 `blender/rigkit.py`。
- 腳本、程式註解與介面文字使用繁體中文；識別字用英文。

## 地圖 `src/layout.json`（由 `tools/layout.mjs` 產生）
`boxes[{kind,x,y,z,sx,sy,sz}]` 為中心與全尺寸的軸對齊方塊；`cylinders[{kind,x,z,y0,y1,r}]`；
`doors[{id,x,y,z,r,t,floorY}]` 圓盤石門：角度 0 時圓盤面位於 x=0 牆面內（法線 ±X），繞過圓心的垂直軸旋轉，圓盤低於 floorY 的部分切掉。

## 模型
### assets/nailong.glb（高 2.0 m）
網格 `Body`、`Face`；動畫 idle walk jump charge bump slam_up slam_fall slam_land hit win lose
### assets/kangshen.glb（高 1.78 m）
- 同一骨架的四個蒙皮網格：`K_Body`（軀幹、頸、腿、鞋）、`K_Head`（頭、髮、眼鏡、頸掛耳機）、`K_Arms`（袖、手臂、手套、手指）、`K_Gun`（大狙）
- 骨頭：root hips spine chest neck head clavicle_L/R upperarm_L/R forearm_L/R hand_L/R、手指、thigh_L/R shin_L/R foot_L/R、`weapon`（chest 的子骨）、`muzzle`（weapon 的子骨，根部在槍口）、`eye`（head 的子骨，根部在第一人稱相機位置）
- 第三人稱動畫：idle(循環) run(循環，前跑) jump(循環，空中) aim(循環，抵肩瞄準) shoot(0.45s 後座) dash(0.3s) gesture(1.1s 招牌手勢) hit(0.4s) win(循環，做招牌手勢) lose(1.3s 倒地)
- 第一人稱動畫（只看 K_Arms、K_Gun；相機固定在 rest 的 eye 位置朝正前方）：fp_idle(循環) fp_run(循環) fp_aim(循環，槍移到畫面中央) fp_shoot(0.45s) fp_dash(0.3s) fp_gesture(1.1s，招牌手勢在畫面中央清楚可見)
### assets/arena.glb
- 節點 `Arena`（可多個網格，靜態）、`Door_0`、`Door_1`（原點在圓心，旋轉軸為 three 的 Y 軸）、`Scenery`（場外遠景，不投影）

## 特效 `src/fx.js`、音效 `src/audio.js`
```js
createFX(scene) -> fx
fx.update(dt, camera)
fx.shake(amount)            // 累加震動；fx.shakeOffset: Vector3、fx.shakeRoll 每幀更新，由相機端套用
fx.dust(pos, {count, radius, up, color}) ; fx.hitSpark(pos, power0to1)
fx.shockwave(pos, radius)   // 地面擴散環 + 塵土 + 碎石
fx.muzzle(pos, dir, buffed) ; fx.tracer(from, to, buffed) ; fx.impact(pos, normal)
fx.makeLaser() -> { set(visible, from, to, charge0to1), dispose() }   // 紅色瞄準雷射，含終點光點
fx.afterimage(root, {color, life, count})  // 對含 SkinnedMesh 的 Object3D 留下殘影
fx.speedlines(pos, dir)     ; fx.gestureFlash(pos, camera)  // 招牌手勢閃光
fx.aura(object3D) -> { set(on), dispose() } // 增傷狀態光環
fx.abyss(pos)               // 掉下深淵的雲霧噴發
createAudio() -> audio
audio.unlock() ; audio.setVolume(0..1) ; audio.setListener(pos, yaw)
audio.play(name, {pos, gain, rate}) ; audio.loop(name, {pos, gain}) -> { set({gain, rate, pos}), stop(fade) }
audio.music('menu'|'battle'|'off')
```
音效名：step_n step_k jump land charge belly_hit slam_up slam_land scope laser_charge(loop) shot shot_buffed bolt dash gesture hit_n hit_k door(3.2s) ui_hover ui_click count go win lose fall low_hp。全部 WebAudio 即時合成，不載外部檔。

## 介面 `src/ui.js`、`src/style.css`、輸入 `src/input.js`
```js
createUI(rootEl, handlers) -> ui
handlers: { onHover(char), onStart({char, difficulty}), onRestart(), onMenu(), onResume(), onSettings({sens, volume, quality}), onSound(name) }
char: 'nailong' | 'kangshen' ; difficulty: 'easy' | 'normal' | 'hard' ; quality: 'high' | 'low'
ui.settings                       // 目前設定（localStorage 失敗時要能正常運作）
ui.setLoading(progress0to1, text) ; ui.showSelect(char) ; ui.showHUD(char) ; ui.showPause(bool) ; ui.showEnd({win, reason:'hp'|'fall', char, time})
ui.updateHUD({ me, foe, view:'fp'|'tp', time })
  // me/foe: { id, hp, maxHp, cd:{primary,secondary,e}, cdMax:{primary,secondary,e}, charge:0..1, scoped:bool, buffed:bool }；cd 為剩餘秒數
ui.setPrompt(text|null) ; ui.countdown(n|'GO'|null) ; ui.toast(text)
ui.damageTaken({angle, amount})   // angle：來源相對視線的方位（0=正前，順時針為正，弧度）
ui.hitMarker({amount, big}) ; ui.setScope(on, charge)
createInput(canvas, ui, touchRootEl) -> input
input.poll() -> { moveX(-1..1 右正), moveY(-1..1 前正), lookX, lookY(弧度，右/上為正), primary(按住), primaryPressed, primaryReleased,
                  secondaryPressed, shiftPressed, jump(按住), ePressed, fPressed, vPressed, escPressed }
input.setCharacter(char) ; input.setActive(bool) ; input.lock() ; input.unlock() ; input.isTouch ; input.onLockLost = fn
```
