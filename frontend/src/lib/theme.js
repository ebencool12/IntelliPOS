/**
 * Multi-Tenant Store Branding, Color Customization & Theme Engine
 * 
 * Supports:
 * - Option 1: Curated Retail Preset Palettes + Custom Hex Color Pickers
 * - Option 2: Automatic Dominant Color Extraction from Store Logo (HTML5 Canvas)
 * - Option 3: Terminal Display Modes (Daylight Clean Light vs. Night Lounge Dark Mode / Auto)
 */

export const THEME_CACHE_VERSION = 2;

export const RETAIL_PRESETS = [
  {
    id: 'SEA_BLUE',
    name: 'Sea Blue & White',
    niche: 'Clean Coastal & Modern Retail',
    primary: '#006994',
    accent: '#0ea5e9',
    bg: '#f5faff',
    description: 'Crisp sea blue & pure white for a fresh, high-clarity modern POS workspace.',
  },
  {
    id: 'EMERALD',
    name: 'Fresh Emerald',
    niche: 'Supermarkets & Groceries',
    primary: '#146c43',
    accent: '#c8921a',
    bg: '#f4f7f5',
    description: 'Crisp green & warm gold for supermarkets, farm produce, and fresh food retail.',
  },
  {
    id: 'CYBER',
    name: 'Cyber Indigo',
    niche: 'Electronics & Gadgets',
    primary: '#4f46e5',
    accent: '#06b6d4',
    bg: '#f1f5f9',
    description: 'Electric indigo & vibrant cyan for phone shops, electronics, and gaming tech.',
  },
  {
    id: 'ESPRESSO',
    name: 'Warm Espresso',
    niche: 'Cafes & Bakeries',
    primary: '#5c3d2e',
    accent: '#d97706',
    bg: '#faf5f0',
    description: 'Artisanal roasted coffee brown & warm caramel for cafes, roasteries, and patisseries.',
  },
  {
    id: 'TEAL',
    name: 'Medical Teal',
    niche: 'Pharmacies & Healthcare',
    primary: '#0d9488',
    accent: '#0284c7',
    bg: '#f0fdfa',
    description: 'Clinical teal & sky blue for licensed pharmacies, clinics, and health & beauty.',
  },
  {
    id: 'LUXURY',
    name: 'Luxury Obsidian',
    niche: 'Boutiques & Cosmetics',
    primary: '#18181b',
    accent: '#db2777',
    bg: '#fafafa',
    description: 'Obsidian carbon black & rose gold for high-end boutiques, jewelry, and cosmetics.',
  },
  {
    id: 'CRIMSON',
    name: 'Solar Crimson',
    niche: 'Fast Food & Dining',
    primary: '#dc2626',
    accent: '#f59e0b',
    bg: '#fef2f2',
    description: 'High-energy crimson red & sunburst amber for fast food, pizzerias, and takeaway dining.',
  },
  {
    id: 'SLATE',
    name: 'Modern Slate',
    niche: 'General Merchandise',
    primary: '#2563eb',
    accent: '#10b981',
    bg: '#f8fafc',
    description: 'Clean corporate royal blue & emerald mint for department stores and bookshops.',
  },
];

/**
 * Adjust hex color lightness
 */
export function adjustLightness(hex, percent) {
  let clean = String(hex || '#006994').replace('#', '');
  if (clean.length === 3) {
    clean = clean.split('').map((c) => c + c).join('');
  }
  const num = parseInt(clean, 16);
  let r = (num >> 16) + Math.round(255 * (percent / 100));
  let g = ((num >> 8) & 0x00ff) + Math.round(255 * (percent / 100));
  let b = (num & 0x0000ff) + Math.round(255 * (percent / 100));

  r = Math.min(255, Math.max(0, r));
  g = Math.min(255, Math.max(0, g));
  b = Math.min(255, Math.max(0, b));

  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

/**
 * WCAG 2.1 Relative Luminance calculation for a hex color
 */
export function getLuminance(hex) {
  let clean = String(hex || '#006994').replace('#', '');
  if (clean.length === 3) clean = clean.split('').map((c) => c + c).join('');
  const num = parseInt(clean, 16);
  if (isNaN(num)) return 0.2;
  const srgb = [((num >> 16) & 255), ((num >> 8) & 255), (num & 255)].map((v) => {
    const norm = v / 255;
    return norm <= 0.03928 ? norm / 12.92 : Math.pow((norm + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * srgb[0] + 0.7152 * srgb[1] + 0.0722 * srgb[2];
}

/**
 * WCAG 2.1 Contrast Ratio between two luminance values
 */
export function getContrastRatio(lum1, lum2) {
  const l1 = Math.max(lum1, lum2);
  const l2 = Math.min(lum1, lum2);
  return (l1 + 0.05) / (l2 + 0.05);
}

/**
 * Returns either high-contrast dark ink or pure white depending on background hex
 */
export function getContrastTextColor(hex, darkColor = '#090e17', lightColor = '#ffffff') {
  const lum = getLuminance(hex);
  const whiteRatio = getContrastRatio(lum, 1.0);
  const darkRatio = getContrastRatio(lum, 0.005);
  return darkRatio > whiteRatio ? darkColor : lightColor;
}

/**
 * High-precision Hex to HSL [H (0-360), S (0-100), L (0-100)]
 */
export function hexToHsl(hex) {
  let clean = String(hex || '#006994').replace('#', '');
  if (clean.length === 3) clean = clean.split('').map((c) => c + c).join('');
  const num = parseInt(clean, 16);
  if (isNaN(num)) return [153, 69, 25];
  const r = ((num >> 16) & 255) / 255;
  const g = ((num >> 8) & 255) / 255;
  const b = (num & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = (g - b) / d + (g < b ? 6 : 0); break;
      case g: h = (b - r) / d + 2; break;
      case b: h = (r - g) / d + 4; break;
    }
    h /= 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

/**
 * High-precision HSL to Hex #RRGGBB
 */
export function hslToHex(h, s, l) {
  h = ((h % 360 + 360) % 360) / 360;
  s = Math.min(100, Math.max(0, s)) / 100;
  l = Math.min(100, Math.max(0, l)) / 100;

  let r, g, b;
  if (s === 0) {
    r = g = b = l;
  } else {
    const hue2rgb = (p, q, t) => {
      let val = t;
      if (val < 0) val += 1;
      if (val > 1) val -= 1;
      if (val < 1 / 6) return p + (q - p) * 6 * val;
      if (val < 1 / 2) return q;
      if (val < 2 / 3) return p + (q - p) * (2 / 3 - val) * 6;
      return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    r = hue2rgb(p, q, h + 1 / 3);
    g = hue2rgb(p, q, h);
    b = hue2rgb(p, q, h - 1 / 3);
  }
  const toHex = (x) => Math.min(255, Math.max(0, Math.round(x * 255))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Returns a luminance-safe version of the brand color with guaranteed WCAG AA (>= 4.5:1)
 * contrast against the surface (light or dark) while preserving chosen hue.
 */
export function getReadableColor(hex, isDark = false) {
  let clean = String(hex || '#006994').replace('#', '');
  if (clean.length === 3) clean = clean.split('').map((c) => c + c).join('');
  const num = parseInt(clean, 16);
  if (isNaN(num)) return isDark ? '#f1f5f9' : '#0f172a';
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;

  // Grayscale check (near monochrome)
  if (Math.abs(r - g) < 8 && Math.abs(g - b) < 8) {
    return isDark ? '#f1f5f9' : '#0f172a';
  }

  let [h, s, l] = hexToHsl(hex);
  let curHex = hex;
  let lum = getLuminance(curHex);

  if (!isDark) {
    // Light mode: background is white/light (lum ~ 1.0)
    // Target contrast >= 4.5:1 against white
    if (getContrastRatio(lum, 1.0) >= 4.5) return hex;
    while (getContrastRatio(lum, 1.0) < 4.5 && l > 10) {
      l = Math.max(8, l - 4);
      curHex = hslToHex(h, Math.max(s, 60), l);
      lum = getLuminance(curHex);
    }
  } else {
    // Dark mode: background is dark slate (#090e17, lum ~ 0.005)
    if (getContrastRatio(lum, 0.005) >= 4.5) return hex;
    while (getContrastRatio(lum, 0.005) < 4.5 && l < 92) {
      l = Math.min(92, l + 4);
      curHex = hslToHex(h, Math.max(s, 50), l);
      lum = getLuminance(curHex);
    }
  }
  return curHex;
}

/**
 * Generates dark typography ink harmonized to the admin's chosen brand hue.
 */
export function getHarmonizedInk(hex, lightness = 10) {
  const [h, s] = hexToHsl(hex);
  if (s < 10) return hslToHex(0, 0, lightness);
  return hslToHex(h, Math.min(38, Math.max(14, s)), lightness);
}

/**
 * Generates surface / background wash harmonized to the admin's chosen brand hue.
 */
export function getHarmonizedSurface(hex, lightness = 98) {
  const [h, s] = hexToHsl(hex);
  if (s < 10) return hslToHex(0, 0, lightness);
  return hslToHex(h, Math.min(20, Math.max(8, s)), lightness);
}

/**
 * Generates muted helper text harmonized to the admin's chosen brand hue.
 */
export function getHarmonizedMuted(hex, lightness = 42) {
  const [h, s] = hexToHsl(hex);
  if (s < 10) return hslToHex(0, 0, lightness);
  return hslToHex(h, Math.min(22, Math.max(10, s)), lightness);
}

/**
 * Option 2: Automatic Dominant Color Extraction from Store Logo
 * Uses HTML5 Canvas pixel scanning with intelligent canvas background suppression,
 * saturation/chroma weighting, distinct color clustering, and monochrome preservation.
 */
export async function extractColorsFromLogo(imageSrc) {
  return new Promise((resolve) => {
    if (!imageSrc) {
      return resolve({
        primary: '#006994',
        accent: '#0ea5e9',
        palette: ['#006994', '#0ea5e9', '#2563eb', '#18181b'],
      });
    }

    const img = new Image();
    // Only set crossOrigin for remote URLs; setting on data URIs can cause issues in some browsers
    if (typeof imageSrc === 'string' && (imageSrc.startsWith('http://') || imageSrc.startsWith('https://') || imageSrc.startsWith('//'))) {
      img.crossOrigin = 'Anonymous';
    }

    let processed = false;
    const processImage = () => {
      if (processed) return;
      processed = true;
      try {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const size = 96; // 96x96 for higher fidelity on text and fine details
        canvas.width = size;
        canvas.height = size;

        // Draw image onto canvas
        ctx.clearRect(0, 0, size, size);
        ctx.drawImage(img, 0, 0, size, size);
        const imgData = ctx.getImageData(0, 0, size, size).data;

        // Helper: Euclidean color distance in RGB
        const colorDistance = (c1, c2) => {
          const dr = c1[0] - c2[0];
          const dg = c1[1] - c2[1];
          const db = c1[2] - c2[2];
          return Math.sqrt(dr * dr + dg * dg + db * db);
        };

        // Helper: Format RGB array to hex string
        const toHex = ([r, g, b]) =>
          '#' + [r, g, b].map((x) => Math.min(255, Math.max(0, Math.round(x))).toString(16).padStart(2, '0')).join('');

        const getPixel = (x, y) => {
          const idx = (y * size + x) * 4;
          return [imgData[idx], imgData[idx + 1], imgData[idx + 2], imgData[idx + 3]];
        };

        // Step 1: Detect Canvas Background by sampling perimeter points (top, bottom, left, right edges)
        const perimeterPoints = [];
        const steps = 8;
        for (let i = 0; i < steps; i++) {
          const t = Math.floor((i / (steps - 1)) * (size - 1));
          perimeterPoints.push(getPixel(t, 0));
          perimeterPoints.push(getPixel(t, size - 1));
          perimeterPoints.push(getPixel(0, t));
          perimeterPoints.push(getPixel(size - 1, t));
        }

        const opaquePerimeter = perimeterPoints.filter((p) => p[3] > 180);
        let detectedBg = null;
        if (opaquePerimeter.length >= 8) {
          const bgClusters = [];
          for (const p of opaquePerimeter) {
            let matched = false;
            for (const cl of bgClusters) {
              if (colorDistance(p, cl.center) < 25) {
                cl.count++;
                matched = true;
                break;
              }
            }
            if (!matched) bgClusters.push({ center: p, count: 1 });
          }
          bgClusters.sort((a, b) => b.count - a.count);
          // If dominant perimeter color represents >= 45% of perimeter samples, it is canvas background
          if (bgClusters[0] && bgClusters[0].count / opaquePerimeter.length >= 0.45) {
            detectedBg = bgClusters[0].center;
          }
        }

        // Step 2: Bucket colors with vibrancy/saturation weighting
        const colorBuckets = {};

        for (let i = 0; i < imgData.length; i += 4) {
          const a = imgData[i + 3];
          if (a < 60) continue; // Skip transparent pixels

          const r = imgData[i];
          const g = imgData[i + 1];
          const b = imgData[i + 2];

          // Ignore pixels that match the detected canvas background
          if (detectedBg && colorDistance([r, g, b], detectedBg) < 28) {
            continue;
          }

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const delta = max - min;
          const saturation = max === 0 ? 0 : delta / max;
          const lightness = (max + min) / 510;

          // Quantize with step size 16 for rich color preservation
          const qr = Math.min(255, Math.max(0, Math.round(r / 16) * 16));
          const qg = Math.min(255, Math.max(0, Math.round(g / 16) * 16));
          const qb = Math.min(255, Math.max(0, Math.round(b / 16) * 16));
          const key = `${qr},${qg},${qb}`;

          // Heavily prioritize vibrant brand colors, while keeping neutral/dark/light brand colors valid
          const weight = 1 + saturation * 4.5 + (1 - Math.abs(lightness - 0.5)) * 1.5;

          if (!colorBuckets[key]) {
            colorBuckets[key] = { rgb: [qr, qg, qb], score: 0, count: 0 };
          }
          colorBuckets[key].score += weight;
          colorBuckets[key].count += 1;
        }

        let candidates = Object.values(colorBuckets);

        // Fallback if logo was empty or entirely transparent
        if (!candidates.length) {
          return resolve({
            primary: '#006994',
            accent: '#0ea5e9',
            palette: ['#006994', '#0ea5e9', '#2563eb', '#18181b', '#0d9488'],
          });
        }

        // Sort candidates by total weighted score
        candidates.sort((a, b) => b.score - a.score);

        // Cluster distinct colors (distance >= 45) so palette contains varied colors
        const distinctPalette = [];
        for (const cand of candidates) {
          const isTooClose = distinctPalette.some((p) => colorDistance(cand.rgb, p.rgb) < 45);
          if (!isTooClose) {
            distinctPalette.push(cand);
            if (distinctPalette.length >= 8) break;
          }
        }

        const primary = toHex(distinctPalette[0].rgb);
        let accent = '#0ea5e9';

        if (distinctPalette.length > 1) {
          accent = toHex(distinctPalette[1].rgb);
        } else {
          // If single color logo, generate a complementary or harmonious accent
          const [pr, pg, pb] = distinctPalette[0].rgb;
          accent = adjustLightness(toHex([pb, pr, pg]), 20) || '#0ea5e9';
        }

        resolve({
          primary,
          accent,
          palette: distinctPalette.map((p) => toHex(p.rgb)),
        });
      } catch (err) {
        console.warn('extractColorsFromLogo warning:', err);
        resolve({
          primary: '#006994',
          accent: '#0ea5e9',
          palette: ['#006994', '#0ea5e9', '#2563eb', '#18181b'],
        });
      }
    };

    img.onload = processImage;
    img.onerror = () => {
      resolve({
        primary: '#006994',
        accent: '#0ea5e9',
        palette: ['#006994', '#0ea5e9', '#2563eb', '#18181b'],
      });
    };
    img.src = imageSrc;

    // In case image is already cached/complete (e.g. data URI)
    if (img.complete && img.naturalWidth) {
      processImage();
    }
  });
}

/**
 * Helper to parse "HH:MM" string into minutes from midnight (0 - 1439)
 */
export function parseTimeToMinutes(timeStr, defaultMinutes = 0) {
  if (!timeStr || typeof timeStr !== 'string') return defaultMinutes;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return defaultMinutes;
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return defaultMinutes;
  return Math.min(23, Math.max(0, h)) * 60 + Math.min(59, Math.max(0, m));
}

/**
 * Helper to format "HH:MM" (24h) to "H:MM AM/PM" (12h)
 */
export function formatTime12h(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return '';
  const parts = timeStr.trim().split(':');
  const h = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10);
  if (isNaN(h) || isNaN(m)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const mStr = String(m).padStart(2, '0');
  return `${h12}:${mStr} ${period}`;
}

/**
 * Checks whether a given Date is within the configured Night Lounge time window.
 * Supports windows crossing midnight (e.g., 19:00 -> 06:00) and same-day windows.
 */
export function isTimeInNightWindow(date = new Date(), startStr = '19:00', endStr = '06:00') {
  const currentMinutes = date.getHours() * 60 + date.getMinutes();
  const startMinutes = parseTimeToMinutes(startStr, 19 * 60);
  const endMinutes = parseTimeToMinutes(endStr, 6 * 60);

  if (startMinutes === endMinutes) {
    return currentMinutes >= 1140 || currentMinutes < 360;
  }

  if (startMinutes > endMinutes) {
    // Spans midnight: e.g. 19:00 (1140) to 06:00 (360)
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  } else {
    // Same day window: e.g. 12:00 to 18:00
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }
}

/**
 * Injects Theme variables dynamically into CSS :root
 */
export function applyTheme(settings = {}) {
  if (typeof document === 'undefined') return;

  const root = document.documentElement;

  // 1. Resolve Theme Mode (Light, Dark, Auto following device OS setting)
  const mode = settings.brand_mode || 'LIGHT';
  let isDark = mode === 'DARK';

  if (mode === 'AUTO') {
    if (settings.simulate_night) {
      isDark = true;
    } else if (typeof window !== 'undefined' && window.matchMedia) {
      // Auto mode takes the device default settings
      isDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    } else {
      isDark = false;
    }
  }

  if (isDark) {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }

  // 2. Resolve Colors (Option 1 & Option 2)
  let primary = settings.brand_primary || '#006994';
  let accent = settings.brand_accent || '#0ea5e9';

  if (settings.brand_theme && settings.brand_theme !== 'CUSTOM' && settings.brand_theme !== 'LOGO') {
    const preset = RETAIL_PRESETS.find((p) => p.id === settings.brand_theme);
    if (preset) {
      primary = preset.primary;
      accent = preset.accent;
    }
  }

  // High contrast readability adjustments:
  // In Dark Mode, primaryDeep should be LIGHTER so it pops on dark slate; in light mode, deep enough to have >= 4.5:1 contrast!
  const forestDeep = isDark ? getReadableColor(primary, true) : getReadableColor(primary, false);
  const forestLight = isDark ? adjustLightness(primary, -55) : adjustLightness(primary, 86);
  const forestText = getContrastTextColor(primary);
  const forestDeepText = getContrastTextColor(forestDeep);
  const forestReadable = getReadableColor(primary, isDark);

  const accentBright = adjustLightness(accent, 15);
  const accentLight = isDark ? adjustLightness(accent, -55) : adjustLightness(accent, 85);
  const amberText = getContrastTextColor(accent);
  const amberReadable = getReadableColor(accent, isDark);

  // Compute RGB strings for opacity manipulation
  const toRgb = (hex) => {
    let clean = String(hex || '#006994').replace('#', '');
    if (clean.length === 3) clean = clean.split('').map((c) => c + c).join('');
    const num = parseInt(clean, 16);
    return `${(num >> 16) & 255}, ${(num >> 8) & 255}, ${num & 255}`;
  };

  const primaryRgb = toRgb(primary);
  const accentRgb = toRgb(accent);

  // Set CSS Variables
  root.style.setProperty('--color-forest', primary);
  root.style.setProperty('--color-forest-rgb', primaryRgb);
  root.style.setProperty('--color-forest-deep', forestDeep);
  root.style.setProperty('--color-forest-light', forestLight);
  root.style.setProperty('--color-forest-text', forestText);
  root.style.setProperty('--color-forest-deep-text', forestDeepText);
  root.style.setProperty('--color-forest-readable', forestReadable);

  root.style.setProperty('--color-amber', accent);
  root.style.setProperty('--color-amber-rgb', accentRgb);
  root.style.setProperty('--color-amber-bright', accentBright);
  root.style.setProperty('--color-amber-light', accentLight);
  root.style.setProperty('--color-amber-text', amberText);
  root.style.setProperty('--color-amber-readable', amberReadable);

  if (isDark) {
    root.style.setProperty('--color-ink', '#f8fafc');
    root.style.setProperty('--color-ink-soft', '#cbd5e1');
    root.style.setProperty('--color-surface', '#090d16');
    root.style.setProperty('--color-surface-2', '#141d2e');
    root.style.setProperty('--color-panel', '#111827');
    root.style.setProperty('--color-line', '#1e293b');
    root.style.setProperty('--color-muted', '#94a3b8');
  } else {
    // Dynamically harmonize UI ink, surfaces, lines, and muted text to match the admin's chosen brand color
    root.style.setProperty('--color-ink', getHarmonizedInk(primary, 10));
    root.style.setProperty('--color-ink-soft', getHarmonizedInk(primary, 22));
    root.style.setProperty('--color-surface', getHarmonizedSurface(primary, 98));
    root.style.setProperty('--color-surface-2', getHarmonizedSurface(primary, 93));
    root.style.setProperty('--color-panel', '#ffffff');
    root.style.setProperty('--color-line', getHarmonizedSurface(primary, 84));
    root.style.setProperty('--color-muted', getHarmonizedMuted(primary, 42));
  }

  // Cache locally for offline cold-boots ONLY if NOT in preview mode
  const isPreview = Boolean(
    settings.isPreview ||
    (typeof window !== 'undefined' && window.__intellipos_previewing_theme)
  );

  if (!isPreview) {
    try {
      const shopKey =
        settings.shop_id ||
        (typeof localStorage !== 'undefined' &&
          (localStorage.getItem('intellipos_active_shop_id') ||
            localStorage.getItem('intellipos_inspect_tenant_id') ||
            '')) ||
        'default';
      const themePayload = {
        v: THEME_CACHE_VERSION,
        primary,
        accent,
        mode,
        isDark,
        theme: settings.brand_theme || 'SEA_BLUE',
        forestText,
        forestDeepText,
        forestReadable,
        amberText,
        amberReadable,
        shop_id: shopKey,
      };
      localStorage.setItem('intellipos_cached_theme', JSON.stringify(themePayload));
      localStorage.setItem(`intellipos_theme_${shopKey}`, JSON.stringify(themePayload));
    } catch {}
  }
}

export const DEFAULT_NEUTRAL_THEME = {
  brand_theme: 'SEA_BLUE',
  brand_primary: '#006994',
  brand_accent: '#0ea5e9',
  brand_mode: 'LIGHT',
};

/**
 * Resets the document to a clean neutral IntelliPOS theme.
 * Used on the Login page and when logging out so one shop's colors never bleed.
 */
export function applyNeutralTheme() {
  if (typeof document === 'undefined') return;
  if (typeof window !== 'undefined') {
    window.__intellipos_previewing_theme = false;
  }
  applyTheme({
    brand_primary: '#006994',
    brand_accent: '#0ea5e9',
    brand_mode: 'LIGHT',
    brand_theme: 'SEA_BLUE',
    isPreview: true, // Never overwrite a shop's saved cache with login neutral
  });
}

/**
 * Helper to inspect the current auto mode status (device system appearance)
 */
export function getAutoScheduleStatus(settingsOrSimulate = {}, maybeSimulateNight = false) {
  let simulateNight = false;
  if (typeof settingsOrSimulate === 'boolean') {
    simulateNight = settingsOrSimulate;
  } else if (settingsOrSimulate && typeof settingsOrSimulate === 'object') {
    simulateNight = maybeSimulateNight || Boolean(settingsOrSimulate.simulate_night);
  }

  const isDeviceDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;

  const isNight = simulateNight || isDeviceDark;

  return {
    isNight,
    currentMode: isNight ? 'DARK' : 'LIGHT',
    currentHour: new Date().getHours(),
    timeString: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    nextTransition: isNight ? 'Device Light Mode' : 'Device Dark Mode',
    isSimulated: simulateNight,
    summaryText: 'Auto mode takes your device default settings (Dark Mode or Light Mode).',
  };
}

let autoWatcherCleanup = null;

/**
 * Monitors the device OS appearance (prefers-color-scheme) to automatically
 * adapt between Light and Dark mode whenever the device settings change.
 */
export function startAutoScheduleWatcher(getLatestSettings) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  if (autoWatcherCleanup) autoWatcherCleanup();

  const mq = window.matchMedia('(prefers-color-scheme: dark)');

  const handleChange = (e) => {
    try {
      if (window.__intellipos_previewing_theme) return;
      const settings = getLatestSettings?.() || {};
      const currentMode = settings.brand_mode || 'LIGHT';
      if (currentMode === 'AUTO') {
        applyTheme({ ...settings, brand_mode: 'AUTO' });
        window.dispatchEvent(
          new CustomEvent('intellipos_theme_changed', { detail: { isDark: e.matches } })
        );
      }
    } catch {}
  };

  if (mq.addEventListener) {
    mq.addEventListener('change', handleChange);
    autoWatcherCleanup = () => mq.removeEventListener('change', handleChange);
  } else if (mq.addListener) {
    mq.addListener(handleChange);
    autoWatcherCleanup = () => mq.removeListener(handleChange);
  } else {
    autoWatcherCleanup = () => {};
  }

  return autoWatcherCleanup;
}

/**
 * Initializes cached theme immediately on app load before API response
 */
export function initCachedTheme() {
  if (typeof window === 'undefined') return;
  try {
    // If on the login page or logged out, keep neutral theme
    const token = localStorage.getItem('intellipos_token');
    const path = window.location.pathname || '';
    if (!token || path.includes('/login')) {
      applyNeutralTheme();
      return;
    }

    const shopKey =
      localStorage.getItem('intellipos_active_shop_id') ||
      localStorage.getItem('intellipos_inspect_tenant_id');

    let raw = null;
    if (shopKey) {
      raw = localStorage.getItem(`intellipos_theme_${shopKey}`);
    }
    if (!raw) {
      raw = localStorage.getItem('intellipos_cached_theme');
    }

    if (raw) {
      const cached = JSON.parse(raw);
      if (cached.v === THEME_CACHE_VERSION) {
        applyTheme({
          brand_primary: cached.primary,
          brand_accent: cached.accent,
          brand_mode: cached.mode || 'LIGHT',
          brand_theme: cached.theme,
        });
      } else {
        applyNeutralTheme();
      }
    } else {
      applyNeutralTheme();
    }
  } catch {}
}
