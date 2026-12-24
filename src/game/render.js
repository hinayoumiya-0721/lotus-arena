// 輸出畫面
import { G, renderer, camera, live } from './core.js';
import { stage } from './maps.js';

export function draw(withVM) {
  if (document.hidden && G.role) return;      // 背景分頁只推進規則
  renderer.clear(); renderer.render(stage.scene, camera);
  if (withVM) { renderer.clearDepth(); renderer.render(live.vm.scene, live.vm.camera); }
}
