/* ==========================================================================
   main.js — boot sequence, loader, render loop, graceful fallbacks
   ========================================================================== */
(function () {
  'use strict';
  const App = (window.App = window.App || {});
  const $ = s => document.querySelector(s);
  const wait = ms => new Promise(r => setTimeout(r, ms));

  /* ---------- Small UI helpers (also called from the 3D scenes) ---------- */
  const UI = (App.UI = {
    /** Highlight the validation stage bar on slide 8. */
    setStage(n, rejected) {
      document.querySelectorAll('#stage-bar [data-stage]').forEach(el => {
        const k = Number(el.dataset.stage);
        el.classList.toggle('on', n > 0 && k <= n);
        el.classList.toggle('now', k === n);
        el.classList.toggle('rejected', k === 4 && n === 4 && !!rejected);
      });
    },
    toast(msg, ms) {
      const t = $('#toast');
      if (!t) return;
      t.textContent = msg; t.hidden = false;
      clearTimeout(UI._tt);
      UI._tt = setTimeout(() => { t.hidden = true; }, ms || 6000);
    },
    fallback(msg) {
      document.body.classList.add('no3d');
      UI.toast(msg, 9000);
    }
  });

  function setProgress(p, msg) {
    const f = $('#loader-fill'), h = $('#loader-hint');
    if (f) f.style.width = Math.round(p * 100) + '%';
    if (h && msg) h.textContent = msg;
  }

  function finishLoading() {
    document.body.classList.remove('is-loading');
    document.body.classList.add('is-ready');
    const l = $('#loader');
    if (l) { l.classList.add('done'); setTimeout(() => l.remove(), 1000); }
  }

  /* ---------- Render loop ---------- */
  function startLoop() {
    let last = performance.now();
    function frame(now) {
      requestAnimationFrame(frame);
      const dt = Math.min(.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      try { App.Scenes.update(dt); }
      catch (err) {
        console.error('3D update error', err);
        App.Scenes.ready = false;
        UI.fallback('A 3D error occurred. The slides still work; reload to retry.');
      }
    }
    requestAnimationFrame(frame);
  }

  /* ---------- Boot ---------- */
  async function boot() {
    App.Anim.prepareSlides(Array.from(document.querySelectorAll('.slide')));
    App.Anim.initPointer();
    App.Anim.initFx();
    App.Nav.init();

    if (!window.THREE) {
      UI.fallback('The 3D engine (Three.js) could not be loaded. Check your internet connection, or see the README for offline setup. The slides still work.');
      finishLoading();
      return;
    }
    try {
      await Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), wait(1500)]);
      App.Scenes.init($('#bg3d'));
      for (let i = 0; i < 11; i++) {
        App.Scenes.build(i);
        setProgress((i + 1) / 11, `Building 3D scene ${i + 1} / 11`);
        await wait(24);
      }
      App.Scenes.ready = true;
      App.Scenes.goTo(App.Nav.index, true);
      startLoop();
      await wait(300);
    } catch (err) {
      console.error(err);
      UI.fallback('3D could not start on this device (WebGL unavailable). The presentation still works without it.');
    }
    finishLoading();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
