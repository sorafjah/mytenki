// 天気と操作のアイコン（すべて自作のSVG）
const svg = (b, vb = '0 0 48 48') => `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${b}</svg>`;
const cloud = (c = '#93A5B5', y = 0) => `<path transform="translate(0 ${y})" fill="${c}" d="M14 34a8 8 0 0 1-.6-16A11 11 0 0 1 34.500 17.300 8.500 8.500 0 0 1 35 34Z"/>`;
const sun = (x, y, r) => {
  let s = `<circle cx="${x}" cy="${y}" r="${r}" fill="#F0980C"/>`;
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, p = k => `${(x + Math.cos(a) * r * k).toFixed(1)} ${(y + Math.sin(a) * r * k).toFixed(1)}`;
    s += `<path d="M${p(1.4)}L${p(1.85)}" stroke="#F0980C" stroke-width="3" stroke-linecap="round"/>`;
  }
  return s;
};
const moon = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" fill="#5B6FA8" d="M4-14A14 14 0 1 0 14 5 11.500 11.500 0 0 1 4-14Z"/>`;
const drops = (n, c = '#1769B0', w = 3) => [...Array(n)].map((_, i) => { const x = 24 + (i - (n - 1) / 2) * 8.500; return `<path d="M${x + 1.500} 35l-3 8" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`; }).join('');

export function weather(kind, isDay = true) {
  const orb = isDay ? sun : null;
  switch (kind) {
    case 'clear': return svg(orb ? sun(24, 24, 10) : moon(23, 25, 1.15));
    case 'partly': return svg((orb ? sun(17, 17, 7) : moon(17, 17, .75)) + cloud('#93A5B5', 6));
    case 'cloud': return svg(cloud('#B9C6D1', -4) + `<g transform="translate(3 5)">${cloud('#8496A6')}</g>`);
    case 'fog': return svg('<path d="M9 16h30M13 24h26M9 32h30" stroke="#93A5B5" stroke-width="4" stroke-linecap="round"/>');
    case 'rain': return svg(cloud('#8496A6', -4) + drops(3));
    case 'heavy': return svg(cloud('#5F7182', -4) + drops(4, '#0E4F8A', 4));
    case 'snow': return svg(cloud('#93A5B5', -4) + [14, 24, 34].map((x, i) => `<circle cx="${x}" cy="${i % 2 ? 42 : 37}" r="3" fill="#4A9BD1"/>`).join(''));
    case 'thunder': return svg(cloud('#5F7182', -4) + '<path d="M26 27l-7 10h6l-3 9 10-12h-6l4-7Z" fill="#F0980C"/>');
    default: return svg('<path d="M16 24h16" stroke="#93A5B5" stroke-width="4" stroke-linecap="round"/>');
  }
}
const line = d => svg(`<path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`, '0 0 24 24');
export const ui = {
  gear: line('M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5ZM8 14.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5Z'),
  close: line('M6 6l12 12M18 6L6 18'),
  prev: line('M15 5l-7 7 7 7'), next: line('M9 5l7 7-7 7'),
  edit: line('M4 20l1-4L16 5l3 3L8 19l-4 1ZM13.500 7.500l3 3'),
  search: line('M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13ZM15.500 15.500L20 20'),
  here: line('M12 3v3M12 18v3M3 12h3M18 12h3M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Z'),
  umbrella: line('M12 3v1M3 13a9 9 0 0 1 18 0ZM12 13v5.500a2 2 0 0 1-4 0'),
};
// 歯車
ui.gear = svg('<path fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round" d="M10.300 3h3.400l.5 2.600 1.700.7 2.200-1.500 2.400 2.400-1.500 2.200.7 1.700 2.600.5v3.400l-2.600.5-.7 1.700 1.500 2.200-2.400 2.400-2.200-1.500-1.700.7-.5 2.600h-3.400l-.5-2.600-1.700-.7-2.200 1.500-2.400-2.400 1.500-2.200-.7-1.700L1.700 15v-3.400l2.600-.5.700-1.700-1.500-2.200 2.400-2.400 2.200 1.500 1.700-.7Z" transform="translate(.9 -.6) scale(.94)"/><circle cx="12" cy="12" r="3.200" fill="none" stroke="currentColor" stroke-width="1.800"/>', '0 0 24 24');
