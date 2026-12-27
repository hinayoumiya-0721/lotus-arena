# 次元決戰

在瀏覽器裡玩的 3D 對戰遊戲。十六個角色、五張地圖，整個遊戲就是一個 `index.html`。

介面支援繁體與簡體中文：瀏覽器是簡體就自動顯示簡體，選角畫面右上角可隨時切換。

![選角畫面](docs/select.jpg)
![四人大亂鬥](docs/battle.jpg)

> 非官方、非營利的同人作品，與文中提到的選手、戰隊、Riot Games、Valve、《咒術迴戰》及其權利人無關，也未經其授權。

## 開始玩

**[▶ 線上試玩](https://hinayoumiya-0721.github.io/lotus-arena/)**（第一次載入約 32 MB）

也可以下載 [`index.html`](index.html)（約 68 MB），用新版 Chrome、Edge 或 Safari 開啟。不需要安裝。

- **1v1 經典對決**：三戰兩勝，電腦有簡單、普通、困難、修羅
- **2v2 組隊戰**：你帶一名電腦隊友對上兩名電腦，隊友之間不會互相傷害，三戰兩勝
- **4 人大亂鬥**：每人 2 條命，先拿 3 擊殺或最後存活者獲勝
- **線上對戰**：1v1 或四人大亂鬥，建立房間後把 6 碼房號給朋友；四人房沒滿也能開，空位由電腦補。兩邊要用同一版 `index.html`
- **訓練場**：練技能、看傷害

線上對戰是兩台電腦直接連線，**對手有辦法看到你的 IP**，請只跟認識的人玩。不能直連的網路會改走 Cloudflare 中繼（快用完每月免費額度時會自動停用，只剩直接連線）；從下載的檔案直接開啟時沒有中繼。自己架站要另外部署 [`server/turn-worker.js`](server/turn-worker.js)，並把網址填進 `src/net.js` 的 `ICE_URL`。

## 操作

`WASD` 移動、滑鼠轉視角、空白鍵跳、左右鍵與 `E`／`G` 放技能、`F` 互動（古城轉石門、Dust2 檢查 C4、召喚峽谷引爆球果與摘果實）、`V` 切換第一／第三人稱、`M`／`N` 切換歌曲、`Esc` 暫停。各角色的按鍵在暫停畫面有說明。手機有虛擬搖桿。

**自訂按鍵**：設定（右上角齒輪，或對戰中按 `Esc`）→「自訂按鍵」。點一個動作，再按想用的鍵或滑鼠鍵；撞到別的動作會自動互換，設定記在瀏覽器裡，可以全部還原。

**音樂**：每張地圖有自己的預設歌曲，按 `M`／`N` 或在設定裡切換，也可以加入自己的音檔。每張地圖會各自記住上次選的歌。

## 自己改

需要 Node.js。

```sh
npm install
npm run build   # 產生 index.html
npm run dev     # http://localhost:4780
```

測試：

```sh
node tools/match-test.mjs
node tools/combat-test.mjs
node tools/combat-test2.mjs
node tools/sand-test.mjs
node tools/donk-test.mjs
node tools/mage-test.mjs
node tools/iron-test.mjs
node tools/rift-test.mjs
node tools/keys-test.mjs
node tools/melody-test.mjs
node tools/dragon-test.mjs
node tools/uika-test.mjs
node tools/bin-test.mjs
node tools/miku-test.mjs
node tools/dome-test.mjs
node tools/lao-test.mjs
node tools/shy-test.mjs
```

| 要改什麼 | 檔案 |
|---|---|
| 角色傷害、冷卻、血量 | `src/sim/defs.js` |
| 電腦強弱 | `src/ai/tuning.js` |
| 角色與技能文字 | `src/ui/content.js` |
| 預設按鍵 | `src/keys.js` |
| 外觀 Mod | `mods/說明.md` |

完整對照表在 [HANDOFF.md](HANDOFF.md)。模型由 `blender/` 裡的 Python 腳本產生，專案只附輸出的 `.glb`。

## 授權

程式碼採用 [MIT](LICENSE)。以下**不在**授權範圍內，權利屬於各自的權利人：

- 選手姓名與形象、戰隊名稱與標誌、動漫角色與其造型
- `assets/` 裡的歌曲（也包在 `index.html` 裡），刪掉檔案再打包就會改用內建配樂：
  - `shinjuku-bgm.mp3`：《五條悟の小曲》【雨愛DJ】，標籤作者 Mtknthserrr9527
  - `lotus-bgm.mp3`：《老男孩》DJ 版
  - `ikumyo-bgm.mp3`：《育苗の小曲》
  - `gods-bgm.mp3`：〈GODS〉（《英雄聯盟》2023 世界大賽主題曲，Riot Games／NewJeans）
  - `nikandao-bgm.mp3`：《你看到的我》DJ 版，任浩銘、黃勇

權利人若希望移除內容，請開 issue。第三方元件見 [THIRD_PARTY.md](THIRD_PARTY.md)。
