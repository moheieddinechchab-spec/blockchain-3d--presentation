/* ==========================================================================
   scenes3d.js — Three.js (r128, global THREE)

   Architecture: ONE persistent WebGL canvas. Each of the 11 slides owns a
   THREE.Group placed SPACING units apart on the X axis. Changing slide flies
   the camera to the next group (arc + FOV kick + roll = cinematic transition).
   Only the active (and, while travelling, the previous) group is visible and
   updated, which keeps performance steady.
   ========================================================================== */
(function () {
  'use strict';
  const App = (window.App = window.App || {});

  const SPACING = 160;
  const C = { navy: 0x071426, ocean: 0x102c4c, blue: 0x087eaa, cyan: 0x16c6d4, ice: 0xf2f6fa, white: 0xffffff, violet: 0x786bff, ok: 0x2ee6a6, bad: 0xff4d6a };
  const FONT = "'Space Grotesk','Segoe UI',Arial,sans-serif";
  const MONO = "'JetBrains Mono',Consolas,'Courier New',monospace";

  /* ---------------------------- math helpers ---------------------------- */
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const easeOut = t => 1 - Math.pow(1 - clamp(t), 3);
  const easeInOut = t => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
  const hex = n => '#' + n.toString(16).padStart(6, '0');
  const rng = seed => () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const v3 = (x, y, z) => new THREE.Vector3(x, y, z);

  let UP = null;            // set in init (needs THREE)
  let TMPC1 = null, TMPC2 = null;
  const geoCache = {};
  const geo = (key, make) => geoCache[key] || (geoCache[key] = make());

  /* ------------------------------ textures ------------------------------ */
  let _glow = null;
  function glowTex() {
    if (_glow) return _glow;
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const x = c.getContext('2d');
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.25, 'rgba(255,255,255,.55)');
    g.addColorStop(.6, 'rgba(255,255,255,.12)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    _glow = new THREE.CanvasTexture(c);
    return _glow;
  }

  function glowSprite(color, size, opacity = .8) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.scale.set(size, size, 1);
    return s;
  }

  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d');
    const tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding; tex.anisotropy = 4;
    const api = { tex, canvas: c, w, h, redraw(fn) { x.clearRect(0, 0, w, h); fn(x, w, h); tex.needsUpdate = true; } };
    api.redraw(draw);
    return api;
  }

  function rrect(x, px, py, w, h, r) {
    x.beginPath(); x.moveTo(px + r, py);
    x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
    x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
  }

  function textSprite(text, o = {}) {
    const w = o.w || 512, h = o.h || 128, lines = Array.isArray(text) ? text : [text], size = o.size || 56;
    const ct = canvasTex(w, h, x => {
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = `${o.weight || 600} ${size}px ${o.mono ? MONO : FONT}`;
      x.shadowColor = o.glow || 'rgba(22,198,212,.9)'; x.shadowBlur = o.glowBlur === undefined ? 18 : o.glowBlur;
      x.fillStyle = o.color || '#F2F6FA';
      lines.forEach((ln, i) => x.fillText(ln, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.15));
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ct.tex, transparent: true, depthWrite: false }));
    const sc = o.scale || 5; s.scale.set(sc, sc * h / w, 1);
    return s;
  }
  const labelSprite = (t, color, scale) => textSprite(t, { w: 640, h: 128, size: 54, color: hex(color), glow: hex(color), scale: scale || 5.5, mono: true, weight: 600 });

  /* ------------------------------ building blocks ------------------------------ */
  function addFloor(g, y = -7) {
    const plane = new THREE.Mesh(geo('floor', () => new THREE.PlaneGeometry(90, 90)), new THREE.ShadowMaterial({ opacity: .38 }));
    plane.rotation.x = -Math.PI / 2; plane.position.y = y; plane.receiveShadow = true;
    const grid = new THREE.GridHelper(90, 45, C.cyan, C.blue);
    grid.position.y = y + .01; grid.material.transparent = true; grid.material.opacity = .13; grid.material.depthWrite = false;
    g.add(plane, grid);
  }

  /** Glass-like blockchain block: translucent body, glowing edges and core. */
  function makeBlock(size, color, opts = {}) {
    const g = new THREE.Group();
    const bg = geo('box' + size, () => new THREE.BoxGeometry(size, size, size));
    const eg = geo('edge' + size, () => new THREE.EdgesGeometry(bg));
    const body = new THREE.Mesh(bg, new THREE.MeshPhysicalMaterial({
      color: C.ocean, metalness: .5, roughness: .2, clearcoat: 1, clearcoatRoughness: .1,
      transparent: true, opacity: opts.opacity === undefined ? .5 : opts.opacity,
      emissive: color, emissiveIntensity: .16, envMapIntensity: 1.2
    }));
    body.castShadow = true;
    const edges = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color, transparent: true, opacity: .95 }));
    const core = new THREE.Mesh(geo('core' + size, () => new THREE.BoxGeometry(size * .4, size * .4, size * .4)),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: .3 }));
    const glow = glowSprite(color, size * 3.2, .45);
    g.add(body, edges, core, glow);
    g.userData = { body, edges, core, glow };
    return g;
  }

  function tintBlock(b, color) {
    const u = b.userData;
    u.body.material.emissive.setHex(color); u.edges.material.color.setHex(color);
    u.core.material.color.setHex(color); u.core.material.emissive.setHex(color); u.glow.material.color.setHex(color);
  }

  /** Thin glowing cylinder between two points. */
  function linkMesh(p1, p2, color, r = .07, opacity = .9) {
    const m = new THREE.Mesh(geo('cyl8', () => new THREE.CylinderGeometry(1, 1, 1, 8, 1, true)),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.userData.r = r; setLink(m, p1, p2);
    return m;
  }
  function setLink(m, p1, p2) {
    const d = new THREE.Vector3().subVectors(p2, p1);
    const len = d.length() || 0.0001;
    m.position.copy(p1).addScaledVector(d, .5);
    m.quaternion.setFromUnitVectors(UP, d.normalize());
    m.scale.set(m.userData.r, len, m.userData.r);
  }

  /** Sprites that travel along graph edges (data packets). */
  function makePulser(g, pos, adj, count, color, speed = 1) {
    const ps = [];
    const usable = adj.map((a, i) => (a.length ? i : -1)).filter(i => i >= 0);
    if (!usable.length) return { update() {} };
    for (let i = 0; i < count; i++) {
      const s = glowSprite(color, .85, .95); g.add(s);
      const a = usable[(Math.random() * usable.length) | 0];
      ps.push({ s, a, b: adj[a][(Math.random() * adj[a].length) | 0], t: Math.random(), sp: (.35 + Math.random() * .5) * speed });
    }
    return {
      update(dt) {
        ps.forEach(p => {
          p.t += dt * p.sp;
          if (p.t >= 1) {
            const prev = p.a; p.a = p.b; p.t = 0;
            const opts = adj[p.a];
            let nx = opts[(Math.random() * opts.length) | 0];
            if (nx === prev && opts.length > 1) nx = opts[(opts.indexOf(nx) + 1) % opts.length];
            p.b = nx;
          }
          p.s.position.lerpVectors(pos[p.a], pos[p.b], p.t);
        });
      }
    };
  }

  /** Decentralised network: nodes + links + travelling packets. */
  function makeNetwork(o) {
    const r = rng(o.seed || 7), g = new THREE.Group(), nodes = [], edges = [];
    const col = o.color === undefined ? C.cyan : o.color, ns = o.nodeSize || .25;
    const center = o.center || v3(0, 0, 0);
    for (let i = 0; i < o.count; i++) {
      let p;
      if (o.shape === 'box') {
        p = v3((r() - .5) * o.size[0], (r() - .5) * o.size[1], (r() - .5) * o.size[2]).add(center);
      } else {
        const u = r() * 2 - 1, th = r() * Math.PI * 2, rad = lerp(o.min || 0, o.radius, r()), s = Math.sqrt(1 - u * u);
        p = v3(s * Math.cos(th) * rad, u * rad, s * Math.sin(th) * rad).add(center);
      }
      const mesh = new THREE.Mesh(geo('nodeS', () => new THREE.SphereGeometry(1, 14, 12)),
        new THREE.MeshStandardMaterial({ color: C.ice, emissive: col, emissiveIntensity: .6, roughness: .3, metalness: .4 }));
      mesh.scale.setScalar(ns * (.7 + r() * .8)); mesh.position.copy(p);
      const glow = glowSprite(col, ns * 7, .35); glow.position.copy(p);
      g.add(mesh, glow);
      nodes.push({ p, mesh, glow, lit: 0, adj: [] });
    }
    const deg = nodes.map(() => 0), seen = new Set();
    const add = (a, b) => {
      const k = a < b ? a + '-' + b : b + '-' + a;
      if (a === b || seen.has(k)) return;
      seen.add(k); edges.push([a, b]); nodes[a].adj.push(b); nodes[b].adj.push(a); deg[a]++; deg[b]++;
    };
    const pairs = [];
    for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) {
      const d = nodes[a].p.distanceTo(nodes[b].p);
      if (d < o.linkDist) pairs.push([a, b, d]);
    }
    pairs.sort((x, y) => x[2] - y[2]);
    pairs.forEach(([a, b]) => { if (deg[a] < 4 && deg[b] < 4) add(a, b); });
    nodes.forEach((n, i) => {
      if (n.adj.length) return;
      let best = -1, bd = 1e9;
      nodes.forEach((m, j) => { if (j !== i) { const d = n.p.distanceTo(m.p); if (d < bd) { bd = d; best = j; } } });
      if (best >= 0) add(i, best);
    });

    const posArr = new Float32Array(edges.length * 6), colArr = new Float32Array(edges.length * 6);
    edges.forEach(([a, b], k) => {
      posArr.set([nodes[a].p.x, nodes[a].p.y, nodes[a].p.z, nodes[b].p.x, nodes[b].p.y, nodes[b].p.z], k * 6);
    });
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    lg.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .8 })));
    const dim = new THREE.Color(col).multiplyScalar(.3), bright = new THREE.Color(col).lerp(new THREE.Color(0xffffff), .35);

    function setLit(fn) {
      nodes.forEach((n, i) => {
        const v = clamp(fn(i, n)); n.lit = v;
        n.mesh.material.emissiveIntensity = .3 + v * 2.6;
        n.glow.material.opacity = .2 + v * .75;
        const s = ns * 7 * (1 + v * .9); n.glow.scale.set(s, s, 1);
      });
      edges.forEach(([a, b], k) => {
        const v = Math.max(nodes[a].lit, nodes[b].lit);
        for (let j = 0; j < 2; j++) {
          const i3 = (k * 2 + j) * 3;
          colArr[i3] = lerp(dim.r, bright.r, v); colArr[i3 + 1] = lerp(dim.g, bright.g, v); colArr[i3 + 2] = lerp(dim.b, bright.b, v);
        }
      });
      lg.attributes.color.needsUpdate = true;
    }
    setLit(() => .15);

    function bfs(src) {
      const d = nodes.map(() => Infinity); d[src] = 0; const q = [src];
      while (q.length) { const a = q.shift(); nodes[a].adj.forEach(b => { if (d[b] === Infinity) { d[b] = d[a] + 1; q.push(b); } }); }
      const fin = d.filter(x => isFinite(x)); const mx = fin.length ? Math.max.apply(null, fin) : 0;
      return d.map(x => (isFinite(x) ? x : mx + 1));
    }

    const pulser = makePulser(g, nodes.map(n => n.p), nodes.map(n => n.adj), o.pulses === undefined ? Math.ceil(nodes.length / 3) : o.pulses, C.ice, 1);
    return { group: g, nodes, edges, setLit, bfs, update(t, dt) { pulser.update(dt); } };
  }

  /** Spark burst (acceptance / rejection effects). */
  function makeBurst(g, color, n = 26) {
    const items = [];
    for (let i = 0; i < n; i++) {
      const s = glowSprite(color, .7, 0); s.visible = false; g.add(s);
      items.push({ s, v: v3(0, 0, 0), life: 0, max: 1 });
    }
    return {
      setColor(c) { items.forEach(it => it.s.material.color.setHex(c)); },
      fire(pos, spread = 6) {
        items.forEach(it => {
          it.s.position.copy(pos);
          it.v.set(Math.random() * 2 - 1, Math.random() * 1.4 - .3, Math.random() * 2 - 1).normalize().multiplyScalar(spread * (.4 + Math.random() * .8));
          it.life = it.max = .9 + Math.random() * .6; it.s.visible = true;
        });
      },
      update(dt) {
        items.forEach(it => {
          if (it.life <= 0) return;
          it.life -= dt;
          if (it.life <= 0) { it.s.visible = false; return; }
          it.s.position.addScaledVector(it.v, dt); it.v.multiplyScalar(1 - dt * 1.2);
          it.s.material.opacity = clamp(it.life / it.max) * .9;
        });
      }
    };
  }

  /* ========================================================================
     SCENES  — each returns { group, pose:{p,l,s} | camFn, update(t,dt,time), enter? }
     pose.p = camera position, pose.l = look-at, pose.s = sideways shift so
     the 3D subject sits beside the text panel.
     ======================================================================== */

  /* 01 — INTRO: luminous hub, orbiting block ring, floating network */
  function sceneIntro() {
    const g = new THREE.Group(); addFloor(g, -9);
    const hub = new THREE.Group(); g.add(hub);
    const shell = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.6, 1)), new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: .75 }));
    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 2), new THREE.MeshStandardMaterial({ color: C.ice, emissive: C.cyan, emissiveIntensity: 1.8, roughness: .25 }));
    hub.add(shell, core, glowSprite(C.cyan, 13, .75));
    const ring = new THREE.Group(); ring.rotation.set(.5, 0, .15); g.add(ring);
    const N = 10, R = 8, blocks = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      const b = makeBlock(1.6, i % 3 === 0 ? C.violet : C.cyan);
      b.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); ring.add(b); blocks.push(b);
    }
    for (let i = 0; i < N; i++) ring.add(linkMesh(blocks[i].position, blocks[(i + 1) % N].position, C.cyan, .06, .8));
    const net = makeNetwork({ count: 34, shape: 'sphere', min: 11, radius: 16, linkDist: 9, color: C.blue, nodeSize: .22, seed: 3 });
    g.add(net.group);
    return {
      group: g, pose: { p: [0, 3, 27], l: [0, 0, 0], s: 7 },
      update(t, dt, time) {
        hub.rotation.y += dt * .3; hub.rotation.x += dt * .12; ring.rotation.y += dt * .14;
        blocks.forEach(b => { b.rotation.y += dt * .6; b.rotation.x += dt * .25; });
        core.scale.setScalar(1 + Math.sin(time * 2) * .07);
        net.update(t, dt);
      }
    };
  }

  /* 02 — WHAT IS BLOCKCHAIN: rotating chain + communicating nodes */
  function sceneWhat() {
    const g = new THREE.Group(); addFloor(g, -9);
    const tilt = new THREE.Group(); tilt.rotation.set(.38, 0, -.12); g.add(tilt);
    const spin = new THREE.Group(); tilt.add(spin);
    const N = 9, R = 6.4, blocks = [];
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2;
      const b = makeBlock(2, i % 2 ? C.cyan : C.blue);
      b.position.set(Math.cos(a) * R, 0, Math.sin(a) * R); b.rotation.y = -a; spin.add(b); blocks.push(b);
    }
    for (let i = 0; i < N; i++) {
      const a = (i + .5) / N * Math.PI * 2;
      const t = new THREE.Mesh(geo('lnk', () => new THREE.TorusGeometry(.85, .1, 10, 28)),
        new THREE.MeshStandardMaterial({ color: C.ice, emissive: C.cyan, emissiveIntensity: .9, metalness: .8, roughness: .25 }));
      t.position.set(Math.cos(a) * R, 0, Math.sin(a) * R);
      if (i % 2 === 0) t.rotation.y = Math.PI / 2 - a; else t.rotation.x = Math.PI / 2;
      spin.add(t);
    }
    const net = makeNetwork({ count: 18, shape: 'sphere', min: 10, radius: 13, linkDist: 12, color: C.cyan, nodeSize: .38, seed: 12 });
    spin.add(net.group);
    const pts = [];
    net.nodes.forEach(n => {
      let best = null, bd = 1e9;
      blocks.forEach(b => { const d = b.position.distanceTo(n.p); if (d < bd) { bd = d; best = b; } });
      pts.push(n.p.clone(), best.position.clone());
    });
    spin.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: C.blue, transparent: true, opacity: .35 })));
    return {
      group: g, pose: { p: [0, 4, 29], l: [0, 0, 0], s: 7 },
      update(t, dt, time) {
        spin.rotation.y += dt * .2;
        blocks.forEach((b, i) => { b.userData.core.material.emissiveIntensity = 1.1 + Math.sin(time * 2 + i) * .5; });
        net.setLit(i => .45 + .45 * Math.sin(time * 1.6 + i * 1.3));
        net.update(t, dt);
      }
    };
  }

  /* 03 — TRANSACTION INITIATION: ALICE -> TRANSACTION -> BOB */
  function sceneInit() {
    const g = new THREE.Group(); addFloor(g, -7);
    const A = v3(-9, 0, 0), B = v3(9, 0, 0);
    function terminal(pos, label, color) {
      const t = new THREE.Group(); t.position.copy(pos);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.7, .5, 40), new THREE.MeshStandardMaterial({ color: C.ocean, metalness: .8, roughness: .3, emissive: color, emissiveIntensity: .12 }));
      base.position.y = -3.3; base.castShadow = true; base.receiveShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(2.1, .06, 10, 64), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .9 }));
      ring.rotation.x = Math.PI / 2; ring.position.y = -3;
      const body = new THREE.Mesh(new THREE.OctahedronGeometry(1.5), new THREE.MeshPhysicalMaterial({ color: C.ocean, metalness: .6, roughness: .15, clearcoat: 1, emissive: color, emissiveIntensity: .35, transparent: true, opacity: .88 }));
      body.castShadow = true;
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(1.75)), new THREE.LineBasicMaterial({ color, transparent: true, opacity: .6 }));
      const glow = glowSprite(color, 7, .5);
      const lab = textSprite(label, { w: 512, h: 128, size: 70, scale: 5, weight: 700, glow: hex(color) }); lab.position.y = 3.3;
      t.add(base, ring, body, wire, glow, lab); g.add(t);
      return { t, ring, body, wire, glow };
    }
    const a = terminal(A, 'ALICE', C.cyan), b = terminal(B, 'BOB', C.violet);

    const cardCt = canvasTex(512, 300, (x, w, h) => {
      rrect(x, 6, 6, w - 12, h - 12, 22); x.fillStyle = 'rgba(8,30,58,.9)'; x.fill(); x.lineWidth = 4; x.strokeStyle = hex(C.cyan); x.stroke();
      x.textBaseline = 'middle'; x.textAlign = 'left';
      x.font = `600 30px ${MONO}`; x.fillStyle = hex(C.cyan); x.fillText('TRANSACTION', 36, 52);
      x.font = `500 34px ${MONO}`; x.fillStyle = '#F2F6FA';
      x.fillText('FROM    Alice', 36, 120); x.fillText('TO      Bob', 36, 170); x.fillText('AMOUNT  1.5 COIN', 36, 220); x.fillStyle = '#8fb4c9'; x.fillText('FEE     0.0001', 36, 262);
    });
    const card = new THREE.Group(); card.position.set(0, 2.6, 0);
    card.add(new THREE.Mesh(new THREE.PlaneGeometry(4.4, 2.58), new THREE.MeshBasicMaterial({ map: cardCt.tex, transparent: true, side: THREE.DoubleSide })));
    const cardGlow = glowSprite(C.cyan, 9, .35); card.add(cardGlow); g.add(card);

    const coin = new THREE.Mesh(new THREE.CylinderGeometry(.6, .6, .18, 40), new THREE.MeshStandardMaterial({ color: C.cyan, emissive: C.cyan, emissiveIntensity: 1.2, metalness: .9, roughness: .2 }));
    coin.rotation.x = Math.PI / 2;
    const tok = new THREE.Group(); tok.add(coin, glowSprite(C.cyan, 3.2, .9)); g.add(tok);
    const trail = []; for (let k = 0; k < 12; k++) { const s = glowSprite(C.cyan, 1.4 - k * .08, .5); g.add(s); trail.push(s); }
    const path = new THREE.CatmullRomCurve3([v3(-9, 1.2, 0), v3(-5, 4.2, 1.5), v3(0, 2.6, .9), v3(5, 4.2, 1.5), v3(9, 1.2, 0)]);
    const net = makeNetwork({ count: 28, shape: 'box', size: [46, 14, 8], center: v3(0, 2, -9), linkDist: 9, color: C.blue, nodeSize: .2, seed: 11 });
    g.add(net.group);
    const T = 8;
    return {
      group: g, pose: { p: [0, 3.5, 29], l: [0, 1.5, 0], s: 6 },
      update(t, dt, time) {
        const u = (t % T) / T;
        const cs = easeOut(u / .12); card.scale.setScalar(.01 + cs * .99); card.position.y = 2.6 + Math.sin(time * 1.4) * .15;
        cardGlow.material.opacity = .3 + Math.sin(time * 3) * .1;
        const tp = smooth(.14, .86, u);
        tok.visible = u > .13 && u < .9; tok.position.copy(path.getPoint(tp)); tok.rotation.y = time * 5;
        trail.forEach((s, k) => { s.position.copy(path.getPoint(clamp(tp - (k + 1) * .018))); s.material.opacity = tok.visible ? (1 - k / 12) * .55 : 0; });
        const fa = (1 - smooth(.1, .3, u)) * smooth(0, .1, u);
        a.glow.material.opacity = .5 + fa * .5; a.ring.scale.setScalar(1 + fa * .2);
        const fb = smooth(.84, .9, u) * (1 - smooth(.9, 1, u));
        b.glow.material.opacity = .5 + fb * .5; b.ring.scale.setScalar(1 + fb * .25); b.body.material.emissiveIntensity = .35 + fb * 1.6;
        a.body.rotation.y += dt * .8; b.body.rotation.y -= dt * .8; a.wire.rotation.y += dt * .8; b.wire.rotation.y -= dt * .8;
        net.update(t, dt);
      }
    };
  }

  /* 04 — SIGNATURE & BROADCAST: lock, key, signature ribbon, network wave */
  function sceneSign() {
    const g = new THREE.Group(); addFloor(g, -8);
    const L = v3(-7, 0, 0), T = 11;
    const metal = new THREE.MeshPhysicalMaterial({ color: 0x2a8fb0, metalness: 1, roughness: .28, clearcoat: 1, clearcoatRoughness: .15 });
    const lock = new THREE.Group(); lock.position.copy(L);
    const bgeo = new THREE.BoxGeometry(3.4, 2.8, 1.4);
    const body = new THREE.Mesh(bgeo, metal); body.position.y = -.9; body.castShadow = true;
    body.add(new THREE.LineSegments(new THREE.EdgesGeometry(bgeo), new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: .5 })));
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(1.0, .26, 16, 40, Math.PI), metal); shackle.position.y = .5; shackle.castShadow = true;
    const dark = new THREE.MeshBasicMaterial({ color: 0x020a14 });
    const kh = new THREE.Mesh(new THREE.CircleGeometry(.24, 24), dark); kh.position.set(0, -.7, .71);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(.12, .5, .02), dark); slot.position.set(0, -1.1, .71);
    const lockGlow = glowSprite(C.cyan, 9, .35); lockGlow.position.y = -.8;
    lock.add(body, shackle, kh, slot, lockGlow); g.add(lock);

    // Private key (violet)
    const keyMat = new THREE.MeshStandardMaterial({ color: C.violet, emissive: C.violet, emissiveIntensity: .5, metalness: .9, roughness: .25 });
    const key = new THREE.Group();
    const head = new THREE.Mesh(new THREE.TorusGeometry(.55, .14, 12, 32), keyMat); head.position.z = 2.4;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, 2.4, 12), keyMat); shaft.rotation.x = Math.PI / 2; shaft.position.z = 1.2;
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(.4, .16, .2), keyMat); t1.position.set(0, -.2, .3);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(.3, .16, .2), keyMat); t2.position.set(0, -.2, .75);
    key.add(head, shaft, t1, t2, glowSprite(C.violet, 3.5, .5)); g.add(key);
    const keyLab = labelSprite('PRIVATE KEY', C.violet, 4.6); keyLab.position.set(L.x + 4.2, 1.6, 2); g.add(keyLab);

    // Signature ribbon
    const sp = [];
    for (let k = 0; k <= 36; k++) sp.push(v3(L.x - 3.5 + k * .28, -5.2 + Math.sin(k * .75) * .55 * (1 - k / 60) + Math.sin(k * .23) * .4, 1.2));
    const sigCurve = new THREE.CatmullRomCurve3(sp);
    const sigGeo = new THREE.TubeGeometry(sigCurve, 180, .07, 6, false);
    const per = Math.floor(sigGeo.index.count / 180);
    const sig = new THREE.Mesh(sigGeo, new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: .95, blending: THREE.AdditiveBlending, depthWrite: false }));
    const pen = glowSprite(C.cyan, 2.2, .95);
    g.add(sig, pen);
    const sigLab = labelSprite('DIGITAL SIGNATURE', C.cyan, 6); sigLab.position.set(L.x, -6.6, 1.2); g.add(sigLab);

    // Network + packet
    const net = makeNetwork({ count: 30, shape: 'box', size: [13, 12, 9], center: v3(5, 0, -1), linkDist: 5, color: C.cyan, nodeSize: .28, seed: 5 });
    g.add(net.group);
    let origin = 0; net.nodes.forEach((n, i) => { if (n.p.x < net.nodes[origin].p.x) origin = i; });
    const dist = net.bfs(origin), maxD = Math.max.apply(null, dist);
    const packet = new THREE.Group();
    packet.add(new THREE.Mesh(new THREE.BoxGeometry(1, .62, .1), new THREE.MeshBasicMaterial({ color: C.cyan })), glowSprite(C.cyan, 3, .8)); g.add(packet);
    const sigEnd = sp[sp.length - 1];

    return {
      group: g, pose: { p: [0, 3, 28], l: [0, -.5, 0], s: 7 },
      update(t, dt, time) {
        const u = (t % T) / T;
        // key flies in, turns, then vanishes
        const d = u < .16 ? 5 * (1 - easeOut(u / .16)) : 0;
        key.position.set(L.x, L.y - .7, .8 + d);
        key.rotation.z = easeInOut((u - .17) / .1) * Math.PI / 2;
        key.visible = u < .3; keyLab.material.opacity = u < .3 ? 1 : 0;
        shackle.position.y = .5 + .55 * (1 - smooth(.2, .27, u));
        lockGlow.material.color.setHex(u > .27 ? C.ok : C.cyan); lockGlow.material.opacity = .35 + (smooth(.26, .3, u) * (1 - smooth(.3, .45, u))) * .5;
        // signature draws
        const prog = smooth(.3, .52, u);
        sigGeo.setDrawRange(0, Math.floor(prog * 180) * per);
        pen.position.copy(sigCurve.getPoint(prog)); pen.visible = prog > 0 && prog < 1;
        sigLab.material.opacity = u > .3 ? 1 : 0; sig.visible = u > .29;
        // packet leaves the sender
        const pp = smooth(.54, .64, u);
        packet.visible = u > .54 && u < .65;
        packet.position.lerpVectors(sigEnd, net.nodes[origin].p, pp); packet.position.y += Math.sin(pp * Math.PI) * 2;
        // broadcast wave
        const wt = clamp((u - .64) / .3) * (maxD + 1.4), fade = 1 - smooth(.95, 1, u);
        net.setLit(i => (u < .64 ? .12 : smooth(dist[i] - .9, dist[i], wt) * fade + .12));
        net.update(t, dt);
      }
    };
  }

  /* 05 — TRANSACTION VERIFICATION: scanning gate, valid vs invalid */
  function sceneVerify() {
    const g = new THREE.Group(); addFloor(g, -7);
    const GX = -1.5, T = 8;
    for (let i = 0; i < 4; i++) {
      const f = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(.12, 6.2, 5.4)), new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: .35 + i * .18 }));
      f.position.set(GX - 1.2 + i * .8, 0, 0); g.add(f);
    }
    const gateGlow = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 6.2), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: .07, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    gateGlow.rotation.y = Math.PI / 2; gateGlow.position.x = GX; g.add(gateGlow);
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(5.4, .18), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: .9, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    beam.rotation.y = Math.PI / 2; beam.position.x = GX; g.add(beam);
    const gl = glowSprite(C.cyan, 9, .35); gl.position.x = GX; g.add(gl);
    const lab = labelSprite('SIGNATURE · RULES · FUNDS', C.cyan, 9); lab.position.set(GX, 4.8, 0); g.add(lab);

    const padOk = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 2.2, .35, 40), new THREE.MeshStandardMaterial({ color: C.ocean, metalness: .8, roughness: .3, emissive: C.ok, emissiveIntensity: .25 }));
    padOk.position.set(11, 1.2, 0); g.add(padOk);
    const ringOk = new THREE.Mesh(new THREE.TorusGeometry(1.9, .05, 8, 48), new THREE.MeshBasicMaterial({ color: C.ok })); ringOk.rotation.x = Math.PI / 2; ringOk.position.set(11, 1.4, 0); g.add(ringOk);
    const labOk = labelSprite('ACCEPTED', C.ok, 5); labOk.position.set(11, 5.2, 0); g.add(labOk);
    const ringBad = new THREE.Mesh(new THREE.TorusGeometry(2.1, .05, 8, 48), new THREE.MeshBasicMaterial({ color: C.bad })); ringBad.rotation.x = Math.PI / 2; ringBad.position.set(6, -6.8, 0); g.add(ringBad);
    const labBad = labelSprite('REJECTED', C.bad, 5); labBad.position.set(6, -4.4, 0); g.add(labBad);

    function makeCard(title, valid) {
      const grp = new THREE.Group();
      const baseM = new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: .9, side: THREE.DoubleSide });
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), baseM);
      const ct = canvasTex(256, 160, (x, w, h) => { x.fillStyle = '#04101f'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 34px ${MONO}`; x.fillText(title, w / 2, 60); x.font = `500 26px ${MONO}`; x.fillText('1.5 COIN', w / 2, 108); });
      const txt = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshBasicMaterial({ map: ct.tex, transparent: true, side: THREE.DoubleSide })); txt.position.z = .01;
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(2.4, 1.5)), new THREE.LineBasicMaterial({ color: C.ice }));
      const glow = glowSprite(C.cyan, 5, .45);
      grp.add(plane, txt, edge, glow); grp.rotation.y = .45; g.add(grp);
      return { g: grp, baseM, glow, edge, valid, burst: makeBurst(g, valid ? C.ok : C.bad, 22), fired: false };
    }
    const cards = [makeCard('TX #A1', true), makeCard('TX #B2', false)];

    return {
      group: g, pose: { p: [-12, 5.2, 25], l: [0, 3.2, 0], s: 0 },
      update(t, dt, time) {
        beam.position.y = Math.sin(time * 3) * 2.8; gl.material.opacity = .3 + Math.abs(Math.sin(time * 3)) * .2;
        ringOk.scale.setScalar(1 + Math.sin(time * 3) * .04); ringBad.scale.setScalar(1 + Math.sin(time * 3 + 1) * .04);
        cards.forEach((c, i) => {
          const u = ((t / T) + i * .5) % 1, verdict = c.valid ? C.ok : C.bad;
          let x = 0, y = 0, rot = 0, sc = 1, op = 1, mix = 0;
          if (u < .1) c.fired = false;
          if (u < .38) { x = lerp(-14, GX - 2.6, easeOut(u / .38)); y = Math.sin(u * 9) * .15; }
          else if (u < .58) { const p = (u - .38) / .2; x = lerp(GX - 2.6, GX + 1.2, easeInOut(p)); y = Math.sin(u * 9) * .15; mix = smooth(.3, .9, p); if (!c.valid) op = .65 + .35 * Math.sin(time * 40); }
          else {
            const p = (u - .58) / .42; mix = 1;
            if (c.valid) { x = lerp(GX + 1.2, 11, easeInOut(p)); y = lerp(0, 3.2, easeOut(p)); sc = lerp(1, .85, p); op = 1 - smooth(.92, 1, p); if (p > .93 && !c.fired) { c.fired = true; c.burst.fire(v3(11, 3.2, 0)); } }
            else { x = lerp(GX + 1.2, 6, p * .9); y = -Math.pow(p, 2) * 6.6; rot = p * 5; op = 1 - smooth(.8, 1, p); if (p > .8 && !c.fired) { c.fired = true; c.burst.fire(v3(6, -6.3, 0)); } }
          }
          TMPC1.setHex(C.cyan); TMPC2.setHex(verdict); TMPC1.lerp(TMPC2, mix);
          c.baseM.color.copy(TMPC1); c.edge.material.color.copy(TMPC1); c.glow.material.color.copy(TMPC1);
          c.baseM.opacity = .9 * op; c.glow.material.opacity = .45 * op;
          c.g.position.set(x, y, 0); c.g.rotation.z = rot; c.g.scale.setScalar(sc); c.g.visible = op > .02;
          c.burst.update(dt);
        });
      }
    };
  }

  /* 06 — BLOCK CREATION: transaction cards fly into a transparent block */
  function sceneBlock() {
    const g = new THREE.Group(); addFloor(g, -9);
    const BX = 2, T = 14;
    const big = makeBlock(6.6, C.cyan, { opacity: .14 }); big.position.set(BX, 0, 0); g.add(big);
    big.userData.core.scale.setScalar(.001);
    const cards = [];
    let j = 0;
    for (let ix = -1; ix <= 1; ix += 2) for (let iy = -1; iy <= 1; iy += 2) for (let iz = -1; iz <= 1; iz += 2) {
      const m = new THREE.Mesh(geo('card', () => new THREE.BoxGeometry(1.5, .9, .14)), new THREE.MeshStandardMaterial({ color: C.ocean, emissive: C.cyan, emissiveIntensity: .55, metalness: .7, roughness: .3 }));
      m.add(new THREE.LineSegments(geo('cardE', () => new THREE.EdgesGeometry(new THREE.BoxGeometry(1.5, .9, .14))), new THREE.LineBasicMaterial({ color: C.cyan })));
      m.castShadow = true; g.add(m);
      cards.push({ m, start: v3(-9, lerp(-4, 5, j / 7), (j % 3 - 1) * 2.5), slot: v3(BX + ix * 1.5, iy * 1.5, iz * 1.5), s: .6 + j * .6 });
      j++;
    }
    const fields = [
      { t: 'PREVIOUS BLOCK HASH', v: '00000a3f…c91e', y: 2.6, col: C.cyan, at: 6.8 },
      { t: 'TIMESTAMP', v: '2026-12-08 10:00 UTC', y: 0, col: C.violet, at: 7.6 },
      { t: 'MERKLE ROOT', v: '7c1e4b…d09a', y: -2.6, col: C.ok, at: 8.4 }
    ].map(f => {
      const ct = canvasTex(640, 200, (x, w, h) => {
        rrect(x, 4, 4, w - 8, h - 8, 22); x.fillStyle = 'rgba(8,30,58,.88)'; x.fill(); x.lineWidth = 4; x.strokeStyle = hex(f.col); x.stroke();
        x.textAlign = 'left'; x.textBaseline = 'middle'; x.font = `600 30px ${MONO}`; x.fillStyle = hex(f.col); x.fillText(f.t, 32, 62);
        x.font = `600 40px ${MONO}`; x.fillStyle = '#F2F6FA'; x.fillText(f.v, 32, delta(h));
      });
      function delta(h) { return h * .68; }
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.75), new THREE.MeshBasicMaterial({ map: ct.tex, transparent: true, opacity: 0, depthWrite: false }));
      mesh.position.set(11, f.y, 0);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([v3(BX + 3.3, f.y, 0), v3(8.2, f.y, 0)]), new THREE.LineBasicMaterial({ color: f.col, transparent: true, opacity: 0 }));
      g.add(mesh, line);
      return Object.assign(f, { mesh, line });
    });
    const exLab = labelSprite('EXAMPLE FIELDS', C.cyan, 4.2); exLab.position.set(11, 4.6, 0); g.add(exLab);

    return {
      group: g, pose: { p: [0, 3, 27], l: [0, 0, 0], s: 6 },
      update(t, dt, time) {
        const tt = t % T, end = 1 - smooth(13, 13.9, tt);
        big.rotation.y = Math.sin(time * .4) * .25;
        cards.forEach((c, i) => {
          const p = clamp((tt - c.s) / 1.5), e = easeInOut(p);
          const mid = v3((c.start.x + c.slot.x) / 2, Math.max(c.start.y, c.slot.y) + 4, 3);
          c.m.position.set(
            (1 - e) * (1 - e) * c.start.x + 2 * (1 - e) * e * mid.x + e * e * c.slot.x,
            (1 - e) * (1 - e) * c.start.y + 2 * (1 - e) * e * mid.y + e * e * c.slot.y,
            (1 - e) * (1 - e) * c.start.z + 2 * (1 - e) * e * mid.z + e * e * c.slot.z);
          c.m.rotation.y = (1 - e) * 1.2; c.m.rotation.z = Math.sin(time + i) * .05 * (1 - e);
          c.m.scale.setScalar((tt >= c.s ? lerp(1.3, .72, e) : .001) * end + .0001);
        });
        const sealed = smooth(5.5, 6.6, tt) * end;
        big.userData.core.scale.setScalar(.001 + sealed); big.userData.body.material.opacity = .14 + sealed * .16;
        big.userData.glow.material.opacity = .3 + sealed * .5 + Math.sin(time * 3) * .05;
        fields.forEach(f => {
          const k = smooth(f.at, f.at + .7, tt) * end;
          f.mesh.material.opacity = k; f.line.material.opacity = k * .8; f.mesh.scale.setScalar(.9 + k * .1);
        });
        exLab.material.opacity = smooth(6.8, 7.6, tt) * end;
      }
    };
  }

  /* 07 — CONSENSUS: split screen, Proof of Work vs Proof of Stake */
  function sceneConsensus() {
    const g = new THREE.Group(); addFloor(g, -8);
    const div = new THREE.Mesh(new THREE.PlaneGeometry(.07, 17), new THREE.MeshBasicMaterial({ color: C.ice, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
    const dg = glowSprite(C.cyan, 1, .35); dg.scale.set(5, 22, 1); g.add(div, dg);

    /* ---- Proof of Work (left, cyan/blue) ---- */
    const pow = new THREE.Group(); pow.position.x = -10; g.add(pow);
    const puzzle = new THREE.Mesh(new THREE.IcosahedronGeometry(1.7, 0), new THREE.MeshStandardMaterial({ color: C.ice, emissive: C.cyan, emissiveIntensity: 1.2, flatShading: true, metalness: .5, roughness: .3 }));
    puzzle.castShadow = true;
    const pw = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(2.4, 1)), new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: .6 }));
    pow.add(puzzle, pw, glowSprite(C.cyan, 9, .5));
    const orbit = new THREE.Group(); orbit.rotation.x = .45; pow.add(orbit);
    const miners = [], beams = [];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), new THREE.MeshStandardMaterial({ color: C.ocean, metalness: .7, roughness: .3, emissive: C.blue, emissiveIntensity: .8 }));
      m.position.set(Math.cos(a) * 4.6, 0, Math.sin(a) * 4.6); m.castShadow = true; orbit.add(m); miners.push(m);
      const bl = new THREE.Line(new THREE.BufferGeometry().setFromPoints([m.position.clone(), v3(0, 0, 0)]), new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: .5 }));
      orbit.add(bl); beams.push(bl);
    }
    const tick = canvasTex(768, 160, () => {});
    const tickSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: tick.tex, transparent: true, depthWrite: false }));
    tickSpr.scale.set(7.2, 7.2 * 160 / 768, 1); tickSpr.position.set(0, 5.6, 0); pow.add(tickSpr);
    const hexs = () => Array.from({ length: 6 }, () => '0123456789abcdef'[(Math.random() * 16) | 0]).join('');
    function drawTick(ok) {
      tick.redraw((x, w, h) => {
        rrect(x, 4, 4, w - 8, h - 8, 18); x.fillStyle = 'rgba(8,30,58,.82)'; x.fill(); x.lineWidth = 3; x.strokeStyle = ok ? hex(C.ok) : hex(C.cyan); x.stroke();
        x.textAlign = 'left'; x.textBaseline = 'middle'; x.font = `600 34px ${MONO}`;
        x.fillStyle = '#8fdde6'; x.fillText('TARGET  0000…', 34, 50);
        x.fillStyle = ok ? hex(C.ok) : '#F2F6FA'; x.fillText('HASH    ' + (ok ? '0000' + hexs().slice(0, 2) : hexs()) + '…', 34, 108);
      });
    }
    drawTick(false);
    let tickT = 0;

    /* ---- Proof of Stake (right, violet) ---- */
    const pos = new THREE.Group(); pos.position.x = 10; g.add(pos);
    const ringG = new THREE.Mesh(new THREE.TorusGeometry(4.6, .05, 8, 80), new THREE.MeshBasicMaterial({ color: C.violet, transparent: true, opacity: .7 }));
    ringG.rotation.x = Math.PI / 2; ringG.position.y = -4; pos.add(ringG);
    const vals = [], hs = [2.4, 3.4, 1.8, 3.0, 2.2, 3.6];
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, h = hs[i];
      const stack = new THREE.Group(); stack.position.set(Math.cos(a) * 4.6, -4, Math.sin(a) * 4.6);
      const col = new THREE.Mesh(new THREE.CylinderGeometry(.62, .62, h, 24), new THREE.MeshStandardMaterial({ color: 0x3b3a8f, metalness: .85, roughness: .3, emissive: C.violet, emissiveIntensity: .25 }));
      col.position.y = h / 2; col.castShadow = true; stack.add(col);
      for (let k = 1; k < h / .35; k++) {
        const r = new THREE.Mesh(geo('coinR', () => new THREE.TorusGeometry(.62, .025, 6, 24)), new THREE.MeshBasicMaterial({ color: 0xb0a8ff, transparent: true, opacity: .8 }));
        r.rotation.x = Math.PI / 2; r.position.y = k * .35; stack.add(r);
      }
      const mk = new THREE.Mesh(new THREE.OctahedronGeometry(.6), new THREE.MeshStandardMaterial({ color: C.ice, emissive: C.violet, emissiveIntensity: .6, metalness: .5, roughness: .3 }));
      mk.position.y = h + .9; const gl = glowSprite(C.violet, 3.2, .4); gl.position.y = h + .9;
      stack.add(mk, gl); pos.add(stack);
      vals.push({ mk, gl, top: v3(Math.cos(a) * 4.6, -4 + h + .9, Math.sin(a) * 4.6) });
    }
    const prop = makeBlock(1.7, C.violet); prop.position.set(0, .2, 0); pos.add(prop);
    const beam = linkMesh(vals[0].top, prop.position, C.violet, .09, .9); pos.add(beam);
    const order = [2, 5, 1, 4, 0, 3];

    return {
      group: g, pose: { p: [0, -1.2, 31], l: [0, -1.2, 0], s: 0 },
      update(t, dt, time) {
        puzzle.rotation.x += dt * 1.6; puzzle.rotation.y += dt * 2.2; pw.rotation.y -= dt * .7;
        puzzle.material.emissiveIntensity = .9 + Math.random() * .6;
        orbit.rotation.y += dt * .9;
        miners.forEach(m => { m.rotation.x += dt * 1.2; m.rotation.y += dt * .8; });
        beams.forEach(b => { b.material.opacity = .2 + Math.random() * .5; });
        tickT += dt;
        if (tickT > .12) { tickT = 0; drawTick((t % 5) > 4.2); }
        const s = order[Math.floor(t / 2.4) % 6];
        vals.forEach((v, i) => {
          const on = i === s;
          v.mk.material.emissiveIntensity = on ? 2.2 : .5; v.mk.scale.setScalar(on ? 1.35 : 1);
          v.gl.material.opacity = on ? .95 : .3; v.mk.rotation.y += dt * (on ? 2 : .6);
        });
        setLink(beam, vals[s].top, prop.position); beam.material.opacity = .5 + .4 * Math.sin(time * 6);
        prop.rotation.y += dt * .5;
      }
    };
  }

  /* 08 — BLOCK VALIDATION & ACCEPTANCE: broadcast -> rules -> consensus -> verdict */
  function sceneValidate() {
    const g = new THREE.Group(); addFloor(g, -7);
    const X0 = -13.5, XS = -5, XC = 3, XE = 11.5, T = 12.5;
    const blk = makeBlock(2.2, C.cyan); g.add(blk);
    const rings = [];
    for (let i = 0; i < 3; i++) {
      const r = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 48), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      r.position.set(X0, 0, 0); g.add(r); rings.push(r);
    }
    const origin = makeNetwork({ count: 12, shape: 'sphere', min: 3.2, radius: 5.2, linkDist: 6.5, color: C.cyan, nodeSize: .22, seed: 9, center: v3(X0, 0, 0) });
    g.add(origin.group);

    const sc1 = new THREE.Mesh(new THREE.TorusGeometry(2.6, .07, 10, 64), new THREE.MeshBasicMaterial({ color: C.cyan })); sc1.position.set(XS, 0, 0);
    const sc2 = new THREE.Mesh(new THREE.TorusGeometry(2.1, .04, 8, 64), new THREE.MeshBasicMaterial({ color: C.blue, transparent: true, opacity: .8 })); sc2.position.set(XS, 0, 0);
    const sweep = new THREE.Mesh(new THREE.PlaneGeometry(5.2, .12), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    sweep.position.set(XS, 0, .05);
    g.add(sc1, sc2, sweep);
    const dots = [];
    for (let k = 0; k < 3; k++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(.32, 16, 12), new THREE.MeshStandardMaterial({ color: C.ice, emissive: C.ocean, emissiveIntensity: .6 }));
      d.position.set(XS - 1.3 + k * 1.3, 3.9, 0); g.add(d); dots.push(d);
    }
    const lab1 = labelSprite('RULES CHECK', C.cyan, 5); lab1.position.set(XS, 5.3, 0);
    const lab2 = labelSprite('CONSENSUS', C.cyan, 5); lab2.position.set(XC, 5.8, 0);
    g.add(lab1, lab2);

    const cNodes = [];
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      const n = new THREE.Mesh(new THREE.SphereGeometry(.34, 16, 12), new THREE.MeshStandardMaterial({ color: C.ice, emissive: C.ocean, emissiveIntensity: .5 }));
      n.position.set(XC + Math.cos(a) * 3.3, Math.sin(a) * 3.3, 0); g.add(n); cNodes.push(n);
    }
    const cRing = new THREE.Mesh(new THREE.TorusGeometry(3.3, .04, 8, 80), new THREE.MeshBasicMaterial({ color: C.blue, transparent: true, opacity: .7 })); cRing.position.x = XC; g.add(cRing);

    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.6, .4, 40), new THREE.MeshStandardMaterial({ color: C.ocean, metalness: .8, roughness: .3, emissive: C.ok, emissiveIntensity: .15 })); pad.position.set(XE, -2.1, 0);
    const padRing = new THREE.Mesh(new THREE.TorusGeometry(2.2, .05, 8, 56), new THREE.MeshBasicMaterial({ color: C.ok })); padRing.rotation.x = Math.PI / 2; padRing.position.set(XE, -1.85, 0);
    g.add(pad, padRing);
    const labAcc = labelSprite('ACCEPTED', C.ok, 5); labAcc.position.set(XE, 3.4, 0); labAcc.material.opacity = 0;
    const labRej = labelSprite('REJECTED', C.bad, 5); labRej.position.set(XS + 1.5, -4.8, 0); labRej.material.opacity = 0;
    g.add(labAcc, labRej);
    const burstOk = makeBurst(g, C.ok, 30), burstBad = makeBurst(g, C.bad, 26);
    let flagOk = false, flagBad = false, lastStage = -1, lastRej = null;

    return {
      group: g, pose: { p: [0, 5, 31], l: [0, 3, 0], s: 0 },
      update(t, dt, time) {
        const loop = Math.floor(t / T), reject = loop % 2 === 1, u = (t % T) / T;
        let x = X0, y = 0, sc = 1, rot = 0, col = C.cyan, stage = 1;
        if (u < .04) sc = smooth(0, .04, u);
        if (u < .22) { x = lerp(X0, XS, easeInOut(u / .22)); }
        else if (u < .46) { x = XS; stage = 2; }
        else if (!reject) {
          if (u < .72) { x = lerp(XS, XC, easeInOut((u - .46) / .26)); stage = 3; }
          else { x = lerp(XC, XE, easeInOut((u - .72) / .2)); stage = u > .92 ? 4 : 3; }
          col = u > .88 ? C.ok : C.cyan;
        } else {
          const p = clamp((u - .46) / .34); stage = 4; x = XS + p * 1.5; y = -Math.pow(p, 2) * 4.6; rot = p * 3; col = C.bad; sc = 1 - smooth(.8, 1, p);
        }
        if (reject && u > .41 && u < .46) col = C.bad;
        blk.position.set(x, y, 0); blk.rotation.set(time * .4, time * .6, rot); blk.scale.setScalar(Math.max(.001, sc)); tintBlock(blk, col);

        // broadcast rings
        rings.forEach((r, k) => {
          const f = (t * 1.1 + k / 3) % 1;
          r.scale.setScalar(1 + f * 5); r.material.opacity = u < .22 ? (1 - f) * .6 : 0;
        });
        origin.setLit(i => (stage === 1 ? .6 + .4 * Math.sin(time * 4 + i) : .15)); origin.update(t, dt);
        // scanner
        const scanning = u > .22 && u < .46;
        sc1.rotation.z += dt; sc2.rotation.z -= dt * 1.5; sweep.position.y = Math.sin(time * 4) * 2.4; sweep.material.opacity = scanning ? .9 : 0;
        dots.forEach((d, k) => {
          const th = [.28, .34, .40][k], on = u >= th && !(u < .22);
          const c = on ? (reject && k === 2 ? C.bad : C.ok) : C.ocean;
          d.material.emissive.setHex(c); d.material.emissiveIntensity = on ? 1.8 : .5;
        });
        // consensus nodes light up as votes arrive
        const votes = (!reject && u > .5) ? clamp((u - .5) / .2) * 8 : 0;
        cNodes.forEach((n, k) => { const on = k < votes; n.material.emissive.setHex(on ? C.ok : C.ocean); n.material.emissiveIntensity = on ? 1.8 : .5; });
        // verdicts
        if (u < .05) { flagOk = false; flagBad = false; }
        if (!reject && u > .9 && !flagOk) { flagOk = true; burstOk.fire(v3(XE, 0, 0)); }
        if (reject && u > .75 && !flagBad) { flagBad = true; burstBad.fire(v3(XS + 1.5, -4.2, 0)); }
        labAcc.material.opacity = !reject ? smooth(.9, .95, u) : 0;
        labRej.material.opacity = reject ? smooth(.55, .65, u) : 0;
        padRing.scale.setScalar(1 + (!reject ? smooth(.9, .95, u) * .2 : 0));
        burstOk.update(dt); burstBad.update(dt);
        if (App.UI && App.UI.setStage && (stage !== lastStage || reject !== lastRej)) { App.UI.setStage(stage, reject && stage === 4); lastStage = stage; lastRej = reject; }
      },
      enter() { lastStage = -1; }
    };
  }

  /* 09 — ADDING THE BLOCK: new block locks onto the chain via previous hash */
  function sceneAdd() {
    const g = new THREE.Group(); addFloor(g, -7);
    const hashes = ['00a1f4', '00c7e9', '0042b8', '00d93c', '00e5a7'], nums = [101, 102, 103, 104, 105];
    const xs = [-13.2, -6.6, 0, 6.6, 13.2], T = 11;

    function drawLabel(x, w, h, i, withPrev) {
      rrect(x, 4, 4, w - 8, h - 8, 26); x.fillStyle = 'rgba(6,22,42,.92)'; x.fill(); x.lineWidth = 5; x.strokeStyle = hex(i === 4 ? C.violet : C.cyan); x.stroke();
      x.textBaseline = 'middle'; x.textAlign = 'left';
      x.font = `700 50px ${FONT}`; x.fillStyle = '#F2F6FA'; x.fillText('BLOCK ' + nums[i], 36, 56);
      x.font = `600 26px ${MONO}`; x.fillStyle = '#8fb4c9'; x.fillText('PREV HASH', 36, 130);
      x.font = `600 40px ${MONO}`; x.fillStyle = (i === 4 && !withPrev) ? '#5d7a8f' : hex(0x9d95ff);
      x.fillText(i === 0 ? '000000…' : (i === 4 && !withPrev ? '… … …' : hashes[i - 1] + '…'), 36, 175);
      x.font = `600 26px ${MONO}`; x.fillStyle = '#8fb4c9'; x.fillText('HASH', 36, 236);
      x.font = `600 40px ${MONO}`; x.fillStyle = hex(C.cyan); x.fillText(hashes[i] + '…', 36, 281);
    }
    const blocks = [], labels = [];
    for (let i = 0; i < 5; i++) {
      const b = makeBlock(3, i === 4 ? C.violet : C.cyan, { opacity: .4 }); b.position.set(xs[i], 0, 0);
      const ct = canvasTex(512, 320, (x, w, h) => drawLabel(x, w, h, i, i !== 4));
      const lab = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 1.69), new THREE.MeshBasicMaterial({ map: ct.tex, transparent: true }));
      lab.position.z = 1.52; b.add(lab); g.add(b); blocks.push(b); labels.push(ct);
    }
    const links = [];
    for (let i = 0; i < 3; i++) { const l = linkMesh(v3(xs[i] + 1.5, 0, 0), v3(xs[i + 1] - 1.5, 0, 0), C.cyan, .12, .9); g.add(l); links.push(l); }
    const newLink = linkMesh(v3(xs[3] + 1.5, 0, 0), v3(xs[4] - 1.5, 0, 0), C.violet, .14, .95); g.add(newLink);
    const chip = textSprite(hashes[3] + '…', { w: 384, h: 96, size: 50, mono: true, color: '#9d95ff', glow: hex(C.violet), scale: 3.2 }); chip.visible = false; g.add(chip);
    const pulse = glowSprite(C.cyan, 2.2, .95); pulse.visible = false; g.add(pulse);
    const flash = glowSprite(C.violet, 7, 0); g.add(flash);
    let filled = true;
    const burst = makeBurst(g, C.violet, 24); let fired = false;

    return {
      group: g, pose: { p: [0, 5.5, 33], l: [0, 3, 0], s: 0 },
      update(t, dt, time) {
        const u = (t % T) / T, nb = blocks[4];
        const k = smooth(0, .06, u) * (1 - smooth(.95, 1, u));
        const p = easeInOut(u / .34);
        nb.position.set(xs[4], lerp(8.5, 0, p) + (u < .34 ? Math.sin(time * 2) * .2 * (1 - p) : 0), lerp(5, 0, p));
        nb.rotation.set(0, (1 - p) * 1.2, 0); nb.scale.setScalar(Math.max(.001, k));
        // link grows from the old block
        const lp = smooth(.36, .5, u), from = v3(xs[3] + 1.5, 0, 0), to = v3(lerp(xs[3] + 1.5, xs[4] - 1.5, lp), 0, 0);
        newLink.visible = lp > .01; if (newLink.visible) setLink(newLink, from, to);
        // previous-hash chip flies into the new block
        const cp = clamp((u - .42) / .16);
        chip.visible = cp > 0 && cp < 1;
        chip.position.set(lerp(xs[3], xs[4] - .2, easeInOut(cp)), lerp(-.7, -.2, cp) + Math.sin(cp * Math.PI) * 3, 2.2);
        if (u >= .58 && !filled) { labels[4].redraw((x, w, h) => drawLabel(x, w, h, 4, true)); filled = true; }
        if (u < .5 && filled) { labels[4].redraw((x, w, h) => drawLabel(x, w, h, 4, false)); filled = false; }
        const fl = smooth(.57, .59, u) * (1 - smooth(.59, .72, u));
        flash.position.set(xs[4] - 1.2, -.2, 1.8); flash.material.opacity = fl * .9;
        if (u < .5) fired = false;
        if (u >= .58 && !fired) { fired = true; burst.fire(v3(xs[4] - 1.5, 0, 1.5), 5); }
        burst.update(dt);
        // pulse travels along the whole chain
        const pp = smooth(.62, .92, u);
        pulse.visible = pp > 0 && pp < 1; pulse.position.set(lerp(xs[0], xs[4], pp), 0, 1.7);
        blocks.forEach((b, i) => {
          const near = 1 - clamp(Math.abs(pulse.position.x - xs[i]) / 4);
          b.userData.core.material.emissiveIntensity = 1.2 + (pulse.visible ? near * 2.2 : 0);
        });
        links.forEach(l => { l.material.opacity = .6 + Math.sin(time * 3) * .3; });
      }
    };
  }

  /* 10 — THE BLOCKCHAIN GROWS: camera flies along a long chain + network */
  function sceneGrow() {
    const g = new THREE.Group(); addFloor(g, -10);
    const pts = [];
    for (let i = 0; i <= 8; i++) pts.push(v3(-10 + i * 12.5, Math.sin(i * .9) * 3.2, Math.cos(i * .7) * 5));
    const path = new THREE.CatmullRomCurve3(pts);
    const N = 36, blocks = [], pos = [];
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), p = path.getPointAt(u);
      const b = makeBlock(2.2, i % 7 === 0 ? C.violet : C.cyan, { opacity: .45 });
      b.position.copy(p); b.lookAt(p.clone().add(path.getTangentAt(u))); g.add(b); blocks.push(b); pos.push(p);
    }
    for (let i = 0; i < N - 1; i++) g.add(linkMesh(pos[i], pos[i + 1], C.cyan, .1, .75));
    const net = makeNetwork({ count: 70, shape: 'box', size: [120, 26, 34], center: v3(40, 2, -4), linkDist: 15, color: C.blue, nodeSize: .3, seed: 21 });
    g.add(net.group);
    return {
      group: g,
      camFn(t, k, outP, outL) {
        const u = .06 + .8 * (.5 - .5 * Math.cos(t * .1));
        const P = path.getPointAt(u), Q = path.getPointAt(Math.min(1, u + .04));
        const d = Q.clone().sub(P).normalize(), right = v3(-d.z, 0, d.x);
        outP.copy(P).addScaledVector(d, -12).add(v3(0, 4, 0)).addScaledVector(right, -4.5 * k);
        outL.copy(P).addScaledVector(d, 8).addScaledVector(right, -4.5 * k);
      },
      update(t, dt, time) {
        blocks.forEach((b, i) => { b.userData.core.material.emissiveIntensity = 1.1 + Math.sin(time * 3 - i * .5) * .6; });
        net.setLit(i => .35 + .35 * Math.sin(time * 1.2 + i));
        net.update(t, dt);
      }
    };
  }

  /* 11 — CONCLUSION: glowing global network + closing pulses */
  function sceneEnd() {
    const g = new THREE.Group(); addFloor(g, -10);
    const R = 7.2, N = 30, shell = new THREE.Group(); g.add(shell);
    const pos = [], blocks = [], cols = [C.cyan, C.blue, C.violet];
    for (let i = 0; i < N; i++) {
      const y = 1 - (i / (N - 1)) * 2, r = Math.sqrt(1 - y * y), th = i * 2.399963;
      const p = v3(Math.cos(th) * r * R, y * R, Math.sin(th) * r * R);
      const b = makeBlock(1.1 + (i % 3 === 0 ? .3 : 0), cols[i % 3]); b.position.copy(p); b.lookAt(0, 0, 0);
      shell.add(b); blocks.push(b); pos.push(p);
    }
    const adj = pos.map(() => []), seg = [];
    for (let a = 0; a < N; a++) for (let b = a + 1; b < N; b++) if (pos[a].distanceTo(pos[b]) < 6.2) { adj[a].push(b); adj[b].push(a); seg.push(pos[a], pos[b]); }
    shell.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(seg), new THREE.LineBasicMaterial({ color: C.cyan, transparent: true, opacity: .4 })));
    const pulser = makePulser(shell, pos, adj, 16, C.ice, 1);
    const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(1.5, 3), new THREE.MeshStandardMaterial({ color: C.ice, emissive: C.cyan, emissiveIntensity: 1.8, roughness: .2 }));
    g.add(orb, glowSprite(C.cyan, 13, .7));
    const gyros = [[3.2, C.cyan], [3.9, C.violet], [4.6, C.blue]].map(([r, c], i) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(r, .035, 8, 90), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .8 }));
      m.rotation.set(i * 1.0, i * .6, 0); g.add(m); return m;
    });
    const shock = [0, 1, 2].map(() => {
      const m = new THREE.Mesh(new THREE.RingGeometry(.95, 1, 64), new THREE.MeshBasicMaterial({ color: C.cyan, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
      g.add(m); return m;
    });
    const burst = makeBurst(g, C.cyan, 40);
    let fireNow = false;
    return {
      group: g, pose: { p: [0, .5, 33], l: [0, .5, 0], s: 0 },
      enter() { fireNow = true; },
      update(t, dt, time) {
        if (fireNow && t > 0) { fireNow = false; burst.fire(v3(0, 0, 0), 14); }
        shell.rotation.y += dt * .12; shell.rotation.x = Math.sin(time * .2) * .1;
        orb.scale.setScalar(1 + Math.sin(time * 2) * .08); orb.rotation.y += dt;
        gyros.forEach((m, i) => { m.rotation.x += dt * (.3 + i * .15); m.rotation.y += dt * (.4 - i * .1); });
        blocks.forEach((b, i) => { b.userData.core.material.emissiveIntensity = 1.2 + Math.sin(time * 2 + i) * .5; });
        shock.forEach((m, i) => { const f = ((time * .28) + i / 3) % 1; m.scale.setScalar(1 + f * 16); m.material.opacity = (1 - f) * .35; m.lookAt(0, 0, 100); });
        pulser.update(dt); burst.update(dt);
      }
    };
  }

  /* ========================================================================
     CONTROLLER — renderer, lights, environment, camera flight
     ======================================================================== */
  const S = (App.Scenes = {
    ready: false, list: [], cur: 0, prev: 0, tr: null, time: 0, acc: 0, frames: 0,

    init(canvas) {
      if (!window.THREE) throw new Error('THREE is not loaded');
      UP = new THREE.Vector3(0, 1, 0); TMPC1 = new THREE.Color(); TMPC2 = new THREE.Color();
      S.tgtP = new THREE.Vector3(); S.tgtL = new THREE.Vector3(); S.look = new THREE.Vector3();
      const r = S.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      S.pr = Math.min(window.devicePixelRatio || 1, 1.75);
      r.setPixelRatio(S.pr);
      r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.08;
      r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
      const scene = S.scene = new THREE.Scene();
      scene.background = new THREE.Color(C.navy); scene.fog = new THREE.FogExp2(C.navy, .0105);
      S.camera = new THREE.PerspectiveCamera(48, 1, .1, 700);

      // Lighting: fixed rig (no per-scene lights => no shader recompiles)
      scene.add(new THREE.AmbientLight(0x7fa6d6, .5));
      const key = S.key = new THREE.DirectionalLight(0xcfeaff, 1.15);
      key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -.0006;
      const sc = key.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 90;
      scene.add(key, key.target);
      S.rim = new THREE.PointLight(C.violet, 1.6, 90, 1.6); S.fill = new THREE.PointLight(C.cyan, 1.3, 70, 1.6);
      scene.add(S.rim, S.fill);

      makeEnv(r, scene);

      // Drifting particles across the whole deck
      const n = 4200, arr = new Float32Array(n * 3), q = rng(99);
      for (let i = 0; i < n; i++) { arr[i * 3] = -70 + q() * (11 * SPACING + 140); arr[i * 3 + 1] = -20 + q() * 45; arr[i * 3 + 2] = -50 + q() * 90; }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      scene.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x7fe9f2, size: .22, map: glowTex(), transparent: true, opacity: .7, depthWrite: false, blending: THREE.AdditiveBlending })));

      window.addEventListener('resize', S.resize);
      canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (App.UI) App.UI.fallback('The graphics context was lost. Reload the page to restore the 3D scenes.'); });
      S.resize();
    },

    build(i) {
      const fns = [sceneIntro, sceneWhat, sceneInit, sceneSign, sceneVerify, sceneBlock, sceneConsensus, sceneValidate, sceneAdd, sceneGrow, sceneEnd];
      const sc = fns[i]();
      sc.group.position.x = i * SPACING; sc.group.visible = false; sc.t = -.7;
      S.scene.add(sc.group); S.list[i] = sc;
    },

    resize() {
      const w = window.innerWidth, h = window.innerHeight;
      S.renderer.setSize(w, h, false);
      S.camera.aspect = w / h; S.camera.updateProjectionMatrix();
    },

    /** Camera target for a scene (pose or custom camFn), adapted to the screen shape. */
    camTarget(sc, outP, outL) {
      const asp = S.camera.aspect, k = asp > 1.15 ? 1 : 0, dz = asp < 1 ? Math.min(1.9, 1.15 / asp) : 1, gx = sc.group.position.x;
      if (sc.camFn) { sc.camFn(S.time, k, outP, outL); outP.x += gx; outL.x += gx; }
      else { const p = sc.pose; outP.set(gx + p.p[0] - p.s * k, p.p[1], p.p[2] * dz); outL.set(gx + p.l[0] - p.s * k, p.l[1], p.l[2]); }
    },

    goTo(i, instant) {
      const sc = S.list[i]; if (!sc) return;
      S.prev = S.cur; S.cur = i;
      S.list.forEach((s, k) => { s.group.visible = (k === i) || (!instant && k === S.prev); });
      sc.t = -.7; if (sc.enter) sc.enter();
      S.camTarget(sc, S.tgtP, S.tgtL);
      if (instant || !S.camera.position.lengthSq()) {
        S.camera.position.copy(S.tgtP); S.look.copy(S.tgtL); S.camera.lookAt(S.look); S.tr = null;
        S.list.forEach((s, k) => { s.group.visible = k === i; });
      } else {
        const dist = Math.abs(i - S.prev) || 1;
        S.tr = { t: 0, dur: 1.7 + Math.min(1, dist / 6) * .4, fp: S.camera.position.clone(), fl: S.look.clone(), dist, sign: i > S.prev ? 1 : -1 };
      }
    },

    update(dt) {
      if (!S.list.length) return;
      S.time += dt;
      // adaptive quality: drop pixel ratio once if frames are slow
      S.acc += dt; S.frames++;
      if (S.frames === 120) { if (S.acc / 120 > .034 && S.pr > 1) { S.pr = 1; S.renderer.setPixelRatio(1); S.resize(); } S.acc = 0; S.frames = 0; }

      const sc = S.list[S.cur];
      sc.t += dt; sc.update(Math.max(0, sc.t), dt, S.time);
      if (S.tr) { const ps = S.list[S.prev]; if (ps && ps !== sc) { ps.t += dt; ps.update(Math.max(0, ps.t), dt, S.time); } }

      const cam = S.camera, ptr = App.pointer || { x: 0, y: 0 };
      S.camTarget(sc, S.tgtP, S.tgtL);
      S.tgtP.x += ptr.x * 1.4 + Math.sin(S.time * .25) * .25;
      S.tgtP.y += -ptr.y * .9 + Math.cos(S.time * .2) * .2;

      if (S.tr) {
        const T = S.tr; T.t += dt;
        const p = clamp(T.t / T.dur), e = easeInOut(p), arc = Math.sin(Math.PI * e), k = Math.min(3, T.dist);
        cam.position.lerpVectors(T.fp, S.tgtP, e); S.look.lerpVectors(T.fl, S.tgtL, e);
        cam.position.z += arc * (6 + 5 * k); cam.position.y += arc * 2.2;
        cam.fov = 48 + arc * (6 + 5 * k); cam.updateProjectionMatrix();
        cam.lookAt(S.look); cam.rotateZ(arc * .06 * T.sign);
        if (p >= 1) { S.tr = null; cam.fov = 48; cam.updateProjectionMatrix(); S.list.forEach((s, i) => { s.group.visible = i === S.cur; }); }
      } else {
        cam.position.copy(S.tgtP); S.look.copy(S.tgtL); cam.lookAt(S.look);
      }

      // lights follow the camera focus
      const lx = S.look.x;
      S.key.position.set(lx + 10, 30, S.look.z + 12); S.key.target.position.set(lx, 0, 0);
      S.rim.position.set(lx - 12, 9, -8); S.fill.position.set(cam.position.x, cam.position.y + 4, cam.position.z);
      S.renderer.render(S.scene, cam);
    }
  });

  /** Small procedural studio environment so metals and glass get real reflections. */
  function makeEnv(renderer, scene) {
    try {
      const env = new THREE.Scene();
      const c = document.createElement('canvas'); c.width = 4; c.height = 256;
      const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 256);
      gr.addColorStop(0, '#16406e'); gr.addColorStop(.5, '#0a1f3a'); gr.addColorStop(1, '#04101f');
      x.fillStyle = gr; x.fillRect(0, 0, 4, 256);
      env.add(new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), side: THREE.BackSide })));
      const panel = (col, w, h, p, k) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k), side: THREE.DoubleSide }));
        m.position.set(p[0], p[1], p[2]); m.lookAt(0, 0, 0); env.add(m);
      };
      panel(C.cyan, 40, 8, [0, 28, -20], 5); panel(C.ice, 16, 4, [-30, 14, 10], 6); panel(C.violet, 24, 6, [30, 8, -10], 4);
      const pm = new THREE.PMREMGenerator(renderer);
      scene.environment = pm.fromScene(env, .03).texture;
      pm.dispose();
    } catch (e) { console.warn('Environment map skipped:', e); }
  }
})();
