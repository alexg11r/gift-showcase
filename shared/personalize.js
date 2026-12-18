/* ==========================================================================
   Universal Client Personalization Layer (URL params + clients.json)
   Zero-token scaling: 1 template serves unlimited personalized client demos.
   Supports:
     - Short slug via ?c=<slug> loaded from ../clients.json
     - Direct URL overrides: ?brand=...&mono=...&city=...&addr=...&phone=...
       &hours=...&tagline=...&rating=...&reviews=...&rec=...&snd=...&wish=...
       &s1=Title|Price|Sub|Duration&s2=...&s3=...&s4=...
       &order_tg=<user>&order_wa=<digits>&pitch=1
   ========================================================================== */
(function () {
  'use strict';

  const STUDIO_TG = 'DesAlexG';

  function cleanText(val, maxLen) {
    if (typeof val !== 'string') return '';
    return val.replace(/\s+/g, ' ').trim().slice(0, maxLen || 140);
  }

  function cleanTelHref(phone) {
    const digits = String(phone || '').replace(/[^\d+]/g, '');
    return digits ? `tel:${digits}` : '';
  }

  function makeMonogram(brand) {
    const clean = cleanText(brand, 40).replace(/[«»"'.,]/g, ' ').trim();
    if (!clean) return 'GS';
    const parts = clean.split(/[\s&/+-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }

  function parseServiceParam(raw) {
    if (!raw) return null;
    const parts = raw.split('|').map((s) => s.trim());
    const title = cleanText(parts[0], 64);
    if (!title) return null;
    const priceNum = parts[1] ? Number(String(parts[1]).replace(/\D/g, '')) : NaN;
    const sub = parts[2] ? cleanText(parts[2], 110) : '';
    const duration = parts[3] ? cleanText(parts[3], 40) : '';
    const out = { title };
    if (Number.isFinite(priceNum) && priceNum >= 500) out.price = priceNum;
    if (sub) out.sub = sub;
    if (duration) out.duration = duration;
    return out;
  }

  function parseUrlOverrides() {
    const params = new URLSearchParams(window.location.search);
    const out = {};
    const strKeys = [
      'brand', 'mono', 'tagline', 'city', 'addr', 'phone', 'hours',
      'rating', 'reviews', 'rec', 'snd', 'wish', 'order_tg', 'order_wa', 'slug'
    ];
    for (const k of strKeys) {
      const v = params.get(k);
      if (v !== null && v.trim() !== '') out[k] = cleanText(v, 140);
    }
    if (params.get('pitch') === '1' || params.get('pitch') === 'true') {
      out.pitch = true;
    }
    const svcs = [];
    for (let i = 1; i <= 4; i++) {
      const parsed = parseServiceParam(params.get(`s${i}`));
      if (parsed) svcs[i - 1] = parsed;
    }
    if (svcs.length) out.services = svcs;
    return { slug: cleanText(params.get('c') || '', 64), overrides: out };
  }

  function mergeServices(baseList, patchList) {
    if (!Array.isArray(baseList)) return [];
    const next = baseList.map((item) => Object.assign({}, item));
    if (!Array.isArray(patchList)) return next;
    for (let i = 0; i < patchList.length && i < next.length; i++) {
      const patch = patchList[i];
      if (!patch || typeof patch !== 'object') continue;
      if (patch.title) next[i].title = cleanText(patch.title, 64);
      if (Number.isFinite(Number(patch.price)) && Number(patch.price) >= 500) {
        next[i].price = Math.round(Number(patch.price));
      }
      if (patch.sub) {
        next[i].sub = cleanText(patch.sub, 120);
        if ('meta' in next[i]) next[i].meta = next[i].sub;
      }
      if (patch.meta) {
        next[i].meta = cleanText(patch.meta, 120);
      }
      if (patch.desc) {
        next[i].desc = cleanText(patch.desc, 220);
      } else if (patch.sub && 'desc' in next[i]) {
        next[i].desc = cleanText(patch.sub, 220);
      }
      if (patch.duration) next[i].duration = cleanText(patch.duration, 44);
    }
    return next;
  }

  function mountPitchBar(cfg) {
    if (!cfg || !cfg.pitch || document.getElementById('gs-pitch-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'gs-pitch-bar';
    bar.className = 'gs-pitch-bar';
    const label = document.createElement('span');
    label.textContent = `Персональное демо · ${cfg.brand}`;
    const link = document.createElement('a');
    const text = `Привет! Посмотрел демо сертификатов для ${cfg.brand}, хочу запустить под наш салон.`;
    link.href = `https://t.me/${STUDIO_TG}?text=${encodeURIComponent(text)}`;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = 'Запустить за 24 ч';
    bar.append(label, link);
    document.body.appendChild(bar);
  }

  function buildMessengerOrderUrl(cfg, summaryText) {
    if (cfg.order_tg) {
      const user = cfg.order_tg.replace(/^@/, '').replace(/[^a-zA-Z0-9_]/g, '');
      if (user) {
        return {
          label: 'Отправить заказ в Telegram',
          href: `https://t.me/${user}?text=${encodeURIComponent(summaryText)}`
        };
      }
    }
    if (cfg.order_wa) {
      const digits = cfg.order_wa.replace(/\D/g, '');
      if (digits.length >= 10) {
        return {
          label: 'Отправить заказ в WhatsApp',
          href: `https://wa.me/${digits}?text=${encodeURIComponent(summaryText)}`
        };
      }
    }
    return null;
  }

  async function resolveConfig(defaults) {
    const { slug, overrides } = parseUrlOverrides();
    let jsonEntry = null;
    if (slug) {
      try {
        const res = await fetch('../clients.json', { cache: 'no-cache' });
        if (res.ok) {
          const db = await res.json();
          if (db && typeof db === 'object' && db[slug] && typeof db[slug] === 'object') {
            jsonEntry = db[slug];
          }
        }
      } catch (_) {
        // Fallback cleanly to defaults + URL params (e.g. when opened via file://)
      }
    }

    const merged = Object.assign({}, defaults, jsonEntry || {}, overrides);
    merged.brand = cleanText(merged.brand || defaults.brand, 48);
    if (!overrides.mono && !(jsonEntry && jsonEntry.mono) && merged.brand !== defaults.brand) {
      merged.mono = makeMonogram(merged.brand);
    } else {
      merged.mono = cleanText(merged.mono || defaults.mono, 4);
    }
    merged.services = mergeServices(
      defaults.services,
      mergeServices(jsonEntry && jsonEntry.services ? jsonEntry.services : defaults.services, overrides.services)
    );
    merged.isPersonalized = Boolean(slug || Object.keys(overrides).length > 0);
    return merged;
  }

  window.GiftPersonalizer = {
    resolveConfig,
    cleanTelHref,
    makeMonogram,
    mountPitchBar,
    buildMessengerOrderUrl
  };
})();
