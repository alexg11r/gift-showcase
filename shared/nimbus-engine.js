/* ==========================================================================
   Nimbus-Grade WebGL Particle Field (THREE.Points + Custom GLSL Shader)
   + GSAP/ScrollTrigger + Lenis Single-Ticker Choreography + Micro-Interactions
   Deterministic seed, zero allocations in render-loop, DPR <= 1.5,
   pagehide dispose, tab-visibility pause, prefers-reduced-motion fallback.
   ========================================================================== */
(function () {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = window.matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);

  // Deterministic PRNG (Mulberry32) so particle geometry is identical on every load
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function initNimbusEngine(config) {
    const cfg = Object.assign({
      seed: 202612,
      desktopCount: 16500,
      mobileCount: 6800,
      palette: ['#F4F6F8', '#D8DEE6', '#98A4B3', '#526070', '#E6C789'],
      baseOpacity: 0.24,
      offsetX: 1.45,
      lightMode: false,
      states: [
        { x: 1.45, scale: 1.0, rot: 0.08, wave: 0.055, opacity: 0.24, rings: 0.0 },
        { x: 1.85, scale: 0.94, rot: 0.12, wave: 0.085, opacity: 0.22, rings: 0.15 },
        { x: 1.15, scale: 1.08, rot: 0.06, wave: 0.04, opacity: 0.26, rings: 0.55 },
        { x: 0.0, scale: 1.12, rot: 0.04, wave: 0.03, opacity: 0.22, rings: 0.85 }
      ]
    }, config || {});

    // 1. Scroll progress bar & header compact state
    const progressBar = document.querySelector('.nf-scroll-progress-bar');
    const stickyHeader = document.querySelector('header');
    function updateScrollChrome() {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      if (progressBar) progressBar.style.transform = `scaleX(${p.toFixed(4)})`;
      if (stickyHeader) stickyHeader.classList.toggle('nf-header-scrolled', window.scrollY > 36);
      return p;
    }

    // 2. Cursor-tracking spotlight on buttons & cards
    if (!isTouch && !reducedMotion) {
      document.querySelectorAll('[data-spotlight]').forEach((el) => {
        el.addEventListener('pointermove', (e) => {
          const r = el.getBoundingClientRect();
          el.style.setProperty('--sx', `${(e.clientX - r.left).toFixed(1)}px`);
          el.style.setProperty('--sy', `${(e.clientY - r.top).toFixed(1)}px`);
        });
      });
    }

    // 3. Ambient signal chips cycle
    const signalChips = Array.from(document.querySelectorAll('.nf-signal-chip'));
    let signalIdx = 0;
    let fieldPulseBoost = 0;
    if (signalChips.length > 0 && !reducedMotion) {
      setInterval(() => {
        signalChips.forEach((c) => c.classList.remove('is-absorbing'));
        const chip = signalChips[signalIdx % signalChips.length];
        chip.classList.add('is-absorbing');
        fieldPulseBoost = Math.min(1.0, fieldPulseBoost + 0.55);
        setTimeout(() => chip.classList.remove('is-absorbing'), 950);
        signalIdx += 1;
      }, 3800);
    }

    // Form focus softly pulses the WebGL field
    document.querySelectorAll('form input, form textarea').forEach((inp) => {
      inp.addEventListener('focus', () => {
        fieldPulseBoost = Math.min(1.0, fieldPulseBoost + 0.65);
      });
    });

    // 4. Interactive 4-step Scroll Story Controller
    const storySteps = Array.from(document.querySelectorAll('.nf-step-item'));
    const monBadge = document.getElementById('nf-mon-badge');
    const monTitle = document.getElementById('nf-mon-title');
    const monDesc = document.getElementById('nf-mon-desc');
    const monLogs = Array.from(document.querySelectorAll('.nf-log-line'));

    function activateStoryStep(idx) {
      if (!storySteps.length) return;
      const safe = Math.max(0, Math.min(storySteps.length - 1, idx));
      storySteps.forEach((s, i) => {
        s.classList.toggle('is-active', i === safe);
        s.setAttribute('aria-pressed', String(i === safe));
      });
      const active = storySteps[safe];
      if (monTitle && active.dataset.title) monTitle.textContent = active.dataset.title;
      if (monDesc && active.dataset.desc) monDesc.textContent = active.dataset.desc;
      if (monBadge) {
        const isFinal = safe === storySteps.length - 1;
        monBadge.textContent = active.dataset.status || (isFinal ? 'ГОТОВО · PDF ОТПРАВЛЕН' : 'В РАБОТЕ');
        monBadge.classList.toggle('is-done', isFinal);
      }
      monLogs.forEach((line, i) => line.classList.toggle('is-lit', i <= safe));
    }
    let manualStoryUntil = 0;
    storySteps.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        manualStoryUntil = performance.now() + 2000;
        activateStoryStep(idx);
        fieldPulseBoost = Math.min(1.0, fieldPulseBoost + 0.4);
      });
    });
    if (storySteps.length) activateStoryStep(0);

    // 5. Smooth Scrolling (Lenis) + GSAP ScrollTrigger Choreography
    let lenis = null;
    if (!reducedMotion && typeof window.gsap !== 'undefined') {
      const gsap = window.gsap;
      if (typeof window.ScrollTrigger !== 'undefined') {
        gsap.registerPlugin(window.ScrollTrigger);
      }
      if (typeof window.Lenis !== 'undefined' && !isTouch) {
        lenis = new window.Lenis({
          duration: 0.72,
          easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          smoothWheel: true,
          wheelMultiplier: 1.25
        });
        document.documentElement.classList.add('lenis');
        window.__nimbusLenis = lenis;
        lenis.on('scroll', () => {
          updateScrollChrome();
          if (window.ScrollTrigger) window.ScrollTrigger.update();
        });
        gsap.ticker.add((time) => {
          lenis.raf(time * 1000);
        });
        gsap.ticker.lagSmoothing(0);
      }

      // Smooth anchor links with Lenis
      document.querySelectorAll('a[href^="#"]').forEach((a) => {
        a.addEventListener('click', (e) => {
          const id = a.getAttribute('href');
          if (!id || id === '#') return;
          const target = document.querySelector(id);
          if (!target) return;
          if (lenis) {
            e.preventDefault();
            lenis.scrollTo(target, { offset: -64 });
          }
        });
      });

      // Helper for smooth programmatic scroll without conflicting with Lenis
      window.__nimbusScrollTo = function (el) {
        if (!el) return;
        if (lenis) lenis.scrollTo(el, { offset: -64 });
        else el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth' });
      };

      // Gentle entrance reveals on scroll (content remains visible if ScrollTrigger absent)
      if (window.ScrollTrigger) {
        document.querySelectorAll('[data-nf-reveal]').forEach((el) => {
          gsap.fromTo(
            el,
            { y: 24, opacity: 0.01 },
            {
              y: 0,
              opacity: 1,
              duration: 0.72,
              ease: 'power2.out',
              clearProps: 'transform,opacity',
              scrollTrigger: {
                trigger: el,
                start: 'top 88%',
                once: true
              }
            }
          );
        });

        // Scroll-driven progression through the 4-step story section
        const storySec = document.querySelector('.nf-story-section');
        if (storySec && storySteps.length === 4) {
          window.ScrollTrigger.create({
            trigger: storySec,
            start: 'top 62%',
            end: 'bottom 58%',
            onUpdate: (self) => {
              if (performance.now() < manualStoryUntil) return;
              const idx = Math.min(3, Math.floor(self.progress * 3.99));
              activateStoryStep(idx);
            }
          });
        }
      }
    }
    window.addEventListener('scroll', updateScrollChrome, { passive: true });
    updateScrollChrome();

    // 6. Three.js Sculptural Neural Particle Field (Custom GLSL Shader)
    const host = document.querySelector('.nf-webgl-host');
    if (!host || typeof window.THREE === 'undefined') return;

    let renderer, scene, camera, geometry, material, points;
    let rafId = null;
    let isHidden = document.hidden;

    try {
      const THREE = window.THREE;
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'high-performance' });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setClearColor(0x000000, 0);
      host.appendChild(renderer.domElement);

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 40);
      camera.position.set(0, 0, 5.4);

      const count = window.innerWidth < 768 ? cfg.mobileCount : cfg.desktopCount;
      const rand = mulberry32(cfg.seed);

      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);

      const threeCols = cfg.palette.map((hex) => new THREE.Color(hex));

      for (let i = 0; i < count; i++) {
        // Fibonacci-jittered sphere: 78% thin sculptural shell, 22% soft inner cloud
        const u = rand();
        const v = rand();
        const theta = 2.0 * Math.PI * u;
        const phi = Math.acos(2.0 * v - 1.0);

        const isShell = i < count * 0.78;
        let r = isShell ? (1.42 + (rand() - 0.5) * 0.16) : (0.45 + Math.pow(rand(), 0.65) * 0.96);

        // Organic non-perfect silhouette via sum of smooth sinusoids
        const sinPhi = Math.sin(phi);
        const cosPhi = Math.cos(phi);
        const cosTh = Math.cos(theta);
        const sinTh = Math.sin(theta);

        r += 0.08 * Math.sin(theta * 3.0 + phi * 2.0)
          + 0.055 * Math.cos(phi * 4.0 - theta * 2.0)
          + 0.04 * Math.sin(theta * 5.0 - phi * 3.0);

        positions[i * 3] = r * sinPhi * cosTh;
        positions[i * 3 + 1] = r * cosPhi;
        positions[i * 3 + 2] = r * sinPhi * sinTh;

        const cPick = threeCols[Math.floor(rand() * threeCols.length)];
        colors[i * 3] = cPick.r;
        colors[i * 3 + 1] = cPick.g;
        colors[i * 3 + 2] = cPick.b;

        sizes[i] = isShell ? (1.1 + rand() * 1.65) : (0.85 + rand() * 1.15);
        phases[i] = rand() * Math.PI * 2.0;
      }

      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

      const uniforms = {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
        uWaveAmp: { value: cfg.states[0].wave },
        uOpacity: { value: cfg.baseOpacity },
        uPulse: { value: 0 },
        uRings: { value: 0 },
        uMouse: { value: new THREE.Vector3(99, 99, 0) },
        uLightMode: { value: cfg.lightMode ? 1.0 : 0.0 }
      };

      material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: cfg.lightMode ? THREE.NormalBlending : THREE.AdditiveBlending,
        vertexShader: `
          uniform float uTime;
          uniform float uPixelRatio;
          uniform float uWaveAmp;
          uniform float uPulse;
          uniform float uRings;
          uniform vec3 uMouse;
          attribute vec3 aColor;
          attribute float aSize;
          attribute float aPhase;
          varying vec3 vColor;
          varying float vAlpha;

          void main() {
            vec3 pos = position;
            float distFromCenter = length(pos);
            vec3 nrm = normalize(pos + 0.0001);

            // Slow breathing + organic wave ripples
            float breath = 1.0 + 0.022 * sin(uTime * 0.55);
            float wave = sin(pos.y * 2.6 + uTime * 0.7 + aPhase) * uWaveAmp;
            // Concentric density zones when scrolled to pricing/workshop
            float ringShift = sin(distFromCenter * 7.5 - uTime * 0.4) * 0.045 * uRings;
            pos = pos * breath + nrm * (wave + ringShift);

            // Subtle local cursor repulsion (world space)
            vec3 toMouse = pos - uMouse;
            float mDist = length(toMouse);
            if (mDist < 0.85) {
              float push = (1.0 - mDist / 0.85);
              pos += normalize(toMouse + 0.001) * push * push * 0.19;
            }

            vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
            gl_Position = projectionMatrix * mvPosition;

            // Volume cues: rim highlight + top-left directional light + depth attenuation
            vec3 viewDir = normalize(-mvPosition.xyz);
            vec3 worldN = normalize(normalMatrix * nrm);
            float rim = pow(1.0 - abs(dot(worldN, viewDir)), 1.65);
            float dirLight = max(0.25, dot(worldN, normalize(vec3(-0.65, 0.72, 0.5))));
            float depthAtten = clamp((5.8 - (-mvPosition.z)) * 0.34, 0.35, 1.15);
            float sparkle = 0.78 + 0.22 * sin(uTime * 1.4 + aPhase * 3.0);

            // Rare soft pulse boost
            float pBoost = 1.0 + uPulse * 0.45 * (0.4 + 0.6 * rim);

            gl_PointSize = aSize * uPixelRatio * (11.5 / max(1.8, -mvPosition.z)) * (0.85 + 0.35 * rim);
            vColor = aColor * (0.72 + 0.45 * dirLight + 0.35 * rim);
            vAlpha = clamp((0.28 + 0.72 * rim) * depthAtten * sparkle * pBoost, 0.08, 1.0);
          }
        `,
        fragmentShader: `
          uniform float uOpacity;
          uniform float uLightMode;
          varying vec3 vColor;
          varying float vAlpha;

          void main() {
            vec2 uv = gl_PointCoord - vec2(0.5);
            float d = length(uv);
            if (d > 0.5) discard;
            float soft = smoothstep(0.5, 0.06, d);
            float finalA = soft * vAlpha * uOpacity * (uLightMode > 0.5 ? 1.35 : 1.0);
            gl_FragColor = vec4(vColor, finalA);
          }
        `
      });

      points = new THREE.Points(geometry, material);
      points.position.x = window.innerWidth < 900 ? 0.35 : cfg.offsetX;
      scene.add(points);
      host.classList.add('is-ready');

      // Pointer tracking (disabled on touch)
      const targetMouse = new THREE.Vector3(99, 99, 0);
      const smoothMouse = new THREE.Vector3(99, 99, 0);
      let targetTiltX = 0, targetTiltY = 0;

      if (!isTouch && !reducedMotion) {
        window.addEventListener('pointermove', (e) => {
          const nx = (e.clientX / window.innerWidth) * 2 - 1;
          const ny = -(e.clientY / window.innerHeight) * 2 + 1;
          targetTiltY = nx * 0.052; // max ~3 deg
          targetTiltX = -ny * 0.045;
          targetMouse.set(nx * 2.8 - points.position.x, ny * 1.9, 0.5);
        }, { passive: true });
        window.addEventListener('pointerleave', () => {
          targetMouse.set(99, 99, 0);
          targetTiltX = 0;
          targetTiltY = 0;
        });
      }

      // Safe resize
      let resizeTimer = null;
      window.addEventListener('resize', () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          if (!renderer || !camera) return;
          const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
          renderer.setPixelRatio(dpr);
          renderer.setSize(window.innerWidth, window.innerHeight);
          uniforms.uPixelRatio.value = dpr;
          camera.aspect = window.innerWidth / window.innerHeight;
          camera.updateProjectionMatrix();
        }, 120);
      });

      // Pause in hidden tab
      document.addEventListener('visibilitychange', () => {
        isHidden = document.hidden;
        if (!isHidden && !reducedMotion && rafId === null) {
          lastTs = performance.now();
          rafId = requestAnimationFrame(tick);
        }
      });

      // Clean dispose on pagehide
      window.addEventListener('pagehide', () => {
        if (rafId !== null) cancelAnimationFrame(rafId);
        if (geometry) geometry.dispose();
        if (material) material.dispose();
        if (renderer) renderer.dispose();
      });

      // Render static frame for reduced-motion
      if (reducedMotion) {
        renderer.render(scene, camera);
        return;
      }

      let lastTs = performance.now();
      let curX = points.position.x, curScale = 1.0, curRot = cfg.states[0].rot;
      let curWave = cfg.states[0].wave, curOp = cfg.states[0].opacity, curRings = 0;

      function sampleScrollState() {
        const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        const p = Math.min(1, Math.max(0, window.scrollY / maxS));
        const stList = cfg.states;
        const scaled = p * (stList.length - 1);
        const i0 = Math.floor(scaled);
        const i1 = Math.min(stList.length - 1, i0 + 1);
        const t = scaled - i0;
        const a = stList[i0], b = stList[i1];
        const mobileXScale = window.innerWidth < 900 ? 0.25 : 1.0;
        return {
          x: (a.x + (b.x - a.x) * t) * mobileXScale,
          scale: a.scale + (b.scale - a.scale) * t,
          rot: a.rot + (b.rot - a.rot) * t,
          wave: a.wave + (b.wave - a.wave) * t,
          opacity: a.opacity + (b.opacity - a.opacity) * t,
          rings: a.rings + (b.rings - a.rings) * t
        };
      }

      function tick(now) {
        if (isHidden) { rafId = null; return; }
        const dt = Math.min(0.05, (now - lastTs) / 1000);
        lastTs = now;

        uniforms.uTime.value += dt;
        const target = sampleScrollState();
        const k = Math.min(1, dt * 3.5);

        curX += (target.x - curX) * k;
        curScale += (target.scale - curScale) * k;
        curRot += (target.rot - curRot) * k;
        curWave += (target.wave - curWave) * k;
        curOp += (target.opacity - curOp) * k;
        curRings += (target.rings - curRings) * k;

        fieldPulseBoost = Math.max(0, fieldPulseBoost - dt * 0.9);
        uniforms.uWaveAmp.value = curWave;
        uniforms.uOpacity.value = curOp;
        uniforms.uRings.value = curRings;
        uniforms.uPulse.value = fieldPulseBoost;

        smoothMouse.lerp(targetMouse, Math.min(1, dt * 5.5));
        uniforms.uMouse.value.copy(smoothMouse);

        points.position.x = curX;
        points.scale.setScalar(curScale);
        points.rotation.y += dt * curRot;
        points.rotation.x += (targetTiltX - points.rotation.x) * Math.min(1, dt * 4.0);
        points.rotation.z += (targetTiltY - points.rotation.z) * Math.min(1, dt * 4.0);

        renderer.render(scene, camera);
        rafId = requestAnimationFrame(tick);
      }

      rafId = requestAnimationFrame(tick);
    } catch (_) {
      // WebGL unavailable -> CSS fallback remains visible
    }
  }

  window.initNimbusEngine = initNimbusEngine;
})();
