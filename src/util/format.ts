const SUFFIXES = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];

/**
 * Short big-number text: 999, 1.2K, 34.5K, 120M... Keeps three significant
 * digits so the crowd counter never gets wider than a few characters.
 */
export function fmt(n: number): string {
  const sign = n < 0 ? '-' : '';
  const v = Math.abs(Math.round(n));
  if (v < 1000) return sign + v;
  let i = 0;
  let x = v;
  while (x >= 1000 && i < SUFFIXES.length - 1) {
    x /= 1000;
    i++;
  }
  const digits = x >= 100 ? 0 : x >= 10 ? 1 : 2;
  // Trim trailing zeros: 1.50K -> 1.5K, 2.00M -> 2M.
  const fixed = x.toFixed(digits);
  const s = digits > 0 ? fixed.replace(/\.?0+$/, '') : fixed;
  return sign + s + SUFFIXES[i];
}

/** Multiplier text without float noise: 1.5 -> "1.5", 2 -> "2". */
export function fmtMult(m: number): string {
  return String(Math.round(m * 100) / 100);
}
