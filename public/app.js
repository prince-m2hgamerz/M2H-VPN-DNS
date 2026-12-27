(() => {
  'use strict';

  const root = document.documentElement;
  root.classList.add('js');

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

  /* ------------------------------------------------- night scroll motion */
  const night = document.getElementById('how-it-works');
  const rail = document.getElementById('clock-rail');
  const clockText = document.getElementById('clock-text');
  const clockLabel = document.getElementById('clock-label');
  const popout = document.getElementById('popout');
  const nightVisual = document.querySelector('.night__visual');
  const popSource = document.querySelector('[data-pop-source]');
  const pileEls = Array.from(document.querySelectorAll('.pile'));
  const heroEl = document.querySelector('.hero');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smoothstep = (t) => t * t * (3 - 2 * t);

  let popObserver = null;

  /* Keep the pop-out card's hidden state anchored over the "Verified" badge
     inside the device card, whatever the viewport size. */
  function measurePopout() {
    if (!popout) return;
    popout.style.setProperty('--pop-from-x', '0px');
    popout.style.setProperty('--pop-from-y', '0px');
    popout.style.setProperty('--pop-scale', '1');
    if (!popSource) return;
    // Double rAF-free synchronous reflow: reading rects after resetting the
    // custom properties gives the untransformed final layout box.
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
        { threshold: 0.32 },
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

      /* Background crossfade: the night layer fills the viewport as the
         night section reaches the bottom of the screen. */
      const fadeStart = nightTop - vh * 0.92;
      const fadeEnd = nightTop - navH;
      const nightProgress = reducedMotion.matches
        ? (y + vh * 0.5 >= nightTop ? 1 : 0)
        : clamp((y - fadeStart) / Math.max(1, fadeEnd - fadeStart), 0, 1);
      const nightOn = nightProgress > 0.5;
      root.style.setProperty('--night', smoothstep(nightProgress).toFixed(4));
      document.body.classList.toggle('is-night', nightOn);

      /* Nav switches to cream glass whenever the dark layer owns the viewport. */
      if (header) header.classList.toggle('is-night', nightOn);

      /* Clock rail: visible only while the night section owns the screen. */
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
          // restart the tiny fade without forcing layout on every scroll frame
          void clockLabel.offsetWidth;
          clockLabel.classList.add('is-ticking');
        }
      }
    }

    /* Doodle piles drift very slightly against the scroll. */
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
  }

  function requestTick() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }

  function onMotionChange() {
    if (reducedMotion.matches) {
      showPopout();
      if (popObserver) {
        popObserver.disconnect();
        popObserver = null;
      }
    }
    measurePopout();
    update();
  }

  /* Smooth in-page anchors (CSS handles reduced motion). */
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

  if (night) {
    setupPopout();
    requestTick();
  }

  // Tiny hook for visual checks (screenshots, tests).
  window.__vesper = { update, measurePopout, showPopout };
})();
