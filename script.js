/* ==========================================================================
   SWE7AR — interactions
   ========================================================================== */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');

  /* ---------- toast ---------- */
  const toastEl = $('#toast');
  let toastTimer;
  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2800);
  }

  /* ---------- copy helper ---------- */
  async function copyText(text, label) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (!ok) throw new Error('copy failed');
      }
      toast(label || 'Copied');
    } catch (err) {
      toast('Could not copy — select the text manually instead');
    }
  }

  /* ---------- WebGL ambient background ---------- */
  function initAurora() {
    const canvas = $('#aurora');
    if (!canvas) return;
    let gl = null;
    try {
      gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' })
        || canvas.getContext('experimental-webgl');
    } catch (err) { gl = null; }
    if (!gl) return;

    const vertexSrc = 'attribute vec2 a; varying vec2 vUv; void main(){ vUv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }';
    const fragmentSrc = `
      precision mediump float;
      varying vec2 vUv;
      uniform float uTime;
      uniform vec2 uRes;
      uniform vec2 uMouse;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
          f.y
        );
      }
      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
        for (int i = 0; i < 3; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 p = (vUv - 0.5) * vec2(uRes.x / uRes.y, 1.0);
        float t = uTime * 0.06;
        vec2 q = vec2(fbm(p * 1.25 + vec2(0.0, t)), fbm(p * 1.25 + vec2(3.1, -t)));
        float n = fbm(p * 1.55 + q * 1.45 + vec2(t * 0.7, t * 0.4));
        vec2 mo = uMouse * 0.12;
        vec2 pA = vec2(-0.55 + sin(t * 1.8) * 0.12, 0.12 + cos(t * 1.5) * 0.10) + mo;
        vec2 pB = vec2(0.55 + cos(t * 1.6) * 0.12, -0.10 + sin(t * 1.9) * 0.10) - mo;
        vec2 pC = vec2(0.05 + sin(t * 1.1) * 0.20, -0.46 + cos(t * 1.3) * 0.10);
        float g1 = exp(-4.6 * dot(p - pA, p - pA));
        float g2 = exp(-4.2 * dot(p - pB, p - pB));
        float g3 = exp(-6.2 * dot(p - pC, p - pC));
        vec3 col = vec3(0.016, 0.022, 0.042);
        col += vec3(0.30, 0.60, 0.16) * g1 * (0.42 + 0.58 * n);
        col += vec3(0.10, 0.42, 0.52) * g2 * (0.55 + 0.45 * q.x);
        col += vec3(0.58, 0.23, 0.10) * g3 * 0.6;
        col += (n - 0.5) * 0.04;
        float vig = smoothstep(1.25, 0.35, length(vUv - 0.5));
        col *= 0.55 + 0.55 * vig;
        gl_FragColor = vec4(col, 1.0);
      }
    `;

    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn('Shader compile failed:', gl.getShaderInfoLog(sh));
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };
    const vs = compile(gl.VERTEX_SHADER, vertexSrc);
    const fs = compile(gl.FRAGMENT_SHADER, fragmentSrc);
    if (!vs || !fs) return;
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('Program link failed:', gl.getProgramInfoLog(program));
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aLoc = gl.getAttribLocation(program, 'a');
    gl.enableVertexAttribArray(aLoc);
    gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);

    const uniforms = {
      time: gl.getUniformLocation(program, 'uTime'),
      res: gl.getUniformLocation(program, 'uRes'),
      mouse: gl.getUniformLocation(program, 'uMouse')
    };

    let rafId = 0;
    let running = false;
    let startTime = performance.now();
    const mouse = { x: 0, y: 0 };
    const target = { x: 0, y: 0 };

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const w = Math.max(1, Math.floor(window.innerWidth * 0.52 * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * 0.52 * dpr));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uniforms.res, w, h);
      if (reduceMotion.matches) draw(0);
    }

    function draw(now) {
      const t = reduceMotion.matches ? 12 : (now - startTime) / 1000;
      mouse.x += (target.x - mouse.x) * 0.05;
      mouse.y += (target.y - mouse.y) * 0.05;
      gl.uniform1f(uniforms.time, t);
      gl.uniform2f(uniforms.mouse, mouse.x, mouse.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    function loop(now) {
      if (!running) return;
      draw(now);
      rafId = requestAnimationFrame(loop);
    }

    function startLoop() {
      running = false;
      cancelAnimationFrame(rafId);
      if (reduceMotion.matches) {
        target.x = mouse.x = 0;
        target.y = mouse.y = 0;
        draw(0);
        return;
      }
      if (document.hidden) return;
      running = true;
      startTime = performance.now();
      rafId = requestAnimationFrame(loop);
    }

    window.addEventListener('pointermove', (e) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.y = -((e.clientY / window.innerHeight) * 2 - 1);
    }, { passive: true });

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 140);
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(rafId);
      } else {
        startLoop();
      }
    });
    if (reduceMotion.addEventListener) reduceMotion.addEventListener('change', startLoop);

    document.documentElement.classList.add('has-gl');
    resize();
    startLoop();
  }

  /* ---------- cursor glow ---------- */
  function initCursor() {
    const glow = $('#cursorGlow');
    if (!glow || !finePointer.matches || reduceMotion.matches) return;
    let x = window.innerWidth / 2;
    let y = window.innerHeight / 2;
    let tx = x;
    let ty = y;
    let rafId = 0;
    let started = false;

    function tick() {
      x += (tx - x) * 0.18;
      y += (ty - y) * 0.18;
      glow.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      if (Math.abs(tx - x) > 0.1 || Math.abs(ty - y) > 0.1) {
        rafId = requestAnimationFrame(tick);
      } else {
        rafId = 0;
      }
    }

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (!started) {
        started = true;
        x = tx = e.clientX;
        y = ty = e.clientY;
        document.body.classList.add('has-cursor');
      } else {
        tx = e.clientX;
        ty = e.clientY;
      }
      if (!rafId) rafId = requestAnimationFrame(tick);
    }, { passive: true });

    document.documentElement.addEventListener('pointerleave', () => {
      document.body.classList.remove('has-cursor');
    });
  }

  /* ---------- hero parallax ---------- */
  function initHeroParallax() {
    const hero = $('.hero');
    const stage = $('#heroStage');
    if (!hero || !stage || reduceMotion.matches || !finePointer.matches) return;
    let rafId = 0;
    let px = 0;
    let py = 0;

    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      px = clamp(((e.clientX - r.left) / r.width - 0.5) * 2, -1, 1);
      py = clamp(((e.clientY - r.top) / r.height - 0.5) * 2, -1, 1);
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          stage.style.setProperty('--mx', px.toFixed(3));
          stage.style.setProperty('--my', py.toFixed(3));
          rafId = 0;
        });
      }
    }, { passive: true });

    hero.addEventListener('pointerleave', () => {
      stage.style.setProperty('--mx', '0');
      stage.style.setProperty('--my', '0');
    });
  }

  /* ---------- scroll reveals ---------- */
  function initReveal() {
    const els = $$('.reveal');
    if (!('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver((entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -7% 0px' });
    els.forEach((el) => {
      if (!el.classList.contains('is-visible')) io.observe(el);
    });
  }

  /* ---------- counters ---------- */
  function animateCounts() {
    $$('.count').forEach((el) => {
      if (el.dataset.done) return;
      el.dataset.done = '1';
      const to = parseInt(el.dataset.to, 10) || 0;
      const pad = parseInt(el.dataset.pad, 10) || 0;
      const fmt = (v) => (pad ? String(v).padStart(pad, '0') : String(v));
      if (reduceMotion.matches) {
        el.textContent = fmt(to);
        return;
      }
      const t0 = performance.now();
      const dur = 1300;
      const step = (t) => {
        const p = Math.min((t - t0) / dur, 1);
        const e = 1 - Math.pow(1 - p, 3);
        el.textContent = fmt(Math.round(to * e));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  /* ---------- header, progress, nav, back to top ---------- */
  function initScrollUI() {
    const header = $('#siteHeader');
    const bar = $('#scrollProgress span');
    const toTop = $('#toTop');
    const navLinks = $$('.nav-link');
    const sections = ['features', 'craft', 'connect']
      .map((id) => document.getElementById(id))
      .filter(Boolean);
    let ticking = false;

    function update() {
      const y = window.scrollY || window.pageYOffset || 0;
      if (header) header.classList.toggle('is-scrolled', y > 24);
      const docH = document.documentElement.scrollHeight - window.innerHeight;
      const p = docH > 0 ? clamp(y / docH, 0, 1) : 0;
      if (bar) bar.style.transform = `scaleX(${p})`;
      if (toTop) toTop.classList.toggle('is-visible', y > 620);
      let current = '';
      for (const sec of sections) {
        if (sec.getBoundingClientRect().top <= window.innerHeight * 0.42) current = sec.id;
      }
      navLinks.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === '#' + current));
      ticking = false;
    }

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    update();

    if (toTop) {
      toTop.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
      });
    }
  }

  /* ---------- mobile menu ---------- */
  function initMobileMenu() {
    const header = $('#siteHeader');
    const btn = $('#menuBtn');
    const menu = $('#mobileMenu');
    if (!header || !btn || !menu) return;

    const setOpen = (open) => {
      header.classList.toggle('menu-open', open);
      btn.setAttribute('aria-expanded', String(open));
      btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    };

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(!header.classList.contains('menu-open'));
    });
    menu.addEventListener('click', (e) => {
      if (e.target.closest('a')) setOpen(false);
    });
    document.addEventListener('click', (e) => {
      if (header.classList.contains('menu-open') && !e.target.closest('.nav') && !e.target.closest('.mobile-menu')) {
        setOpen(false);
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') setOpen(false);
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 960) setOpen(false);
    }, { passive: true });
  }

  /* ---------- app explorer tabs ---------- */
  function initTabs() {
    const tabsShell = $('#tabsShell');
    const tabList = $('#appTabs');
    const panelsWrap = $('#appPanels');
    if (!tabList || !panelsWrap) return;

    const pill = $('#tabPill');
    const tabs = $$('.tab', tabList);
    const panels = $$('.panel', panelsWrap);
    const cards = $$('.app-card');
    let activeId = (tabs.find((t) => t.classList.contains('is-active')) || tabs[0]).dataset.app;

    function placePill(animate = true) {
      const active = tabs.find((t) => t.dataset.app === activeId);
      if (!active || !pill) return;
      if (!animate) pill.classList.add('no-anim');
      pill.style.width = active.offsetWidth + 'px';
      pill.style.height = active.offsetHeight + 'px';
      pill.style.transform = `translate(${active.offsetLeft}px, ${active.offsetTop}px)`;
      if (!animate) {
        void pill.offsetWidth;
        pill.classList.remove('no-anim');
      }
    }

    function switchApp(id, opts = {}) {
      if (!tabs.some((t) => t.dataset.app === id)) return;
      activeId = id;
      tabs.forEach((t) => {
        const on = t.dataset.app === id;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
      });
      panels.forEach((p) => {
        const on = p.dataset.app === id;
        p.hidden = !on;
        p.classList.toggle('is-active', on);
      });
      cards.forEach((c) => c.classList.toggle('is-current', c.dataset.app === id));
      placePill(true);
      if (opts.focus) {
        const tab = tabs.find((t) => t.dataset.app === id);
        if (tab) tab.focus({ preventScroll: true });
      }
      if (opts.scroll) {
        const target = $('#explorer');
        if (target) target.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'start' });
      }
    }

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => switchApp(tab.dataset.app));
      tab.addEventListener('keydown', (e) => {
        let next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % tabs.length;
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') next = 0;
        else if (e.key === 'End') next = tabs.length - 1;
        if (next !== null) {
          e.preventDefault();
          switchApp(tabs[next].dataset.app, { focus: true });
        }
      });
    });

    cards.forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        switchApp(card.dataset.app, { scroll: true });
      });
    });

    if (tabsShell) {
      tabsShell.addEventListener('pointermove', (e) => {
        const r = tabsShell.getBoundingClientRect();
        tabsShell.style.setProperty('--tabs-x', `${(e.clientX - r.left).toFixed(0)}px`);
      }, { passive: true });
    }

    // swipe between panels on touch screens
    let touchX = null;
    let touchY = null;
    panelsWrap.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      if (e.target.closest('button, a, input, label, .switch')) return;
      touchX = e.touches[0].clientX;
      touchY = e.touches[0].clientY;
    }, { passive: true });
    panelsWrap.addEventListener('touchend', (e) => {
      if (touchX === null) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchX;
      const dy = t.clientY - touchY;
      touchX = null;
      touchY = null;
      if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        const i = tabs.findIndex((t) => t.dataset.app === activeId);
        const next = dx < 0 ? (i + 1) % tabs.length : (i - 1 + tabs.length) % tabs.length;
        switchApp(tabs[next].dataset.app);
      }
    }, { passive: true });

    // initial state
    tabs.forEach((t) => {
      const on = t.dataset.app === activeId;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.tabIndex = on ? 0 : -1;
    });
    panels.forEach((p) => {
      const on = p.dataset.app === activeId;
      p.hidden = !on;
      p.classList.toggle('is-active', on);
    });
    cards.forEach((c) => c.classList.toggle('is-current', c.dataset.app === activeId));

    requestAnimationFrame(() => placePill(false));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => placePill(false));

    let roRaf = 0;
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(() => {
        cancelAnimationFrame(roRaf);
        roRaf = requestAnimationFrame(() => placePill(false));
      });
      ro.observe(tabList);
    }
    window.addEventListener('resize', () => placePill(false), { passive: true });
  }

  /* ---------- mock toggles + clicks ---------- */
  function updateMockCount(mock) {
    if (!mock) return;
    const switches = $$('.switch', mock);
    const on = switches.filter((s) => s.classList.contains('is-on')).length;
    $$('.js-mod-count', mock).forEach((el) => { el.textContent = String(on); });
  }

  function initDelegatedClicks() {
    document.addEventListener('click', (e) => {
      const sw = e.target.closest('.mock .switch');
      if (sw) {
        const on = !sw.classList.contains('is-on');
        sw.classList.toggle('is-on', on);
        sw.setAttribute('aria-pressed', String(on));
        updateMockCount(sw.closest('.mock'));
        return;
      }
      const copyBtn = e.target.closest('[data-copy-text]');
      if (copyBtn) {
        copyText(copyBtn.dataset.copyText, copyBtn.dataset.copyLabel);
        return;
      }
      const toastBtn = e.target.closest('[data-toast]');
      if (toastBtn) {
        toast(toastBtn.dataset.toast);
      }
    });
  }

  /* ---------- tilt cards + spotlight ---------- */
  function initTilt() {
    const cards = $$('.tilt');
    if (!cards.length || !finePointer.matches || reduceMotion.matches) return;
    cards.forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        const nx = (e.clientX - r.left) / r.width - 0.5;
        const ny = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--rx', (-ny * 4).toFixed(2) + 'deg');
        card.style.setProperty('--ry', (nx * 5).toFixed(2) + 'deg');
        card.style.setProperty('--mx', ((nx + 0.5) * 100).toFixed(1) + '%');
        card.style.setProperty('--my', ((ny + 0.5) * 100).toFixed(1) + '%');
      });
      card.addEventListener('pointerleave', () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
        card.style.setProperty('--mx', '50%');
        card.style.setProperty('--my', '0%');
      });
    });
  }

  /* ---------- magnetic buttons ---------- */
  function initMagnetic() {
    if (!finePointer.matches || reduceMotion.matches) return;
    $$('[data-magnetic]').forEach((el) => {
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        const x = (e.clientX - (r.left + r.width / 2)) * 0.16;
        const y = (e.clientY - (r.top + r.height / 2)) * 0.22;
        el.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`;
      });
      el.addEventListener('pointerleave', () => {
        el.style.translate = '0px 0px';
      });
    });
  }

  /* ---------- cool browser tab ---------- */
  function initTitle() {
    const base = document.title;
    const away = '✦ Modrinth Offline Account — by SWE7AR';
    document.addEventListener('visibilitychange', () => {
      document.title = document.hidden ? away : base;
    });
  }

  /* ---------- boot ---------- */
  initAurora();
  initCursor();
  initHeroParallax();
  initReveal();
  initScrollUI();
  initMobileMenu();
  initTabs();
  initDelegatedClicks();
  initTilt();
  initMagnetic();
  initTitle();
  setTimeout(animateCounts, 500);
})();
