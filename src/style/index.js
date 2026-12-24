// 全部樣式依序接在一起；後面的會蓋過前面的，順序不要調換
import base from './01-base.css';
import controls from './02-controls.css';
import select from './03-select.css';
import hud from './04-hud.css';
import hudSkins from './05-hud-skins.css';
import hudFeedback from './06-hud-feedback.css';
import result from './07-result.css';
import match from './08-match.css';
import pause from './09-pause.css';
import touch from './10-touch.css';
import responsive from './11-responsive.css';

export default [base, controls, select, hud, hudSkins, hudFeedback, result, match, pause, touch, responsive].join('');
