export function isLight(hex) {
  const linear = (at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const light = 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
  return (light + 0.05) / 0.05 >= 1.05 / (light + 0.05);
}

export function mixColor(from, to, weight) {
  const parts = [1, 3, 5].map((at) => {
    const start = parseInt(from.slice(at, at + 2), 16);
    const end = parseInt(to.slice(at, at + 2), 16);
    return Math.round(start + (end - start) * weight).toString(16).padStart(2, "0");
  });
  return `#${parts.join("")}`;
}

export function inkOn(background, t) {
  if (!background) return t;
  const lightTheme = isLight(t.background);
  const dark = lightTheme ? t.foreground : t.background;
  const light = lightTheme ? t.background : t.foreground;
  const ink = isLight(background) ? dark : light;
  return { ...t, foreground: ink, muted: mixColor(background, ink, 0.8), dim: mixColor(background, ink, 0.6), hover: mixColor(background, ink, 0.12) };
}
