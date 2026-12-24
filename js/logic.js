// 計算だけを集めたファイル（画面には触らない）。tests/logic.test.mjs で確認している。

export const VARS = ['temperature_2m', 'apparent_temperature', 'relative_humidity_2m', 'precipitation',
  'precipitation_probability', 'weather_code', 'wind_speed_10m', 'wind_gusts_10m', 'pressure_msl',
  'uv_index', 'shortwave_radiation', 'is_day'];

/* ---------- 日付と時刻 ---------- */
const pad = n => String(n).padStart(2, '0');
export const isoDate = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const dayGap = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
export const hm = m => { m = ((m % 1440) + 1440) % 1440; return `${Math.floor(m / 60)}:${pad(m % 60)}`; };
export function dateLabel(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return `${d.getUTCMonth() + 1}月${d.getUTCDate()}日（${'日月火水木金土'[d.getUTCDay()]}）`;
}

/* ---------- 予報データの読み出し ---------- */
export function prepare(raw) {
  const idx = new Map();
  raw.hourly.time.forEach((t, i) => idx.set(t.slice(0, 13), i));
  return { h: raw.hourly, idx };
}
// day の 0時から数えた「hour時間目」の値（負や24以上もよい）
export function at(data, name, day, hour) {
  const d = addDays(day, Math.floor(hour / 24));
  const i = data.idx.get(`${d}T${pad(((hour % 24) + 24) % 24)}`);
  const v = i === undefined ? null : data.h[name]?.[i];
  return v === undefined ? null : v;
}
// 1時間ごとの値の間をまっすぐつないで読む
export function lerp(data, name, day, min) {
  const h = Math.floor(min / 60), f = min / 60 - h;
  const a = at(data, name, day, h);
  if (f === 0 || a === null) return a;
  const b = at(data, name, day, h + 1);
  return b === null ? null : a + (b - a) * f;
}

/* ---------- 天気の種類 ---------- */
export function kind(code) {
  if (code === null || code === undefined) return null;
  if (code <= 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloud';
  if (code <= 48) return 'fog';
  if (code >= 95) return 'thunder';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code === 65 || code === 82 || code === 67) return 'heavy';
  return 'rain';
}
export const KIND_NAME = { clear: '晴れ', partly: '晴れ時々くもり', cloud: 'くもり', fog: '霧', thunder: '雷雨', snow: '雪', heavy: '強い雨', rain: '雨' };

/* ---------- 一日の動き ---------- */
// set: {places:[A,B?], go:[出発,到着], noon, ret:bool, back:[出発,到着], nights}
export function plan(set) {
  const two = !!set.places[1];
  const B = two ? 1 : 0;
  const dep = set.go[0], arr = set.go[1] < dep ? set.go[1] + 1440 : set.go[1];
  const pts = [
    { id: 'go0', label: two ? '出る' : '出かける', min: dep, loc: 0 },
    { id: 'go1', label: two ? '着く' : '着く', min: arr, loc: B },
  ];
  const trips = [{ id: 'go', name: '行き', from: dep, to: arr, locs: [0, B] }];
  let retMid = Infinity;
  if (set.ret) {
    let b0 = set.back[0] + 1440 * (set.nights || 0);
    if (b0 < arr) b0 += 1440;
    let b1 = set.back[1] + 1440 * Math.floor(b0 / 1440);
    if (b1 < b0) b1 += 1440;
    pts.push({ id: 'back0', label: '帰る', min: b0, loc: B }, { id: 'back1', label: '帰り着く', min: b1, loc: 0 });
    trips.push({ id: 'back', name: '帰り', from: b0, to: b1, locs: [B, 0] });
    retMid = (b0 + b1) / 2;
  }
  const goMid = (dep + arr) / 2;
  const locAt = m => (m < goMid ? 0 : m < retMid ? B : 0);
  pts.push({ id: 'noon', label: '昼', min: set.noon, loc: locAt(set.noon) });
  pts.sort((a, b) => a.min - b.min);
  return { pts, trips, locAt };
}

/* ---------- 移動中の雨と風 ---------- */
// 雨の値は「その時刻までの1時間」の量なので、移動にかかる時間帯を含む値を見る
export function tripWeather(trip, datas, day) {
  const r = { prob: null, mm: null, gust: null, snow: false, thunder: false };
  const max = (k, v) => { if (v !== null && (r[k] === null || v > r[k])) r[k] = v; };
  const last = Math.max(Math.ceil(trip.to / 60), Math.floor(trip.from / 60) + 1);
  for (const loc of new Set(trip.locs)) {
    for (let h = Math.floor(trip.from / 60) + 1; h <= last; h++) {
      max('prob', at(datas[loc], 'precipitation_probability', day, h));
      max('mm', at(datas[loc], 'precipitation', day, h));
      max('gust', at(datas[loc], 'wind_gusts_10m', day, h));
      const k = kind(at(datas[loc], 'weather_code', day, h));
      if (k === 'snow') r.snow = true;
      if (k === 'thunder') r.thunder = true;
    }
  }
  return r;
}
// 0:なし 1:降るかも 2:降る 3:強く降る
export function rainLevel(t, th) {
  if (t.mm === null && t.prob === null) return null;
  const mm = t.mm || 0, p = t.prob || 0;
  if (mm >= 7) return 3;
  if (mm >= 0.5) return 2;
  if (p >= th || mm >= 0.2) return 1;
  return 0;
}

/* ---------- 気圧 ---------- */
// このアプリの目安。12時間のうちにどれだけ下がるか（hPa）。医学的な基準ではない。
export const PRESS_STEPS = { high: [3, 6, 10], mid: [5, 9, 14], low: [8, 12, 18] };
export const PRESS_NAME = ['おだやか', 'すこし下がる', '下がる', '大きく下がる'];
export function dropAt(data, day, hour) {
  const p = at(data, 'pressure_msl', day, hour);
  if (p === null) return null;
  let d = 0;
  for (let k = 1; k <= 12; k++) {
    const q = at(data, 'pressure_msl', day, hour - k);
    if (q !== null) d = Math.max(d, q - p);
  }
  return d;
}
export function pressure(datas, locAt, day, sens) {
  const steps = PRESS_STEPS[sens];
  let best = null;
  const line = [];
  for (let h = -6; h <= 30; h++) {
    const loc = locAt(h * 60), p = at(datas[loc], 'pressure_msl', day, h), d = dropAt(datas[loc], day, h);
    const lv = d === null ? 0 : steps.filter(s => d >= s).length;
    line.push({ h, p, d, lv });
    if (h >= 0 && h <= 24 && d !== null && (!best || d > best.d + 0.05)) best = { d, h, lv };
  }
  return best && { ...best, line, name: PRESS_NAME[best.lv] };
}

/* ---------- 暑さ指数（小野・登内 2014 の推定式） ---------- */
export function wbgt(ta, rh, sr, ws) {
  if ([ta, rh, sr, ws].some(v => v === null)) return null;
  const s = sr / 1000;
  return 0.735 * ta + 0.0374 * rh + 0.00292 * ta * rh + 7.619 * s - 4.557 * s * s - 0.0572 * ws - 4.064;
}
export const heatName = w => (w >= 31 ? '危険' : w >= 28 ? '厳重警戒' : w >= 25 ? '警戒' : null);

/* ---------- 服装 ---------- */
export function wear(feel) {
  if (feel < 4) return '冬のコートに手袋やマフラー';
  if (feel < 9) return '冬のコート';
  if (feel < 14) return '上着';
  if (feel < 19) return 'うすい上着';
  if (feel < 24) return '長そで1枚';
  return '半そで';
}

/* ---------- まとめ ---------- */
const r0 = v => Math.round(v);
export function analyze(set, datas, day, cfg) {
  const { pts, trips, locAt } = plan(set);
  const tkey = cfg.feel ? 'apparent_temperature' : 'temperature_2m';

  for (const p of pts) {
    p.cells = datas.map(d => {
      const t = lerp(d, 'temperature_2m', day, p.min);
      const y = lerp(d, 'temperature_2m', day, p.min - 1440);
      const h = Math.round(p.min / 60);
      return {
        t, feel: lerp(d, 'apparent_temperature', day, p.min),
        diff: t === null || y === null ? null : r0(t) - r0(y),
        kind: kind(at(d, 'weather_code', day, h)), isDay: at(d, 'is_day', day, h) !== 0,
      };
    });
    p.me = p.cells[p.loc];
    p.v = lerp(datas[p.loc], tkey, day, p.min);
  }
  const ok = pts.filter(p => p.v !== null);
  const out = { pts, trips, locAt, ready: ok.length > 0, complete: ok.length === pts.length, msgs: [] };
  if (!ok.length) return out;

  // 自分にとっての気温差（いる場所・いる時刻だけで比べる）
  const lo = ok.reduce((a, b) => (b.v < a.v ? b : a)), hi = ok.reduce((a, b) => (b.v > a.v ? b : a));
  out.gap = { lo, hi, v: r0(hi.v) - r0(lo.v), over: r0(hi.v) - r0(lo.v) >= cfg.gapTh };

  // 前日の同じ時刻との差（いちばん大きいところ）
  const dd = ok.filter(p => p.me.diff !== null);
  if (dd.length) {
    const p = dd.reduce((a, b) => (Math.abs(b.me.diff) > Math.abs(a.me.diff) ? b : a));
    out.yday = { p, v: p.me.diff, over: Math.abs(p.me.diff) >= cfg.ydayTh };
  }
  for (const t of trips) { t.w = tripWeather(t, datas, day); t.rain = rainLevel(t.w, cfg.rainTh); }
  out.press = pressure(datas, locAt, day, cfg.sens);

  // 季節もの：外に出ている間（最初の出発から最後の到着まで。泊まりなら初日の終わりまで）
  const h0 = Math.floor(pts[0].min / 60), h1 = Math.min(Math.ceil(pts[pts.length - 1].min / 60), h0 + 24);
  for (let h = h0; h <= h1; h++) {
    const d = datas[locAt(h * 60)];
    const w = wbgt(at(d, 'temperature_2m', day, h), at(d, 'relative_humidity_2m', day, h), at(d, 'shortwave_radiation', day, h), at(d, 'wind_speed_10m', day, h));
    if (w !== null && (!out.heat || w > out.heat.v)) out.heat = { v: w, h, name: heatName(w) };
    const u = at(d, 'uv_index', day, h);
    if (u !== null && (!out.uv || u > out.uv.v)) out.uv = { v: u, h };
  }
  // 路面の凍結：前の日の昼から出発までに0.5mm以上ぬれて、夜から出発までに0℃以下になる
  const dh = Math.ceil(trips[0].from / 60);
  let wet = 0, cold = Infinity;
  for (let h = dh - 20; h <= dh; h++) {
    wet += at(datas[0], 'precipitation', day, h) || 0;
    const t = at(datas[0], 'temperature_2m', day, h);
    if (t !== null && h >= dh - 8) cold = Math.min(cold, t);
  }
  out.ice = wet >= 0.5 && cold <= 0;

  /* ひとこと */
  const say = (k, text) => out.msgs.push({ k, text });
  const known = trips.filter(t => t.rain !== null);
  const wetTrips = known.filter(t => t.rain > 0);
  if (wetTrips.length) {
    const both = wetTrips.length === 2 && wetTrips[0].rain === wetTrips[1].rain && wetTrips[0].w.snow === wetTrips[1].w.snow;
    const desc = t => (t.w.snow ? (t.rain === 1 ? '雪かも' : '雪') : ['', '雨かも', '雨', '強い雨'][t.rain]);
    const body = both ? `行きも帰りも${desc(wetTrips[0])}` : wetTrips.map(t => `${t.name}は${desc(t)}`).join('、');
    const sure = wetTrips.some(t => t.rain >= 2);
    say('rain', `${body}。${sure ? '傘がいります' : '折りたたみ傘があると安心'}`);
  } else if (known.length === trips.length) {
    const p = Math.max(...known.map(t => t.w.prob || 0));
    say('dry', p >= 30 ? `傘はなくてもよさそう（雨${p}%）` : '傘はいりません');
  }

  const cold1 = ok.reduce((a, b) => (b.me.feel < a.me.feel ? b : a)), warm1 = ok.reduce((a, b) => (b.me.feel > a.me.feel ? b : a));
  const w0 = wear(cold1.me.feel), w1 = wear(warm1.me.feel);
  if (out.gap.over && w0 !== w1) say('wear', `${w0}を。${hm(warm1.min)}ごろは${r0(warm1.me.t)}℃なので、脱ぎ着できる服で`);
  else say('wear', `${w0}${w0 === '半そで' || w0 === '長そで1枚' ? 'で過ごせます' : 'がちょうどいい気温'}`);

  if (cfg.show.yday && out.yday?.over) say('yday', `前の日の同じ時刻より${Math.abs(out.yday.v)}℃${out.yday.v < 0 ? '低い' : '高い'}（${hm(out.yday.p.min)}ごろ）`);
  if (cfg.show.press && out.press?.lv >= 1) say('press', `気圧が${out.press.name}（${out.press.h}時ごろまでに${out.press.d.toFixed(0)}hPa）`);
  if (cfg.show.ice && out.ice) say('ice', '朝は道がこおっているかもしれません');
  if (cfg.show.heat && out.heat?.name) say('heat', `熱中症に注意（暑さ指数${Math.floor(out.heat.v)}・${out.heat.name}）`);
  if (cfg.show.uv && out.uv?.v >= 5.5) say('uv', `紫外線が強い（${out.uv.h}時ごろ、指数${r0(out.uv.v)}）`);
  if (cfg.show.wind) for (const t of trips) if (t.w.gust >= 12) say('wind', `${t.name}は風が強い（瞬間${r0(t.w.gust)}m/s）`);
  return out;
}

/* ---------- しんどさの記録 ---------- */
// log: {日付:{s:0平気|1すこし|2しんどい, gap, yday, press}}
export function insight(log, need = 5) {
  const rows = Object.values(log), bad = rows.filter(r => r.s > 0), good = rows.filter(r => r.s === 0);
  const res = { bad: bad.length, good: good.length, need, ready: bad.length >= need && good.length >= need };
  if (!res.ready) return res;
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
  res.items = [['press', '気圧の下がり', 'hPa'], ['gap', '1日の気温差', '℃'], ['yday', '前日との気温差', '℃']].map(([k, name, unit]) => {
    const b = bad.map(r => r[k]).filter(Number.isFinite), g = good.map(r => r[k]).filter(Number.isFinite);
    if (b.length < need || g.length < need) return null;
    const mb = mean(b), mg = mean(g), all = [...b.map(v => v - mb), ...g.map(v => v - mg)];
    const sd = Math.sqrt(mean(all.map(v => v * v))) || 1;
    return { k, name, unit, bad: mb, good: mg, effect: (mb - mg) / sd };
  }).filter(Boolean).sort((a, b) => b.effect - a.effect);
  res.top = res.items[0]?.effect >= 0.5 ? res.items[0] : null;
  return res;
}
