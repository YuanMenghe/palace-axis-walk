// 界面：标题页、行进中的提示、设置面板、舆图、文物卡片、结束页
import { WORLD } from '../world/layout.js';

const SHICHEN = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => {
  const e = document.createElementNS(SVG_NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
};

export function timeLabel(h) {
  const hh = ((h % 24) + 24) % 24;
  const name = SHICHEN[Math.floor(((hh + 1) % 24) / 2)];
  const m = Math.floor((hh % 1) * 60);
  return `${name}时 · ${String(Math.floor(hh)).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export class UI {
  constructor(app) {
    const $ = (id) => document.getElementById(id);
    this.app = app;
    this.el = {
      hud: $('hud'),
      place: $('place'),
      prompt: $('prompt'),
      count: $('relic-count'),
      progress: $('progress').querySelector('i'),
      title: $('title'),
      panel: $('panel'),
      ending: $('ending'),
      inspect: $('inspect'),
      fade: $('fade'),
      stick: $('stick'),
      lockHint: $('lock-hint'),
      btnPause: $('btn-pause'),
      map: $('map'),
    };
    this.pTime = $('p-time');
    this.pTimeLabel = $('p-time-label');
    this.pTimeAuto = $('p-time-auto');
    this.pSeason = $('p-season');
    this.pSeasonAuto = $('p-season-auto');
    this.pQuality = $('p-quality');
    this.pVolume = $('p-volume');
    this.pMute = $('p-mute');
    this.pSens = $('p-sens');
    this.pInvert = $('p-invert');
    this.pNote = $('p-note');
    this.placeTimer = 0;

    $('btn-start').onclick = () => app.start();
    $('btn-settings').onclick = () => app.pause();
    $('btn-pause').onclick = () => app.pause();
    $('p-resume').onclick = () => app.resume();
    $('p-restart').onclick = () => app.restart();
    $('e-continue').onclick = () => app.continueAfterEnd();
    $('e-restart').onclick = () => location.reload();
    $('c-close').onclick = () => app.closeInspect();
    $('btn-map').onclick = () => app.openMap();
    $('map-close').onclick = () => app.closeMap();
    this.el.prompt.onclick = () => app.interact();
    this.buildMap();

    this.pTime.addEventListener('input', () => {
      app.setHour(parseFloat(this.pTime.value));
      app.autoTime = this.pTimeAuto.checked = false;
      this.refreshTime();
    });
    this.pTimeAuto.addEventListener('change', () => {
      app.autoTime = this.pTimeAuto.checked;
    });
    for (const b of this.pSeason.querySelectorAll('button')) {
      b.onclick = () => {
        app.setSeason(parseInt(b.dataset.s, 10));
        app.autoSeason = this.pSeasonAuto.checked = false;
        this.refreshSeason();
      };
    }
    this.pSeasonAuto.addEventListener('change', () => {
      app.autoSeason = this.pSeasonAuto.checked;
    });
    for (const b of this.pQuality.querySelectorAll('button')) {
      b.onclick = () => {
        app.setQuality(b.dataset.q);
        this.refreshQuality();
      };
    }
    this.pVolume.addEventListener('input', () => app.audio.setVolume(parseFloat(this.pVolume.value)));
    this.pMute.addEventListener('change', () => app.audio.setMuted(this.pMute.checked));
    this.pSens.addEventListener('input', () => {
      app.player.sens = parseFloat(this.pSens.value);
    });
    this.pInvert.addEventListener('change', () => {
      app.player.invertY = this.pInvert.checked;
    });

    $('t-hint').textContent = app.touchMode
      ? '左半屏按住拖动：行走 · 右半屏拖动：转向 · 右上角「舆图」可直接前往各处 · 走到光晕处点击提示查看'
      : '点击画面锁定视角 · WASD / 方向键行走 · Shift 略快 · M 打开舆图可直接前往各处 · E 或点击查看文物 · Esc 暂停';
    if (app.touchMode) this.el.btnPause.classList.remove('hidden');
  }

  setState(s) {
    const e = this.el;
    e.title.classList.toggle('hidden', s !== 'title');
    e.hud.classList.toggle('hidden', !(s === 'playing' || s === 'paused'));
    e.panel.classList.toggle('hidden', s !== 'paused');
    e.ending.classList.toggle('hidden', s !== 'ending');
    e.inspect.classList.toggle('hidden', s !== 'inspect');
    e.map.classList.toggle('hidden', s !== 'map');
    if (s === 'paused') this.refreshPanel();
    if (s === 'map') this.showMap();
  }

  // 按布局数据画出中轴线平面图（北在右：X = -z，Y = x）
  buildMap() {
    const svg = document.getElementById('map-svg');
    const M = WORLD.map;
    const [vx, vy, vw, vh] = M.vb;
    svg.setAttribute('viewBox', `${vx} ${vy} ${vw} ${vh}`);
    svg.appendChild(svgEl('rect', { x: vx, y: vy, width: vw, height: vh, class: 'm-bg' }));
    for (const [kind, x0, x1, z0, z1] of M.shapes) {
      svg.appendChild(svgEl('rect', { x: -z1, y: x0, width: z1 - z0, height: x1 - x0, class: 'm-' + kind }));
    }
    // 内金水河与五座桥
    const R = M.river;
    const rz = (x) => R.z + R.curve * (x / R.halfX) ** 2;
    const N = 24;
    let d = '';
    for (let i = 0; i <= N; i++) {
      const x = -R.halfX + (2 * R.halfX * i) / N;
      d += `${i ? 'L' : 'M'}${(-(rz(x) + R.half)).toFixed(1)},${x.toFixed(1)}`;
    }
    for (let i = N; i >= 0; i--) {
      const x = -R.halfX + (2 * R.halfX * i) / N;
      d += `L${(-(rz(x) - R.half)).toFixed(1)},${x.toFixed(1)}`;
    }
    svg.appendChild(svgEl('path', { d: d + 'Z', class: 'm-water' }));
    for (const [bx, bw] of R.bridges) {
      const zc = rz(bx);
      svg.appendChild(svgEl('rect', { x: -(zc + 8), y: bx - bw / 2, width: 16, height: bw, class: 'm-bridge' }));
    }
    for (const [x, z, r] of M.trees) svg.appendChild(svgEl('circle', { cx: -z, cy: x, r, class: 'm-tree' }));
    svg.appendChild(svgEl('line', { x1: -48, y1: 0, x2: 540, y2: 0, class: 'm-axis' }));
    for (const n of M.nodes) {
      const g = svgEl('g', { class: 'm-node' });
      g.appendChild(svgEl('circle', { cx: -n.z, cy: n.x, r: 6.5, class: 'm-hit' }));
      g.appendChild(svgEl('circle', { cx: -n.z, cy: n.x, r: 2.3, class: 'm-dot' }));
      const t = svgEl('text', { x: -n.z, y: n.x + (n.dy ?? -6), class: 'm-label' });
      t.textContent = n.name;
      g.appendChild(t);
      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.app.teleport(n);
      });
      svg.appendChild(g);
    }
    this.mapMe = svgEl('path', { class: 'm-me', d: 'M0,-4.4 L3.1,3.3 L0,1.5 L-3.1,3.3 Z' });
    svg.appendChild(this.mapMe);
    const list = document.getElementById('map-list');
    for (const n of M.nodes) {
      const b = document.createElement('button');
      b.textContent = n.name;
      b.onclick = () => this.app.teleport(n);
      list.appendChild(b);
    }
  }

  showMap() {
    const p = this.app.player;
    const deg = 90 - (p.yaw * 180) / Math.PI;
    this.mapMe.setAttribute('transform', `translate(${(-p.pos.z).toFixed(1)},${p.pos.x.toFixed(1)}) rotate(${deg.toFixed(1)})`);
  }

  fadeIn() {
    const f = this.el.fade;
    f.classList.add('on');
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on')));
  }

  setPlace(name, sub) {
    const p = this.el.place;
    p.querySelector('.p-name').textContent = name;
    p.querySelector('.p-sub').textContent = sub || '';
    p.classList.add('show');
    clearTimeout(this.placeTimer);
    this.placeTimer = setTimeout(() => p.classList.remove('show'), 4600);
  }

  setPrompt(text) {
    const p = this.el.prompt;
    if (!text) {
      p.classList.add('hidden');
      return;
    }
    p.querySelector('.key').textContent = this.app.touchMode ? '点击' : 'E';
    p.querySelector('.txt').textContent = '查看 · ' + text;
    p.classList.remove('hidden');
  }

  setCount(n, total) {
    this.el.count.textContent = `寻访 ${n} / ${total}`;
  }

  setProgress(p) {
    this.el.progress.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(1) + '%';
  }

  setLockHint(b) {
    this.el.lockHint.classList.toggle('hidden', !b);
  }

  refreshTime() {
    if (document.activeElement !== this.pTime) this.pTime.value = this.app.hour.toFixed(2);
    this.pTimeLabel.textContent = timeLabel(this.app.hour);
  }

  refreshSeason() {
    const s = Math.floor(((this.app.season % 4) + 4) % 4);
    for (const b of this.pSeason.querySelectorAll('button')) b.classList.toggle('on', parseInt(b.dataset.s, 10) === s);
  }

  refreshQuality() {
    for (const b of this.pQuality.querySelectorAll('button')) b.classList.toggle('on', b.dataset.q === this.app.qName);
    this.pNote.textContent = this.app.qName === 'auto' ? `自动画质：当前按「${['高', '中', '低'][this.app.autoLevel]}」渲染，帧率过低时会自动降档` : '';
  }

  refreshPanel() {
    this.refreshTime();
    this.refreshSeason();
    this.refreshQuality();
    this.pTimeAuto.checked = this.app.autoTime;
    this.pSeasonAuto.checked = this.app.autoSeason;
    this.pVolume.value = this.app.audio.volume;
    this.pMute.checked = this.app.audio.muted;
    this.pSens.value = this.app.player.sens;
    this.pInvert.checked = this.app.player.invertY;
  }

  showCard(entry) {
    const $ = (id) => document.getElementById(id);
    $('c-name').textContent = entry.name;
    $('c-meta').textContent = [entry.era, entry.material, entry.size].filter(Boolean).join(' · ');
    $('c-facts').innerHTML = (entry.facts || []).map((f) => '<div>· ' + f + '</div>').join('');
    $('c-story').textContent = entry.story || '';
  }

  showEnding(st) {
    const mm = Math.floor(st.time / 60);
    const ss = Math.floor(st.time % 60);
    document.getElementById('e-text').textContent = '自午门至神武门，中轴线上的殿宇、宫门与庭院已走完一遍。';
    const found = st.found.length ? st.found.join('、') : '未寻访';
    document.getElementById('e-stats').innerHTML =
      `用时 <b>${mm} 分 ${String(ss).padStart(2, '0')} 秒</b><br>` +
      `时辰 <b>${st.from}</b> → <b>${st.to}</b><br>` +
      `季节 <b>${st.seasons.join(' · ')}</b><br>` +
      `文物 <b>${st.found.length} / ${st.total}</b>　${found}`;
  }
}
