/* ==========================================================================
   navigation.js — slide state, HUD, keyboard/touch, fullscreen, overview,
   speaker indicator, editable speaker names.
   ========================================================================== */
(function () {
  'use strict';
  const App = (window.App = window.App || {});
  const $ = (s, r = document) => r.querySelector(s);
  const pad = n => String(n).padStart(2, '0');
  const STORE_KEY = 'bc3d-speaker-names';

  const Nav = (App.Nav = {
    index: -1,
    total: 0,
    slides: [],
    idleTimer: 0,

    init() {
      Nav.slides = Array.from(document.querySelectorAll('.slide'));
      Nav.total = Nav.slides.length;
      $('#tot').textContent = pad(Nav.total);
      Nav.initNames();
      Nav.buildOverview();
      Nav.bind();
      const h = parseInt((location.hash || '').slice(1), 10);
      Nav.goTo(Number.isFinite(h) ? h - 1 : 0, true);
    },

    goTo(i, instant) {
      i = Math.max(0, Math.min(Nav.total - 1, i));
      if (i === Nav.index) return;
      const dir = i > Nav.index ? 1 : -1;
      Nav.index = i;
      Nav.slides.forEach((s, k) => {
        s.classList.toggle('active', k === i);
        s.setAttribute('aria-hidden', String(k !== i));
      });
      Nav.updateHud();
      if (App.Scenes && App.Scenes.ready) App.Scenes.goTo(i, !!instant);
      if (!instant && App.Anim) App.Anim.flash(dir);
      try { history.replaceState(null, '', '#' + (i + 1)); } catch (e) { /* file:// may refuse */ }
      Nav.closeOverview();
    },

    next() { Nav.goTo(Nav.index + 1); },
    prev() { Nav.goTo(Nav.index - 1); },
    restart() { Nav.goTo(0); },

    /* ---------- HUD ---------- */
    updateHud() {
      $('#cur').textContent = pad(Nav.index + 1);
      $('#progress-fill').style.width = ((Nav.index + 1) / Nav.total * 100) + '%';
      $('#btn-prev').disabled = Nav.index === 0;
      $('#btn-next').disabled = Nav.index === Nav.total - 1;
      Nav.updateSpeaker();
      document.querySelectorAll('.ov-card').forEach((c, k) => c.classList.toggle('current', k === Nav.index));
    },

    updateSpeaker() {
      const slide = Nav.slides[Nav.index];
      if (!slide) return;
      const sp = slide.dataset.speaker;
      const nameEl = document.querySelector(`.name[data-speaker="${sp}"]`);
      const text = $('#si-text');
      const next = `SPEAKER ${sp} · ${nameEl ? nameEl.textContent.trim() : ''}`;
      if (text.textContent !== next) {
        text.textContent = next;
        text.style.animation = 'none'; void text.offsetWidth; text.style.animation = '';
      }
      document.querySelectorAll('.si-dots i').forEach((d, k) => d.classList.toggle('on', k + 1 === Number(sp)));
    },

    /* ---------- Editable names (kept in localStorage) ---------- */
    initNames() {
      let saved = {};
      try { saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}'); } catch (e) { saved = {}; }
      document.querySelectorAll('.name').forEach(el => {
        const sp = el.dataset.speaker;
        if (saved[sp]) el.textContent = saved[sp];
        el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); el.blur(); } });
        el.addEventListener('input', () => {
          saved[sp] = el.textContent.trim();
          try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ }
          Nav.updateSpeaker();
        });
        el.addEventListener('blur', () => { if (!el.textContent.trim()) el.textContent = '[NAME]'; Nav.updateSpeaker(); });
      });
    },

    /* ---------- Overview ---------- */
    buildOverview() {
      const grid = $('#ov-grid');
      grid.innerHTML = '';
      Nav.slides.forEach((s, i) => {
        const b = document.createElement('button');
        b.className = 'ov-card';
        b.innerHTML = `<span class="ov-n">${pad(i + 1)}</span><span class="ov-t"></span><span class="ov-s">Speaker ${s.dataset.speaker}</span>`;
        b.querySelector('.ov-t').textContent = s.dataset.title || `Slide ${i + 1}`;
        b.addEventListener('click', () => Nav.goTo(i));
        grid.appendChild(b);
      });
    },
    openOverview() { $('#overview').hidden = false; document.body.classList.remove('idle'); const c = $('.ov-card.current'); if (c) c.focus(); },
    closeOverview() { const o = $('#overview'); if (o) o.hidden = true; },
    toggleOverview() { $('#overview').hidden ? Nav.openOverview() : Nav.closeOverview(); },

    /* ---------- Fullscreen ---------- */
    toggleFullscreen() {
      const doc = document, el = doc.documentElement;
      const isFs = doc.fullscreenElement || doc.webkitFullscreenElement;
      try {
        if (isFs) (doc.exitFullscreen || doc.webkitExitFullscreen).call(doc);
        else (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      } catch (e) {
        if (App.UI) App.UI.toast('Fullscreen is not available in this browser.', 3500);
      }
    },

    /* ---------- Events ---------- */
    bind() {
      $('#btn-prev').addEventListener('click', Nav.prev);
      $('#btn-next').addEventListener('click', Nav.next);
      $('#btn-overview').addEventListener('click', Nav.toggleOverview);
      $('#ov-close').addEventListener('click', Nav.closeOverview);
      $('#btn-fs').addEventListener('click', Nav.toggleFullscreen);
      $('#btn-restart').addEventListener('click', Nav.restart);

      document.addEventListener('keydown', e => {
        const t = e.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA)$/.test(t.tagName))) { if (e.key === 'Escape') t.blur(); return; }
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        switch (e.key) {
          case 'ArrowRight': case 'ArrowDown': case 'PageDown': case ' ': case 'Spacebar':
            e.preventDefault(); Nav.next(); break;
          case 'ArrowLeft': case 'ArrowUp': case 'PageUp':
            e.preventDefault(); Nav.prev(); break;
          case 'Home': e.preventDefault(); Nav.goTo(0); break;
          case 'End': e.preventDefault(); Nav.goTo(Nav.total - 1); break;
          case 'f': case 'F': Nav.toggleFullscreen(); break;
          case 'o': case 'O': Nav.toggleOverview(); break;
          case 'Escape': Nav.closeOverview(); break;
          default: return;
        }
      });

      // Touch swipe
      let sx = 0, sy = 0;
      document.addEventListener('touchstart', e => { sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
      document.addEventListener('touchend', e => {
        if (e.target.isContentEditable) return;
        const dx = e.changedTouches[0].clientX - sx, dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) (dx < 0 ? Nav.next : Nav.prev)();
      }, { passive: true });

      // Idle HUD: fades so the audience focuses on the slide
      const wake = () => {
        document.body.classList.remove('idle');
        clearTimeout(Nav.idleTimer);
        Nav.idleTimer = setTimeout(() => { if ($('#overview').hidden) document.body.classList.add('idle'); }, 3500);
      };
      ['pointermove', 'pointerdown', 'keydown', 'touchstart'].forEach(ev => window.addEventListener(ev, wake, { passive: true }));
      wake();

      window.addEventListener('hashchange', () => {
        const h = parseInt((location.hash || '').slice(1), 10);
        if (Number.isFinite(h)) Nav.goTo(h - 1);
      });
    }
  });
})();
