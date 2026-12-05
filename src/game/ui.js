// 界面：标题页、行进中的提示、设置面板、文物卡片、结束页
const SHICHEN = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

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
    this.el.prompt.onclick = () => app.interact();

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
      ? '左半屏按住拖动：行走 · 右半屏拖动：转向 · 走到光晕处点击提示查看'
      : '点击画面锁定视角 · WASD / 方向键行走 · Shift 略快 · E 或点击查看文物 · Esc 暂停';
    if (app.touchMode) this.el.btnPause.classList.remove('hidden');
  }

  setState(s) {
    const e = this.el;
    e.title.classList.toggle('hidden', s !== 'title');
    e.hud.classList.toggle('hidden', !(s === 'playing' || s === 'paused'));
    e.panel.classList.toggle('hidden', s !== 'paused');
    e.ending.classList.toggle('hidden', s !== 'ending');
    e.inspect.classList.toggle('hidden', s !== 'inspect');
    if (s === 'paused') this.refreshPanel();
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
