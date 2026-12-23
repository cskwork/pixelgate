// src/core/color.mjs 사본입니다. 직접 고치지 말고 npm run build:site 를 실행하세요.
/**
 * 색상 계산 규칙. 입력은 시안의 #RRGGBB 또는 프로브가 만든 rgb()/rgba() 문자열입니다.
 */

export function parseRgb(cssColor) {
  if (typeof cssColor !== 'string') return null;
  const hex = cssColor.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  }
  const m = cssColor.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/);
  return m ? [m[1], m[2], m[3]].map((v) => Math.round(Number(v))) : null;
}

export function toHex(cssColor) {
  const rgb = parseRgb(cssColor);
  if (!rgb) return cssColor || '알 수 없음';
  return `#${rgb.map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

export function colorDistance(first, second) {
  const a = parseRgb(first);
  const b = parseRgb(second);
  if (!a || !b) return null;
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
