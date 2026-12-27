(() => {
  'use strict';

  const root = document.documentElement;
  root.classList.add('js');

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const coarsePointer = window.matchMedia('(pointer: coarse)');
  if (!reducedMotion.matches) {
    root.classList.add('has-motion');
  }

  /* ---------------------------------------------------------------- nav */
  const header = document.querySelector('.site-header');
  const navToggle = document.querySelector('.nav-toggle');
  const nav = document.getElementById('primary-nav');

  if (header && navToggle && nav) {
    header.classList.add('nav-ready');
    const closeNav = (refocus) => {
      header.classList.remove('nav-open');
      navToggle.setAttribute('aria-expanded', 'false');
      if (refocus) navToggle.focus();
    };
    navToggle.addEventListener('click', () => {
      const open = header.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    nav.addEventListener('click', (event) => {
      if (event.target.closest('a')) closeNav(false);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && header.classList.contains('nav-open')) closeNav(true);
    });
    document.addEventListener('click', (event) => {
      if (header.classList.contains('nav-open') && !header.contains(event.target)) closeNav(false);
    });
    window.addEventListener('resize', () => {
      if (window.innerWidth > 940 && header.classList.contains('nav-open')) closeNav(false);
    });

    let path = window.location.pathname || '/';
    path = path.replace(/\/index\.html$/, '/').replace(/\.html$/, '');
    if (path.length > 1) path = path.replace(/\/+$/, '');
    nav.querySelectorAll('a[href]').forEach((link) => {
      const href = link.getAttribute('href');
      if (!href || href.startsWith('http') || href.startsWith('mailto:')) return;
      const target = href.length > 1 ? href.replace(/\/+$/, '') : href;
      if (target === path) link.setAttribute('aria-current', 'page');
    });
  }

  /* ---------------------------------------------------------------- year */
  document.querySelectorAll('[data-year]').forEach((el) => {
    el.textContent = String(new Date().getFullYear());
  });

  /* ------------------------------------------------------------- copying */
  document.querySelectorAll('[data-copy]').forEach((button) => {
    button.addEventListener('click', async () => {
      const value = button.getAttribute('data-copy') || '';
      if (!value) return;
      let copied = false;
      try {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(value);
          copied = true;
        }
      } catch (_) {
        copied = false;
      }
      if (!copied) {
        const area = document.createElement('textarea');
        area.value = value;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        try {
          copied = document.execCommand('copy');
        } catch (_) {
          copied = false;
        }
        area.remove();
      }
      const original = button.textContent;
      button.textContent = copied ? 'Copied' : 'Select';
      button.classList.toggle('copied', copied);
      window.setTimeout(() => {
        button.textContent = original;
        button.classList.remove('copied');
      }, 1600);
    });
  });

  /* --------------------------------------------------------------- utils */
  const fmtUnix = (seconds) => {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return '—';
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(value * 1000));
  };

  const fmtIso = (iso) => {
    if (!iso) return '—';
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return String(iso);
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(date);
  };

  const toHex = (buffer) =>
    Array.from(new Uint8Array(buffer))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');

  const PROTOCOL_NAMES = {
    vless_reality: 'VLESS Reality',
    hysteria2: 'Hysteria2',
    tuic: 'TUIC',
    shadowsocks: 'Shadowsocks',
    trojan: 'Trojan',
    wireguard: 'WireGuard',
    masque: 'MASQUE',
    openvpn_vpngate: 'OpenVPN',
  };

  /* ------------------------------------------------------------ manifest */
  const needsManifest =
    document.querySelector('[data-manifest-page], [data-manifest-stat]') !== null;

  const loadManifest = async () => {
    const page = document.querySelector('[data-manifest-page]');
    const statusEl = document.querySelector('[data-directory-status]');
    const errorEl = document.querySelector('[data-directory-error]');
    const tbody = document.getElementById('location-rows');

    try {
      const response = await fetch('/manifest.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      const manifest = JSON.parse(new TextDecoder('utf-8').decode(buffer));
      if (!manifest || !Array.isArray(manifest.locations)) {
        throw new Error('Manifest has no locations array');
      }

      const locations = manifest.locations;
      const nodeCount = locations.reduce(
        (total, location) =>
          total + (Array.isArray(location.nodes) ? location.nodes.length : 0),
        0,
      );

      document.querySelectorAll('[data-manifest-stat="locations"]').forEach((el) => {
        el.textContent = String(locations.length);
      });
      document.querySelectorAll('[data-manifest-stat="nodes"]').forEach((el) => {
        el.textContent = String(nodeCount);
      });
      document.querySelectorAll('[data-manifest-stat="key-id"]').forEach((el) => {
        el.textContent = manifest.key_id || '—';
      });
      document.querySelectorAll('[data-manifest-stat="generated"]').forEach((el) => {
        el.textContent = fmtUnix(manifest.generated_at);
      });
      document.querySelectorAll('[data-manifest-stat="expires"]').forEach((el) => {
        el.textContent = fmtUnix(manifest.expires_at);
      });
      document.querySelectorAll('[data-manifest-stat="summary"]').forEach((el) => {
        el.textContent = `${locations.length} locations · ${nodeCount} signed entries`;
      });

      if (window.crypto && window.crypto.subtle) {
        try {
          const digest = await window.crypto.subtle.digest('SHA-256', buffer);
          document.querySelectorAll('[data-manifest-sha]').forEach((el) => {
            el.textContent = toHex(digest);
          });
        } catch (_) {
          /* non-fatal */
        }
      }

      if (statusEl) {
        statusEl.textContent = `Loaded ${locations.length} locations · ${nodeCount} entries · updated ${fmtUnix(manifest.generated_at)} UTC`;
      }

      if (page && tbody) {
        const sorted = [...locations].sort((a, b) => {
          const ta = Number(String(a.tier || '').replace(/\D/g, '')) || 9;
          const tb = Number(String(b.tier || '').replace(/\D/g, '')) || 9;
          if (ta !== tb) return ta - tb;
          const ca = `${a.country_name || ''} ${a.city || ''}`;
          const cb = `${b.country_name || ''} ${b.city || ''}`;
          return ca.localeCompare(cb);
        });

        tbody.textContent = '';
        sorted.forEach((location) => {
          const tr = document.createElement('tr');

          const tdLocation = document.createElement('td');
          const code = document.createElement('span');
          code.className = 'country-code';
          code.textContent = location.country_code || '??';
          tdLocation.appendChild(code);
          const country = document.createElement('strong');
          country.textContent = location.country_name || 'Unknown';
          tdLocation.appendChild(country);
          const city = document.createTextNode(
            location.city ? ` · ${location.city}` : '',
          );
          tdLocation.appendChild(city);
          tr.appendChild(tdLocation);

          const tdTier = document.createElement('td');
          const tierLabel = String(location.tier || '—');
          const tier = document.createElement('span');
          const tierNumber = tierLabel.replace(/\D/g, '');
          tier.className = `tier-tag${tierNumber === '1' ? ' tier-1' : ''}`;
          tier.textContent = tierNumber ? `Tier ${tierNumber}` : tierLabel;
          tdTier.appendChild(tier);
          tr.appendChild(tdTier);

          const nodes = Array.isArray(location.nodes) ? location.nodes : [];
          const tdNodes = document.createElement('td');
          tdNodes.className = 'td-mono';
          tdNodes.textContent = String(nodes.length);
          tr.appendChild(tdNodes);

          const protocols = [
            ...new Set(
              nodes.map(
                (node) => PROTOCOL_NAMES[node.protocol] || node.protocol || '—',
              ),
            ),
          ].sort();
          const tdProtocols = document.createElement('td');
          tdProtocols.textContent = protocols.join(', ');
          tr.appendChild(tdProtocols);

          tbody.appendChild(tr);
        });
      }

      if (errorEl) errorEl.hidden = true;
    } catch (error) {
      if (statusEl) statusEl.textContent = 'Directory manifest unavailable';
      if (errorEl) {
        errorEl.hidden = false;
        errorEl.textContent = `The signed manifest could not be loaded (${error.message}). You can fetch /manifest.json and /manifest.sig directly.`;
      }
      if (tbody && page) {
        tbody.textContent = '';
        const tr = document.createElement('tr');
        const td = document.createElement('td');
        td.colSpan = 4;
        td.textContent = 'Live directory data is unavailable right now.';
        tr.appendChild(td);
        tbody.appendChild(tr);
      }
    }
  };

  /* ------------------------------------------------------------- version */
  const needsVersion =
    document.querySelector('[data-version], [data-release-page]') !== null;

  const loadVersion = async () => {
    try {
      const response = await fetch('/version.json', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const version = await response.json();
      document.querySelectorAll('[data-version]').forEach((el) => {
        el.textContent = version.latest_version || el.textContent;
      });
      document.querySelectorAll('[data-build]').forEach((el) => {
        el.textContent =
          version.latest_build != null ? String(version.latest_build) : '—';
      });
      document.querySelectorAll('[data-release-date]').forEach((el) => {
        el.textContent = fmtIso(version.release_utc);
      });
      document.querySelectorAll('[data-version-deadline]').forEach((el) => {
        el.textContent = fmtIso(version.deadline_utc);
      });
      document.querySelectorAll('[data-release-notes]').forEach((el) => {
        el.textContent = version.notes_en || '';
      });
      document.querySelectorAll('[data-android-url]').forEach((el) => {
        if (version.android_download_url) {
          el.setAttribute('href', version.android_download_url);
        }
      });
      document.querySelectorAll('[data-release-page-url]').forEach((el) => {
        if (version.release_page_url) {
          el.setAttribute('href', version.release_page_url);
        }
      });
    } catch (_) {
      /* static fallbacks remain visible */
    }
  };

  if (needsManifest) loadManifest();
  if (needsVersion) loadVersion();

  /* ---------------------------------------------- Gaia motion & reveals */
  function revealElement(el, delaySec) {
    if (!el || el.classList.contains('is-revealed')) return;
    if (delaySec) el.style.transitionDelay = `${delaySec}s`;
    el.classList.add('is-revealed');
  }

  function setupGaiaReveals() {
    // 1. Masked line-by-line text reveal ([data-motion-text])
    const motionTexts = Array.from(document.querySelectorAll('[data-motion-text]'));
    motionTexts.forEach((el) => {
      if (reducedMotion.matches) {
        revealElement(el, 0);
        return;
      }
      // Split by <br> while preserving child tone spans if simple
      const rawHtml = el.innerHTML;
      const segments = rawHtml
        .split(/<br\s*\/?>/i)
        .map((s) => s.trim())
        .filter(Boolean);
      if (segments.length > 0) {
        el.innerHTML = '';
        segments.forEach((segHtml, idx) => {
          const mask = document.createElement('span');
          mask.className = 'line-mask';
          const line = document.createElement('span');
          line.className = 'line';
          line.innerHTML = segHtml;
          line.style.transitionDelay = `${(idx * 0.105).toFixed(3)}s`;
          mask.appendChild(line);
          el.appendChild(mask);
        });
      }
    });

    const allRevealTargets = [
      ...motionTexts.map((el) => ({ el, type: 'text', delay: 0 })),
      ...Array.from(document.querySelectorAll('[data-reveal]')).map((el) => ({
        el,
        type: 'reveal',
        delay: Number(el.dataset.revealDelay || 0),
      })),
      ...Array.from(document.querySelectorAll('[data-reveal-group]')).map((el) => ({
        el,
        type: 'group',
        delay: 0,
      })),
    ];

    if (reducedMotion.matches || !('IntersectionObserver' in window)) {
      allRevealTargets.forEach(({ el, type }) => {
        if (type === 'group') {
          el.querySelectorAll('[data-reveal-item]').forEach((item) => revealElement(item, 0));
        } else {
          revealElement(el, 0);
        }
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const target = entry.target;
          observer.unobserve(target);
          if (target.hasAttribute('data-reveal-group')) {
            const items = target.querySelectorAll('[data-reveal-item]');
            items.forEach((item, idx) => revealElement(item, (idx * 0.075).toFixed(3)));
          } else {
            const delay = Number(target.dataset.revealDelay || 0);
            revealElement(target, delay);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
    );

    allRevealTargets.forEach(({ el }) => observer.observe(el));

    // Immediately reveal elements already visible on load
    window.requestAnimationFrame(() => {
      const vh = window.innerHeight || 800;
      allRevealTargets.forEach(({ el, type, delay }) => {
        const rect = el.getBoundingClientRect();
        if (rect.top < vh * 0.94) {
          observer.unobserve(el);
          if (type === 'group') {
            el.querySelectorAll('[data-reveal-item]').forEach((item, idx) =>
              revealElement(item, (idx * 0.075).toFixed(3)),
            );
          } else {
            revealElement(el, delay);
          }
        }
      });
    });
  }

  /* --------------------------- Hero & site-wide draggable doodle physics */
  const PROJECT_DOODLES = [
    'd-shield', 'd-internet', 'd-vpn', 'd-dns', 'd-cloud', 'd-server',
    'd-book', 'd-security', 'd-keys', 'd-mobile', 'd-laptop',
    'd-wifi', 'd-route', 'd-star', 'd-terminal', 'd-zap', 'd-seal',
  ];

  function createDoodleElement(symbolId, size, className) {
    const el = document.createElement('div');
    el.className = className;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true"><use href="/assets/doodles.svg#${symbolId}" width="64" height="64"></use></svg>`;
    return el;
  }

  function attachDraggablePhysics(b, getBounds, onActive) {
    const el = b.el;
    let grabDx = 0;
    let grabDy = 0;
    let lastPx = 0;
    let lastPy = 0;

    el.addEventListener('pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      e.stopPropagation();
      if (el.setPointerCapture) {
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
      }
      const bounds = getBounds();
      const px = e.clientX - bounds.left;
      const py = e.clientY - bounds.top;
      grabDx = b.x - px;
      grabDy = b.y - py;
      lastPx = px;
      lastPy = py;
      b.dragging = true;
      b.pointerId = e.pointerId;
      b.vx = 0;
      b.vy = 0;
      b.squash = -0.10;
      el.classList.add('is-dragging');
      onActive();
    });

    el.addEventListener('pointermove', (e) => {
      if (!b.dragging || b.pointerId !== e.pointerId) return;
      e.stopPropagation();
      const bounds = getBounds();
      const px = e.clientX - bounds.left;
      const py = e.clientY - bounds.top;
      const nx = clamp(px + grabDx, b.r + 6, Math.max(b.r + 6, bounds.width - b.r - 6));
      const ny = clamp(py + grabDy, b.r + 6, Math.max(b.r + 6, bounds.height - b.r - 6));
      b.vx = (px - lastPx) * 0.72;
      b.vy = (py - lastPy) * 0.72;
      b.va = clamp(b.vx * 0.014, -0.16, 0.16);
      b.x = nx;
      b.y = ny;
      b.homeX = nx;
      b.homeY = ny;
      lastPx = px;
      lastPy = py;
      onActive();
    });

    const release = (e) => {
      if (!b.dragging || (e.pointerId !== undefined && b.pointerId !== e.pointerId)) return;
      if (el.releasePointerCapture && e.pointerId !== undefined) {
        try { el.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      b.dragging = false;
      b.pointerId = null;
      b.homeX = b.x;
      b.homeY = b.y;
      b.squash = 0.14;
      el.classList.remove('is-dragging');
      onActive();
    };

    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);
  }

  function setupHeroToys() {
    const stage = document.querySelector('[data-playground]');
    const phone = document.querySelector('.hero-phone');
    if (!stage || reducedMotion.matches) return;

    const icons = [
      'd-internet', 'd-vpn', 'd-dns', 'd-cloud', 'd-server', 'd-book',
      'd-security', 'd-keys', 'd-shield', 'd-mobile', 'd-laptop', 'd-wifi',
      'd-route', 'd-star', 'd-terminal', 'd-zap', 'd-seal',
      'd-internet', 'd-vpn', 'd-shield', 'd-keys', 'd-cloud',
    ];

    const bodies = [];
    let W = stage.clientWidth || 1200;
    let H = stage.clientHeight || 720;
    let rafId = null;
    let startTime = performance.now();

    const getBounds = () => stage.getBoundingClientRect();
    const wake = () => {
      if (!rafId && !document.hidden) rafId = window.requestAnimationFrame(step);
    };

    const createBodies = () => {
      stage.textContent = '';
      bodies.length = 0;
      W = stage.clientWidth || 1200;
      H = stage.clientHeight || 720;
      const mobile = W < 760;
      const count = mobile ? 10 : icons.length;
      const centerW = phone ? phone.offsetWidth + 72 : 380;

      for (let i = 0; i < count; i += 1) {
        const size = mobile ? 40 + (i % 3) * 8 : 50 + (i % 4) * 10;
        const r = size / 2;
        const side = i % 2 === 0 ? -1 : 1;
        const laneW = Math.max(76, (W - centerW) / 2 - r);
        const startX =
          side < 0
            ? Math.max(r + 12, W / 2 - centerW / 2 - r - ((i * 53) % laneW))
            : Math.min(W - r - 12, W / 2 + centerW / 2 + r + ((i * 59) % laneW));
        const targetY = H - r - 18 - ((i * 43) % Math.max(70, H * 0.48));

        const el = createDoodleElement(icons[i % icons.length], size, 'toy-body');
        stage.appendChild(el);

        const body = {
          el,
          r,
          x: startX,
          y: Math.max(r + 24, targetY - 120),
          vx: side * (1.8 + (i % 4) * 0.8),
          vy: -3.2 - (i % 3) * 1.4,
          angle: ((i % 7) - 3) * 0.14,
          va: 0,
          homeX: startX,
          homeY: targetY,
          squash: 0,
          phase: i * 0.85,
          bobAmp: 4.5 + (i % 3) * 2.0,
          bobSpeed: 0.0011 + (i % 4) * 0.00022,
          dragging: false,
          pointerId: null,
        };
        attachDraggablePhysics(body, getBounds, wake);
        bodies.push(body);
      }
    };

    createBodies();

    let pointerX = -9999;
    let pointerY = -9999;

    window.addEventListener(
      'pointermove',
      (e) => {
        const rect = stage.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        if (x >= 0 && x <= rect.width && y >= 0 && y <= rect.height) {
          pointerX = x;
          pointerY = y;
        } else {
          pointerX = -9999;
          pointerY = -9999;
        }
      },
      { passive: true },
    );

    stage.addEventListener('pointerdown', (e) => {
      if (e.target && e.target.closest && e.target.closest('.toy-body')) return;
      const rect = stage.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      bodies.forEach((b) => {
        if (b.dragging) return;
        const dx = b.x - px;
        const dy = b.y - py;
        const dist = Math.hypot(dx, dy);
        if (dist < 180) {
          const f = (1 - dist / 180) * 9;
          const nx = dist > 1 ? dx / dist : 0.4;
          const ny = dist > 1 ? dy / dist : -1;
          b.vx += nx * f;
          b.vy += (ny * 0.5 - 0.8) * f;
          b.va += nx * 0.10;
          b.squash = 0.2;
        }
      });
    });

    function step(now) {
      rafId = null;
      const elapsed = now - startTime;
      const phoneRect = phone ? phone.getBoundingClientRect() : null;
      const stageRect = stage.getBoundingClientRect();
      const phoneBox = phoneRect
        ? {
            left: phoneRect.left - stageRect.left - 12,
            right: phoneRect.right - stageRect.left + 12,
            top: phoneRect.top - stageRect.top - 12,
          }
        : null;

      for (let i = 0; i < bodies.length; i += 1) {
        const b = bodies[i];
        const floatX = Math.cos(elapsed * b.bobSpeed * 0.72 + b.phase) * 3.5;
        const floatY = Math.sin(elapsed * b.bobSpeed + b.phase) * b.bobAmp;
        const floatRot = Math.sin(elapsed * b.bobSpeed * 0.9 + b.phase) * 0.08;

        if (!b.dragging) {
          // Gentle attraction to current home + buoyant float
          b.vx += (b.homeX + floatX - b.x) * 0.032;
          b.vy += (b.homeY + floatY - b.y) * 0.032;

          if (pointerX > -5000) {
            const dx = b.x - pointerX;
            const dy = b.y - pointerY;
            const dist = Math.hypot(dx, dy);
            if (dist < 120 && dist > 1) {
              const push = ((1 - dist / 120) ** 2) * 1.4;
              b.vx += (dx / dist) * push;
              b.vy += (dy / dist) * push;
              b.va += (dx / dist) * 0.012;
            }
          }

          if (phoneBox && b.x > phoneBox.left && b.x < phoneBox.right && b.y > phoneBox.top) {
            const mid = (phoneBox.left + phoneBox.right) / 2;
            b.vx += b.x < mid ? -1.4 : 1.4;
          }

          b.vx *= 0.88;
          b.vy *= 0.88;
          b.va *= 0.90;

          b.x += b.vx;
          b.y += b.vy;
          b.angle += b.va;
          b.angle += (floatRot - b.angle) * 0.03;

          if (b.x < b.r + 8) {
            b.x = b.r + 8;
            b.homeX = b.x;
            b.vx = Math.abs(b.vx) * 0.6;
          } else if (b.x > W - b.r - 8) {
            b.x = W - b.r - 8;
            b.homeX = b.x;
            b.vx = -Math.abs(b.vx) * 0.6;
          }

          if (b.y < b.r + 8) {
            b.y = b.r + 8;
            b.homeY = b.y;
            b.vy = Math.abs(b.vy) * 0.6;
          } else if (b.y > H - b.r - 8) {
            b.y = H - b.r - 8;
            b.homeY = b.y;
            b.vy = -Math.abs(b.vy) * 0.55;
          }
        }

        b.squash *= 0.84;
        if (b.squash < 0.002) b.squash = 0;
        const scaleDrag = b.dragging ? 1.12 : 1;
        const sx = (scaleDrag * (1 + b.squash)).toFixed(3);
        const sy = (scaleDrag * (1 - b.squash)).toFixed(3);
        b.el.style.transform = `translate3d(${(b.x - b.r).toFixed(1)}px, ${(b.y - b.r).toFixed(1)}px, 0) rotate(${b.angle.toFixed(3)}rad) scale(${sx}, ${sy})`;
      }

      if (!document.hidden) {
        rafId = window.requestAnimationFrame(step);
      }
    }

    wake();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('resize', () => {
      createBodies();
      wake();
    });
  }

  /* ------ Document-anchored draggable floating margin doodles (scroll with page) */
  function setupAmbientDoodles() {
    if (reducedMotion.matches) return;
    const mainEl = document.getElementById('main') || document.body;
    const host = document.createElement('div');
    host.className = 'ambient-doodles';
    host.setAttribute('aria-hidden', 'true');
    mainEl.appendChild(host);

    const isHome = Boolean(document.querySelector('[data-playground]'));
    const bodies = [];
    let rafId = null;
    const startTime = performance.now();

    const getBounds = () => {
      const rect = host.getBoundingClientRect();
      return {
        left: rect.left,
        top: rect.top,
        width: host.clientWidth || window.innerWidth || 1200,
        height: host.clientHeight || mainEl.scrollHeight || 2000,
      };
    };

    const wake = () => {
      if (!rafId && !document.hidden) rafId = window.requestAnimationFrame(step);
    };

    const populate = () => {
      host.textContent = '';
      bodies.length = 0;
      const vw = host.clientWidth || window.innerWidth || 1200;
      const docH = Math.max(host.clientHeight, mainEl.scrollHeight, window.innerHeight || 900);
      const wide = vw >= 1220;
      const specs = wide
        ? [
            { id: 'd-internet', nx: 0.035, ny: 0.14, size: 46 },
            { id: 'd-vpn', nx: 0.965, ny: 0.17, size: 48 },
            { id: 'd-dns', nx: 0.04, ny: 0.28, size: 44 },
            { id: 'd-cloud', nx: 0.96, ny: 0.31, size: 50 },
            { id: 'd-laptop', nx: 0.055, ny: 0.42, size: 44 },
            { id: 'd-mobile', nx: 0.945, ny: 0.46, size: 42 },
            { id: 'd-server', nx: 0.032, ny: 0.56, size: 44 },
            { id: 'd-book', nx: 0.965, ny: 0.60, size: 44 },
            { id: 'd-shield', nx: 0.042, ny: 0.72, size: 46 },
            { id: 'd-security', nx: 0.958, ny: 0.76, size: 44 },
            { id: 'd-keys', nx: 0.048, ny: 0.88, size: 46 },
            { id: 'd-internet', nx: 0.952, ny: 0.91, size: 44 },
          ]
        : [
            { id: 'd-internet', nx: 0.055, ny: 0.18, size: 36 },
            { id: 'd-vpn', nx: 0.945, ny: 0.24, size: 36 },
            { id: 'd-dns', nx: 0.055, ny: 0.44, size: 36 },
            { id: 'd-keys', nx: 0.945, ny: 0.50, size: 36 },
            { id: 'd-laptop', nx: 0.06, ny: 0.70, size: 36 },
            { id: 'd-cloud', nx: 0.94, ny: 0.78, size: 38 },
          ];

      const minY = isHome ? Math.min(docH * 0.25, 760) : 140;
      specs.forEach((s, i) => {
        const r = s.size / 2;
        const hx = clamp(vw * s.nx, r + 6, vw - r - 6);
        const hy = clamp(docH * s.ny, minY + r, Math.max(minY + r, docH - r - 24));
        const el = createDoodleElement(PROJECT_DOODLES[PROJECT_DOODLES.indexOf(s.id)] || s.id, s.size, 'ambient-toy');
        host.appendChild(el);
        const b = {
          el,
          r,
          x: hx,
          y: hy,
          homeX: hx,
          homeY: hy,
          vx: 0,
          vy: 0,
          angle: ((i % 5) - 2) * 0.08,
          va: 0,
          squash: 0,
          phase: i * 1.15,
          bobAmp: 5 + (i % 3) * 1.8,
          bobSpeed: 0.00095 + (i % 4) * 0.0002,
          dragging: false,
          pointerId: null,
        };
        attachDraggablePhysics(b, getBounds, wake);
        bodies.push(b);
      });
    };

    populate();

    function step(now) {
      rafId = null;
      const elapsed = now - startTime;
      const vw = host.clientWidth || window.innerWidth || 1200;
      const docH = Math.max(host.clientHeight, mainEl.scrollHeight, window.innerHeight || 900);

      for (let i = 0; i < bodies.length; i += 1) {
        const b = bodies[i];
        const fx = Math.cos(elapsed * b.bobSpeed * 0.78 + b.phase) * 4.5;
        const fy = Math.sin(elapsed * b.bobSpeed + b.phase) * b.bobAmp;
        const frot = Math.sin(elapsed * b.bobSpeed * 0.9 + b.phase) * 0.11;

        if (!b.dragging) {
          b.vx += (b.homeX + fx - b.x) * 0.036;
          b.vy += (b.homeY + fy - b.y) * 0.036;
          b.vx *= 0.87;
          b.vy *= 0.87;
          b.va *= 0.89;
          b.x += b.vx;
          b.y += b.vy;
          b.angle += b.va + (frot - b.angle) * 0.03;

          if (b.x < b.r + 4) {
            b.x = b.r + 4;
            b.homeX = b.x;
            b.vx = Math.abs(b.vx) * 0.55;
          } else if (b.x > vw - b.r - 4) {
            b.x = vw - b.r - 4;
            b.homeX = b.x;
            b.vx = -Math.abs(b.vx) * 0.55;
          }
          if (b.y < b.r + 8) {
            b.y = b.r + 8;
            b.homeY = b.y;
            b.vy = Math.abs(b.vy) * 0.55;
          } else if (b.y > docH - b.r - 8) {
            b.y = docH - b.r - 8;
            b.homeY = b.y;
            b.vy = -Math.abs(b.vy) * 0.55;
          }
        }

        b.squash *= 0.84;
        if (b.squash < 0.002) b.squash = 0;
        const scaleDrag = b.dragging ? 1.15 : 1;
        const sx = (scaleDrag * (1 + b.squash)).toFixed(3);
        const sy = (scaleDrag * (1 - b.squash)).toFixed(3);
        b.el.style.transform = `translate3d(${(b.x - b.r).toFixed(1)}px, ${(b.y - b.r).toFixed(1)}px, 0) rotate(${b.angle.toFixed(3)}rad) scale(${sx}, ${sy})`;
      }

      if (!document.hidden) {
        rafId = window.requestAnimationFrame(step);
      }
    }

    wake();
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('resize', () => {
      populate();
      wake();
    });
  }

  /* ------------------------------------- Hero phone pointer parallax */
  function setupHeroPhoneParallax() {
    const hero = document.querySelector('.hero');
    const phone = document.querySelector('.hero-phone');
    if (!hero || !phone || reducedMotion.matches || coarsePointer.matches) return;

    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let raf = null;

    const tick = () => {
      cx += (tx - cx) * 0.08;
      cy += (ty - cy) * 0.08;
      phone.style.transform = `translate3d(${cx.toFixed(2)}px, ${cy.toFixed(2)}px, 0)`;
      if (Math.abs(tx - cx) > 0.08 || Math.abs(ty - cy) > 0.08) {
        raf = window.requestAnimationFrame(tick);
      } else {
        raf = null;
      }
    };

    window.addEventListener(
      'pointermove',
      (e) => {
        const vw = window.innerWidth || 1;
        const vh = window.innerHeight || 1;
        tx = (e.clientX / vw - 0.5) * 14;
        ty = (e.clientY / vh - 0.5) * 10;
        if (!raf) raf = window.requestAnimationFrame(tick);
      },
      { passive: true },
    );
  }

  /* ------------------------------------------------- night scroll motion */
  const night = document.getElementById('how-it-works');
  const bgNight = document.querySelector('.bg-night');
  const rail = document.getElementById('clock-rail');
  const clockText = document.getElementById('clock-text');
  const clockLabel = document.getElementById('clock-label');
  const popout = document.getElementById('popout');
  const nightVisual = document.querySelector('.night__visual');
  const popSource = document.querySelector('[data-pop-source]');
  const pileEls = Array.from(document.querySelectorAll('.pile'));
  const depthStages = Array.from(document.querySelectorAll('[data-lenis-depth]'));
  const heroEl = document.querySelector('.hero');

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smoothstep = (t) => t * t * (3 - 2 * t);

  // Gaia multi-stop color interpolation for night -> dawn gradient
  const NIGHT_STOPS = [
    [0.0, [246, 247, 244], [240, 241, 236], [235, 238, 225]],
    [0.25, [11, 12, 11], [19, 20, 16], [29, 30, 21]],
    [0.72, [11, 12, 11], [19, 20, 16], [29, 30, 21]],
    [0.92, [34, 35, 28], [40, 41, 32], [43, 44, 34]],
    [1.0, [29, 29, 27], [34, 34, 28], [43, 44, 34]],
  ];

  const lerpRgb = (a, b, t) => [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];

  const sampleStops = (p) => {
    let i = 0;
    while (i < NIGHT_STOPS.length - 2 && p > NIGHT_STOPS[i + 1][0]) i += 1;
    const s0 = NIGHT_STOPS[i];
    const s1 = NIGHT_STOPS[i + 1];
    const span = Math.max(0.0001, s1[0] - s0[0]);
    const t = clamp((p - s0[0]) / span, 0, 1);
    return [1, 2, 3].map((k) => {
      const rgb = lerpRgb(s0[k], s1[k], t);
      return `rgb(${rgb[0]}, ${rgb[1]}, ${rgb[2]})`;
    });
  };

  let popObserver = null;

  function measurePopout() {
    if (!popout) return;
    popout.style.setProperty('--pop-from-x', '0px');
    popout.style.setProperty('--pop-from-y', '0px');
    popout.style.setProperty('--pop-scale', '1');
    if (!popSource) return;
    const pop = popout.getBoundingClientRect();
    const src = popSource.getBoundingClientRect();
    if (!pop.width || !src.width) return;
    const dx = src.left - pop.left;
    const dy = src.top - pop.top;
    const scale = src.width / pop.width;
    popout.style.setProperty('--pop-from-x', `${dx.toFixed(2)}px`);
    popout.style.setProperty('--pop-from-y', `${dy.toFixed(2)}px`);
    popout.style.setProperty('--pop-scale', scale.toFixed(4));
  }

  function showPopout() {
    if (!popout) return;
    if (nightVisual) nightVisual.classList.add('is-popped');
    popout.classList.add('is-visible');
    popout.setAttribute('aria-hidden', 'false');
  }

  function setupPopout() {
    if (!popout) return;
    if (reducedMotion.matches) {
      showPopout();
      return;
    }
    measurePopout();
    if ('IntersectionObserver' in window && nightVisual) {
      popObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              showPopout();
              popObserver.disconnect();
              popObserver = null;
            }
          });
        },
        { threshold: 0.28 },
      );
      popObserver.observe(nightVisual);
    } else {
      showPopout();
    }
  }

  let ticking = false;

  function update() {
    ticking = false;
    const vh = window.innerHeight || 1;
    const y = window.scrollY || window.pageYOffset || 0;

    if (night) {
      const nightTop = night.getBoundingClientRect().top + y;
      const nightHeight = night.offsetHeight || 1;
      const navH = header ? header.offsetHeight || 68 : 68;

      const fadeStart = nightTop - vh * 0.92;
      const fadeEnd = nightTop - navH;
      const nightProgress = reducedMotion.matches
        ? (y + vh * 0.5 >= nightTop ? 1 : 0)
        : clamp((y - fadeStart) / Math.max(1, fadeEnd - fadeStart), 0, 1);
      const easedNight = smoothstep(nightProgress);
      const nightOn = nightProgress > 0.5;
      root.style.setProperty('--night', easedNight.toFixed(4));
      document.body.classList.toggle('is-night', nightOn);

      if (bgNight && nightProgress > 0.01) {
        const storyProgress = clamp((y + vh * 0.5 - nightTop) / Math.max(1, nightHeight), 0, 1);
        const [c1, c2, c3] = sampleStops(clamp(0.25 + storyProgress * 0.75, 0, 1));
        bgNight.style.background = `linear-gradient(160deg, ${c1} 0%, ${c2} 64%, ${c3} 100%)`;
      }

      if (header) header.classList.toggle('is-night', nightOn);

      if (rail && clockText && clockLabel) {
        const railIn = y + vh * 0.55 >= nightTop && y + vh * 0.35 <= nightTop + nightHeight;
        rail.classList.toggle('is-visible', railIn);
        rail.setAttribute('aria-hidden', String(!railIn));
        const railProgress = clamp(
          (y + vh * 0.5 - nightTop) / Math.max(1, nightHeight - vh * 0.35),
          0,
          1,
        );
        clockLabel.style.setProperty('--rail-pos', `${(8 + railProgress * 84).toFixed(2)}%`);
        let label = '4:12am';
        if (railProgress > 0.7) label = '4:42am';
        else if (railProgress > 0.38) label = '4:33am';
        if (clockText.textContent !== label) {
          clockText.textContent = label;
          clockLabel.classList.remove('is-ticking');
          void clockLabel.offsetWidth;
          clockLabel.classList.add('is-ticking');
        }
      }
    }

    if (pileEls.length && heroEl) {
      if (!reducedMotion.matches) {
        const heroRect = heroEl.getBoundingClientRect();
        const drift = clamp(-heroRect.top * 0.045, -18, 26);
        pileEls.forEach((pile) => {
          const dir = pile.dataset.pile === 'left' ? 1 : -1;
          pile.style.setProperty('--pile-shift', `${(drift * dir).toFixed(2)}px`);
        });
      } else {
        pileEls.forEach((pile) => pile.style.setProperty('--pile-shift', '0px'));
      }
    }

    if (depthStages.length && !reducedMotion.matches) {
      const mid = vh / 2;
      const scale = window.innerWidth <= 860 ? 0.62 : 1;
      depthStages.forEach((stage) => {
        const rect = stage.getBoundingClientRect();
        const denom = (vh + rect.height) / 2;
        const h = clamp((mid - (rect.top + rect.height / 2)) / Math.max(1, denom), -1, 1);
        const phone = stage.querySelector('[data-depth-phone]');
        const pull = stage.querySelector('[data-depth-pull]');
        if (phone) phone.style.setProperty('--depth-y', `${(h * -14 * scale).toFixed(2)}px`);
        if (pull) pull.style.setProperty('--depth-y', `${(h * 8 * scale).toFixed(2)}px`);
      });
    }
  }

  function requestTick() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }

  function onMotionChange() {
    if (reducedMotion.matches) {
      root.classList.remove('has-motion');
      showPopout();
      if (popObserver) {
        popObserver.disconnect();
        popObserver = null;
      }
    } else {
      root.classList.add('has-motion');
    }
    measurePopout();
    update();
  }

  document.querySelectorAll('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (event) => {
      const id = link.getAttribute('href');
      if (!id || id === '#') return;
      const target = document.querySelector(id);
      if (!target) return;
      event.preventDefault();
      target.scrollIntoView({
        behavior: reducedMotion.matches ? 'auto' : 'smooth',
        block: 'start',
      });
      if (history.replaceState) history.replaceState(null, '', id);
    });
  });

  window.addEventListener('scroll', requestTick, { passive: true });
  window.addEventListener('resize', () => {
    measurePopout();
    requestTick();
  });
  if (reducedMotion.addEventListener) {
    reducedMotion.addEventListener('change', onMotionChange);
  } else if (reducedMotion.addListener) {
    reducedMotion.addListener(onMotionChange);
  }
  document.addEventListener('visibilitychange', requestTick);
  window.addEventListener('load', () => {
    measurePopout();
    update();
  });

  setupGaiaReveals();
  setupHeroToys();
  setupAmbientDoodles();
  setupHeroPhoneParallax();
  if (night) {
    setupPopout();
    requestTick();
  }

  window.__vesper = { update, measurePopout, showPopout };
})();
