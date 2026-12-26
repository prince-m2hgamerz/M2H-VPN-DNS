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
    navToggle.addEventListener('click', () => {
      const open = header.classList.toggle('nav-open');
      navToggle.setAttribute('aria-expanded', String(open));
    });
    nav.addEventListener('click', (event) => {
      if (event.target.closest('a')) {
        header.classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && header.classList.contains('nav-open')) {
        header.classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
        navToggle.focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (
        header.classList.contains('nav-open') &&
        !header.contains(event.target)
      ) {
        header.classList.remove('nav-open');
        navToggle.setAttribute('aria-expanded', 'false');
      }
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
    document.querySelector('[data-manifest-page], [data-manifest-stat]') !==
    null;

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

      document
        .querySelectorAll('[data-manifest-stat="locations"]')
        .forEach((el) => {
          el.textContent = String(locations.length);
        });
      document
        .querySelectorAll('[data-manifest-stat="nodes"]')
        .forEach((el) => {
          el.textContent = String(nodeCount);
        });
      document
        .querySelectorAll('[data-manifest-stat="key-id"]')
        .forEach((el) => {
          el.textContent = manifest.key_id || '—';
        });
      document
        .querySelectorAll('[data-manifest-stat="generated"]')
        .forEach((el) => {
          el.textContent = fmtUnix(manifest.generated_at);
        });
      document
        .querySelectorAll('[data-manifest-stat="expires"]')
        .forEach((el) => {
          el.textContent = fmtUnix(manifest.expires_at);
        });
      document
        .querySelectorAll('[data-manifest-stat="summary"]')
        .forEach((el) => {
          el.textContent = `${locations.length} locations · ${nodeCount} signed entries`;
        });

      if (window.crypto && window.crypto.subtle) {
        try {
          const digest = await window.crypto.subtle.digest(
            'SHA-256',
            buffer,
          );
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
})();
