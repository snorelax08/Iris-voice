/**
 * The artist photos and album covers someone picked -> the colours of their own iris.
 * Pure (tested in test/pigment.test.js). A picture is 16 colours, [r, g, b] from 0 to 1.
 */
(function (root) {
  const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  function toLab([r, g, b]) {
    r = lin(r); g = lin(g); b = lin(b);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function oklch(L, C, h) {
    for (; ; C -= 0.005) { // less colour until it fits the screen's range
      const a = Math.max(C, 0) * Math.cos(h * Math.PI / 180), b = Math.max(C, 0) * Math.sin(h * Math.PI / 180);
      const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
      const v = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
      if (C <= 0 || v.every((x) => x >= -0.001 && x <= 1.001)) return v.map((x) => { x = Math.min(1, Math.max(0, x)); return x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055; });
    }
  }
  // The average colour of some pictures. Colourful pixels count for more, so a black background doesn't win.
  function average(pictures, keep = () => true) {
    let L = 0, a = 0, b = 0, n = 0, c = 0;
    pictures.forEach((px, i) => {
      for (const v of (px || []).map(toLab).filter(keep)) {
        const C = Math.hypot(v[1], v[2]), w = (0.015 + C) * (i ? 1 : 1.5);
        L += v[0] * w; a += v[1] * w; b += v[2] * w; c += C * w; n += w;
      }
    });
    return n ? { L: L / n, C: 0.55 * Math.hypot(a, b) / n + 0.45 * c / n, h: (Math.atan2(b, a) * 180 / Math.PI + 360) % 360 } : null;
  }
  // Real irises are brown, amber, green or blue-grey. Lean the picture's hue a little towards the nearest of those.
  const turn = (from, to) => ((to - from + 540) % 360) - 180;
  function natural(h, pull = 0.30) {
    const near = [60, 78, 125, 238].reduce((x, y) => (Math.abs(turn(y, h)) < Math.abs(turn(x, h)) ? y : x));
    return (h + turn(h, near) * pull + 360) % 360;
  }
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const GREY = { base: [0.30, 0.32, 0.345], fib: [0.60, 0.62, 0.65], in: [0.27, 0.27, 0.28], rim: [0.17, 0.18, 0.20] };

  /** picks = { artists, happy, sad, chill, energy }: lists of pictures. Artists give the eye its colour, each mood tints one part. */
  function fromPicks(P) {
    const main = average(P.artists.length ? [...P.artists, ...P.chill.slice(0, 1)] : [...P.happy, ...P.sad, ...P.chill, ...P.energy]);
    if (!main) return GREY;
    const h = natural(main.h), C = clamp(main.C * 1.55, 0.045, 0.150), L = clamp(0.44 + main.L * 0.28, 0.48, 0.62); // about as strong as the colours of a playing song
    const warm = average(P.happy), dark = average(P.sad), light = average(P.energy) || average(P.artists, (v) => v[0] > 0.6);
    const inner = warm ? natural(warm.h, 0.65) : 62;
    // Light orange reads as skin, not as an eye. Warm hues go deeper and richer: brown, amber, hazel.
    const deep = (x) => Math.max(0, Math.cos((x - 55) * Math.PI / 180)), w = deep(h), wi = deep(inner);
    return {
      base: oklch(L - 0.10 * w, C + 0.025 * w, h),
      fib: oklch(clamp(L + 0.28, 0.76, 0.88) - 0.09 * w, C * (light ? 0.75 : 0.62), light ? natural(light.h) : h),
      in: oklch(L * 1.06 - 0.07 * wi, warm ? clamp(warm.C * 1.3, 0.085, 0.130) : clamp(C, 0.060, 0.100), inner),
      rim: oklch(0.44, dark ? clamp(dark.C * 1.4, 0.05, 0.13) : C * 0.9, dark ? natural(dark.h) : h)
    };
  }
  const api = { fromPicks, GREY };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.IrisPigment = api;
})(typeof window !== 'undefined' ? window : globalThis);
