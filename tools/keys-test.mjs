// 自訂鍵位的對照表檢查：node tools/keys-test.mjs
import assert from 'node:assert/strict';
const mem = new Map(); globalThis.localStorage = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: k => mem.delete(k) };
const load = q => import('../src/keys.js?' + q); let n = 0;
const test = (name, fn) => Promise.resolve().then(fn).then(() => { n++; console.log('  PASS  ' + name); }, e => { process.exitCode = 1; console.log('  FAIL  ' + name + '　' + e.message); });
const K = await load('a');
await test('預設鍵和原本一樣，右 Shift、數字鍵盤等同主鍵', () => { for (const [c, id] of [['KeyW', 'fwd'], ['Space', 'jump'], ['Mouse0', 'fire'], ['Mouse2', 'alt'], ['ShiftRight', 'dash'], ['Numpad3', 's3'], ['KeyF', 'use']]) assert.equal(K.actionOf(c), id); assert.equal(K.actionOf('KeyP'), undefined); });
await test('改鍵、撞鍵互換，不會有動作沒鍵可按', () => { assert.equal(K.setBind('jump', 'KeyP'), ''); assert.equal(K.actionOf('KeyP'), 'jump'); assert.equal(K.actionOf('Space'), undefined); assert.equal(K.setBind('e', 'KeyG'), '投擲、嘲諷'); assert.equal(K.actionOf('KeyE'), 'g'); assert.equal(new Set(K.ACTIONS.map(([id]) => K.bindOf(id))).size, K.ACTIONS.length); });
await test('保留鍵不能用', () => { for (const c of ['Escape', 'ControlLeft', 'AltLeft', 'MetaLeft', 'F5', 'ContextMenu', '', 'constructor']) assert.equal(K.setBind('jump', c), null, c); });
await test('存檔後重新載入還在；另外指定數字鍵盤會蓋過預設別名', async () => { K.setBind('view', 'Numpad3'); const B = await load('b'); assert.equal(B.actionOf('KeyP'), 'jump'); assert.equal(B.actionOf('Numpad3'), 'view'); assert.equal(B.actionOf('Digit3'), 's3'); });
await test('文字跟著換', () => { assert.equal(K.keyName('空白鍵'), 'P'); assert.equal(K.keyName('空白'), 'P'); assert.equal(K.keyList('2、右鍵、Shift'), '2、右鍵、Shift'); K.setBind('alt', 'Mouse3'); K.setBind('fwd', 'ArrowUp'); assert.equal(K.keyList('按住右鍵、Shift'), '按住側鍵1、Shift'); assert.equal(K.keyList('WASD'), '↑ASD'); assert.equal(K.keyList('Esc'), 'Esc'); assert.equal(K.keyText('按 1 不論遠近，AK 照舊，再按左鍵'), '按 1 不論遠近，AK 照舊，再按左鍵'); });
await test('壞掉的存檔回到預設；全部還原會清掉存檔', async () => { K.resetBinds(); assert.ok(K.isDefault()); assert.ok(!mem.has('lotus-keys')); for (const [i, bad] of ['{', '[]', '{"fwd":"KeyW"}', JSON.stringify(Object.fromEntries(K.ACTIONS.map(([id]) => [id, 'KeyA'])))].entries()) { mem.set('lotus-keys', bad); assert.ok((await load('c' + i)).isDefault(), bad); } });
await test('舊存檔沒有切歌鍵：保留原本改過的鍵，補上切歌鍵；M 被用掉就換別的', async () => {
  const old = Object.fromEntries(K.ACTIONS.filter(([id]) => id !== 'song' && id !== 'songb').map(([id, , c]) => [id, c])); old.jump = 'KeyM'; mem.set('lotus-keys', JSON.stringify(old));
  const O = await load('old'); assert.equal(O.actionOf('KeyM'), 'jump'); assert.equal(O.actionOf('KeyN'), 'songb'); const c = O.bindOf('song'); assert.ok(c && O.actionOf(c) === 'song' && c !== 'KeyM'); mem.delete('lotus-keys');
});
console.log(process.exitCode ? '有項目失敗' : `全部通過（${n} 項）`);
