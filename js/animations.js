/* ==========================================================================
   animations.js — easing helpers, text-reveal preparation, pointer parallax,
   transition particle flash.
   ========================================================================== */
(function () {
  'use strict';
  const App = (window.App = window.App || {});
  App.pointer = { x: 0, y: 0 }; // normalised -1..1, read by the 3D camera

  const escapeHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const Anim = (App.Anim = {
    ease: {
      inOut: t => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
      out: t => 1 - Math.pow(1 - t, 3)
    },

    /** Wrap every word of .split titles and give .reveal elements a stagger delay. */
    prepareSlides(slides) {
      slides.forEach(slide => {
        slide.querySelectorAll('.split').forEach(el => {
          const text = el.textContent.trim();
          el.setAttribute('aria-label', text);
          el.innerHTML = text.split(/\s+/)
            .map((w, i) => `<span class="w" aria-hidden="true"><span style="--wi:${i}">${escapeHtml(w)}</span></span>`)
            .join(' ');
        });
        slide.querySelectorAll('.reveal').forEach((el, i) => el.style.setProperty('--d', i * 110 + 'ms'));
      });
    },

    /** Mouse position drives CSS panel tilt (--rx/--ry) and 3D camera parallax. */
    initPointer() {
      const root = document.documentElement;
      let raf = 0;
      window.addEventListener('pointermove', e => {
        const nx = e.clientX / window.innerWidth - .5;
        const ny = e.clientY / window.innerHeight - .5;
        App.pointer.x = nx * 2;
        App.pointer.y = ny * 2;
        if (!raf) raf = requestAnimationFrame(() => {
          raf = 0;
          root.style.setProperty('--rx', (-ny * 4).toFixed(2) + 'deg');
          root.style.setProperty('--ry', (nx * 6).toFixed(2) + 'deg');
        });
      }, { passive: true });
    },

    /** Build the streak particles used for the slide-change flash. */
    initFx() {
      const fx = document.getElementById('fx');
      if (!fx) return;
      for (let i = 0; i < 18; i++) {
        const s = document.createElement('span');
        s.className = 'streak';
        s.style.top = (5 + Math.random() * 90) + '%';
        s.style.width = (16 + Math.random() * 30) + '%';
        s.style.setProperty('--sd', (Math.random() * .25).toFixed(2) + 's');
        fx.appendChild(s);
      }
      Anim._fx = fx;
    },

    /** Trigger the flash. dir > 0 = forward, < 0 = backward. */
    flash(dir) {
      const fx = Anim._fx;
      if (!fx || reduceMotion) return;
      fx.classList.toggle('rev', dir < 0);
      fx.classList.remove('go');
      void fx.offsetWidth; // restart CSS animation
      fx.classList.add('go');
    }
  });
})();
