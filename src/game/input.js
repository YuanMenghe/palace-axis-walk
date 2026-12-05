// 输入：桌面（指针锁定 + 键盘）与触屏（左摇杆 + 右屏拖动转向）
export class Input {
  constructor(app, canvas) {
    this.app = app;
    this.canvas = canvas;
    this.keys = new Set();
    this.touch = app.touchMode;
    // 自动化浏览器（Playwright/WebDriver）或显式 ?nolock 下不请求系统级 Pointer Lock，避免后台 Chrome 调用 Win32 ClipCursor 锁住宿主机实体鼠标
    this.virtualLock = Boolean(navigator.webdriver) || new URLSearchParams(location.search).has('nolock');
    this.locked = false;
    this._unlocking = false;
    this.dragging = false;
    this.stick = { id: null, ox: 0, oy: 0 };
    this.look = { id: null, x: 0, y: 0 };
    this.bind();
  }

  bind() {
    const app = this.app;
    const canvas = this.canvas;
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      if (app.state === 'playing') {
        if (e.code === 'KeyE' || e.code === 'Enter' || e.code === 'Space') app.interact();
        else if (e.code === 'Escape' || e.code === 'KeyP') app.pause();
        else if (e.code === 'KeyM' || e.code === 'Tab') {
          e.preventDefault();
          app.openMap();
        }
      } else if (app.state === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') app.resume();
      } else if (app.state === 'map') {
        if (e.code === 'Escape' || e.code === 'KeyM' || e.code === 'KeyP' || e.code === 'Tab') {
          e.preventDefault();
          app.closeMap();
        }
      } else if (app.state === 'inspect') {
        if (e.code === 'Escape' || e.code === 'KeyE') app.closeInspect();
      }
      this.sync();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.sync();
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.sync();
    });

    document.addEventListener('pointerlockchange', () => {
      const realLocked = document.pointerLockElement === canvas;
      app.ui.setLockHint(false);
      if (!realLocked) {
        if (this._unlocking) {
          this._unlocking = false;
          this.locked = this.virtualLock && app.state === 'playing';
          return;
        }
        this.locked = false;
        if (app.state === 'playing' && !this.touch) app.pause();
      } else {
        this.locked = true;
        this._unlocking = false;
      }
    });
    canvas.addEventListener('mousedown', () => {
      if (!this.touch && !this.locked) this.dragging = true;
    });
    window.addEventListener('mouseup', () => {
      this.dragging = false;
    });
    document.addEventListener('mousemove', (e) => {
      if (app.state !== 'playing') return;
      if (this.locked) app.player.look(e.movementX, e.movementY);
      else if (this.dragging) app.player.look(e.movementX * 1.3, e.movementY * 1.3);
    });
    canvas.addEventListener('click', () => {
      if (app.state !== 'playing' || this.touch) return;
      if (app.relics.focus) app.interact();
      else if (!this.locked) this.lock();
    });

    // 触屏
    const el = app.ui.el.stick;
    canvas.addEventListener(
      'touchstart',
      (e) => {
        if (app.state !== 'playing') return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.clientX < window.innerWidth * 0.45 && this.stick.id === null) {
            this.stick.id = t.identifier;
            this.stick.ox = t.clientX;
            this.stick.oy = t.clientY;
            el.classList.remove('hidden');
            el.style.left = t.clientX + 'px';
            el.style.top = t.clientY + 'px';
            el.firstElementChild.style.transform = 'translate(0px,0px)';
          } else if (this.look.id === null) {
            this.look.id = t.identifier;
            this.look.x = t.clientX;
            this.look.y = t.clientY;
          }
        }
      },
      { passive: false }
    );
    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (app.state !== 'playing') return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          if (t.identifier === this.stick.id) {
            let dx = (t.clientX - this.stick.ox) / 56;
            let dy = (t.clientY - this.stick.oy) / 56;
            const l = Math.hypot(dx, dy);
            if (l > 1) {
              dx /= l;
              dy /= l;
            }
            app.player.input.right = dx;
            app.player.input.fwd = -dy;
            app.player.input.run = l > 1.25;
            el.firstElementChild.style.transform = `translate(${dx * 40}px,${dy * 40}px)`;
          } else if (t.identifier === this.look.id) {
            app.player.look((t.clientX - this.look.x) * 1.7, (t.clientY - this.look.y) * 1.7);
            this.look.x = t.clientX;
            this.look.y = t.clientY;
          }
        }
      },
      { passive: false }
    );
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          this.stick.id = null;
          app.player.input.right = 0;
          app.player.input.fwd = 0;
          app.player.input.run = false;
          el.classList.add('hidden');
        } else if (t.identifier === this.look.id) {
          this.look.id = null;
        }
      }
    };
    canvas.addEventListener('touchend', end);
    canvas.addEventListener('touchcancel', end);
  }

  lock() {
    if (this.virtualLock) {
      this.locked = true;
      this.app.ui.setLockHint(false);
      return;
    }
    try {
      const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {
      /* 忽略：退回拖动转向 */
    }
  }

  unlock() {
    if (document.pointerLockElement) {
      this._unlocking = true;
      document.exitPointerLock();
    } else if (this.virtualLock && this.locked) {
      this.locked = false;
    }
  }

  sync() {
    if (this.stick.id !== null) return;
    const k = this.keys;
    const p = this.app.player;
    p.input.fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    p.input.right = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    p.input.run = k.has('ShiftLeft') || k.has('ShiftRight');
  }
}
