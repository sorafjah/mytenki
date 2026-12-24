import * as L from './logic.js';
import { weather, ui } from './icons.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const n0 = v => (v === null || v === undefined ? '–' : String(Math.round(v)).replace(/^-0$/, '0').replace('-', '−'));
const signed = v => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '±0');

/* ---------- 保存 ---------- */
const KEY = 'mytenki:v1', CACHE = 'mytenki:data';
const DEF = {
  layout: 'side', big: false, feel: false, gapTh: 7, ydayTh: 5, rainTh: 50, sens: 'mid', kafunMin: 1, kinds: { sugi: 1, kaba: 1, ine: 0, kiku: 0 },
  show: { sky: 1, temp: 1, gap: 1, yday: 1, press: 1, wind: 0, heat: 1, uv: 1, ice: 1, kafun: 1, log: 0 },
};
const newSet = (name = '通勤') => ({ id: uid(), name, places: [null, null], go: [450, 495], noon: 720, ret: true, back: [1035, 1080], nights: 0 });
let S = { sets: [], cur: null, cfg: structuredClone(DEF), log: {} };
function adopt(o) {
  if (!o || !Array.isArray(o.sets)) return false;
  const okTime = a => Array.isArray(a) && a.length === 2 && a.every(Number.isFinite);
  const sets = o.sets.filter(s => s?.places?.[0] && Number.isFinite(s.places[0].lat) && okTime(s.go) && okTime(s.back));
  S = { sets, cur: sets.some(s => s.id === o.cur) ? o.cur : sets[0]?.id ?? null,
    cfg: { ...structuredClone(DEF), ...o.cfg, show: { ...DEF.show, ...o.cfg?.show }, kinds: { ...DEF.kinds, ...o.cfg?.kinds } }, log: o.log && typeof o.log === 'object' ? o.log : {} };
  if (!L.PRESS_STEPS[S.cfg.sens]) S.cfg.sens = 'mid';
  return true;
}
try { adopt(JSON.parse(localStorage.getItem(KEY))); } catch { /* 保存が使えない環境でも動かす */ }
const save = () => { if (sample) return; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { toast('この端末では保存できません'); } };

/* ---------- 画面の状態 ---------- */
let day = L.isoDate(new Date()), side = 0, sample = null, wx = null, busy = false, err = null, reqNo = 0;
const today = () => L.isoDate(new Date());
let openedOn = today();
const cur = () => sample || S.sets.find(s => s.id === S.cur) || S.sets[0];
const places = set => set.places.filter(Boolean);

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); }

/* ---------- 予報を取りに行く ---------- */
const keyOf = set => places(set).map(p => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`).join('|');
async function load(force) {
  const set = cur(); if (!set) return;
  const key = keyOf(set), no = ++reqNo;
  if (wx?.key !== key) wx = null;
  if (!wx) try { const c = JSON.parse(localStorage.getItem(CACHE)); if (c?.key === key) wx = { key, at: c.at, d: c.raw.map(L.prepare) }; } catch { /* なければ取りに行く */ }
  if (!force && wx && Date.now() - wx.at < 30 * 6e4) { busy = false; err = null; return draw(); }
  busy = true; err = null; draw();
  try {
    const ps = places(set);
    const q = new URLSearchParams({
      latitude: ps.map(p => p.lat.toFixed(2)).join(), longitude: ps.map(p => p.lon.toFixed(2)).join(),
      hourly: L.VARS.join(), timezone: 'auto', past_days: 2, forecast_days: 16, wind_speed_unit: 'ms',
    });
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { signal: AbortSignal.timeout?.(20000) });
    if (!r.ok) throw new Error(r.status);
    let raw = await r.json(); if (!Array.isArray(raw)) raw = [raw];
    if (no !== reqNo) return;
    raw = raw.map(x => ({ hourly: x.hourly }));
    wx = { key, at: Date.now(), d: raw.map(L.prepare) };
    try { localStorage.setItem(CACHE, JSON.stringify({ key, at: wx.at, raw })); } catch { /* 容量不足は無視 */ }
  } catch { if (no !== reqNo) return; err = '予報を取りに行けませんでした。電波を確かめて、もう一度読みこんでください。'; }
  busy = false; draw();
}

/* ---------- 色：気温 → 帯の色 ---------- */
const STOPS = [[-5, 176, 190, 232], [5, 176, 212, 240], [13, 184, 228, 222], [20, 214, 234, 178], [26, 253, 224, 138], [32, 250, 184, 122], [37, 242, 146, 122]];
function tcolor(t) {
  if (t === null || t === undefined) return '#E3EAF0';
  if (t <= STOPS[0][0]) return `rgb(${STOPS[0].slice(1)})`;
  for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) {
    const a = STOPS[i - 1], b = STOPS[i], f = (t - a[0]) / (b[0] - a[0]);
    return `rgb(${[1, 2, 3].map(k => Math.round(a[k] + (b[k] - a[k]) * f))})`;
  }
  return `rgb(${STOPS.at(-1).slice(1)})`;
}

/* ---------- えがく ---------- */
function draw() {
  document.documentElement.style.setProperty('--fs', S.cfg.big ? '19px' : '16px');
  const app = $('#app'), set = cur();
  if (!set) { app.innerHTML = hello(); return; }
  const cfg = S.cfg, t = today(), gapDays = L.dayGap(t, day);
  const ds = wx?.d, two = places(set).length === 2;
  const A = ds ? L.analyze(set, ds, day, cfg) : null;

  let h = `<header class="top"><h1>マイ天気予報</h1><button class="icon" data-a="settings" aria-label="設定">${ui.gear}</button></header>`;
  if (sample) h += `<div class="note">これは見本（東京駅と横浜駅）です。<button class="link" data-a="newset">自分の場所を登録する</button></div>`;
  else h += `<nav class="sets" aria-label="いつものセット">${S.sets.map(s => `<button data-a="set" data-v="${s.id}" aria-pressed="${s.id === set.id}">${esc(s.name)}</button>`).join('')}<button data-a="editset">場所と時刻を変える</button><button data-a="newset">＋セット</button></nav>`;
  h += `<div class="days"><button class="chip" data-a="day" data-v="0" aria-pressed="${gapDays === 0}">今日</button><button class="chip" data-a="day" data-v="1" aria-pressed="${gapDays === 1}">あした</button>
    <label class="pick ${gapDays !== 0 && gapDays !== 1 ? 'on' : ''}">日付<input type="date" data-c="date" value="${day}" min="${L.addDays(t, -1)}" max="${L.addDays(t, 15)}" aria-label="日付をえらぶ"></label>
    <button class="icon" data-a="step" data-v="-1" aria-label="前の日" ${gapDays <= -1 ? 'disabled style="opacity:.3"' : ''}>${ui.prev}</button><button class="icon" data-a="step" data-v="1" aria-label="次の日" ${gapDays >= 15 ? 'disabled style="opacity:.3"' : ''}>${ui.next}</button></div>
    <p class="date"><b>${L.dateLabel(day)}</b>${gapDays >= 5 ? '　先の日なので参考まで' : ''}</p>`;

  if (err) h += `<div class="note" style="margin-top:12px">${err}${wx ? `<br>いまは${stamp(wx.at)}の予報を出しています。` : ''} <button class="link" data-a="reload">もう一度読みこむ</button></div>`;
  if (!A) h += err ? '' : '<p class="loading">予報を読みこんでいます</p>';
  else if (!A.ready) h += '<p class="loading">この日の予報はまだありません</p>';
  else {
    h += `<ul class="say">${A.msgs.map((m, i) => `<li class="${m.k}${i === 0 ? ' lead' : ''}">${esc(m.text)}</li>`).join('')}</ul>`;
    if (!A.complete) h += '<div class="note">帰りの日の予報は、まだ一部しか出ていません。</div>';
    h += `<div class="wide"><div>${road(set, A, two)}</div><div>${gapBox(A, set)}${ydayBox(A)}${pressBox(A)}${windBox(A)}${seasonBox(A)}${pollenBox(A, set)}${logBox(A)}${addBox()}</div></div>`;
  }
  if (wx) h += `<footer><p>${busy ? '新しい予報を読みこんでいます' : `${stamp(wx.at)}に読みこんだ予報`} <button class="link" data-a="reload">更新する</button></p>
    <p>天気のデータ：<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>（CC BY 4.0）を加工して表示。場所の検索：<a href="https://maps.gsi.go.jp/" target="_blank" rel="noopener">国土地理院</a>、Open-Meteo。</p>
    <p>警報や大雨の判断には<a href="https://www.jma.go.jp/bosai/" target="_blank" rel="noopener">気象庁の防災情報</a>を見てください。</p></footer>`;
  const sc = $('.sets')?.scrollLeft; app.innerHTML = h; if (sc) $('.sets').scrollLeft = sc;
  ribbon(A);
}
const stamp = ms => { const d = new Date(ms); return `${L.isoDate(d) === today() ? '' : `${d.getMonth() + 1}/${d.getDate()} `}${L.hm(d.getHours() * 60 + d.getMinutes())}`; };

const timeOpts = v => [...Array(96)].map((_, i) => `<option value="${i * 15}" ${i * 15 === v ? 'selected' : ''}>${L.hm(i * 15)}</option>`).join('');
const timeOf = (set, id) => ({ go0: set.go[0], go1: set.go[1], noon: set.noon, back0: set.back[0], back1: set.back[1] }[id]);

function road(set, A, two) {
  const cfg = S.cfg, ps = places(set), split = two && cfg.layout === 'side';
  const cols = split ? [0, 1] : [two ? side : 0];
  let h = '';
  if (two && !split) h += `<div class="seg" role="group" aria-label="見る場所">${ps.map((p, i) => `<button data-a="side" data-v="${i}" aria-pressed="${side === i}">${esc(p.label)}</button>`).join('')}</div>`;
  h += `<div class="road ${split ? '' : 'one'}"><svg class="ribbon"></svg><div class="row head"><span></span>${cols.map(c => `<div class="pl">${esc(ps[c].label)}${ps[c].name !== ps[c].label ? `<small>${esc(ps[c].name)}</small>` : ''}</div>`).join('')}</div>`;
  A.pts.forEach((p, i) => {
    if (i) {
      const tr = A.trips.find(t => `${t.id}1` === p.id && A.pts[i - 1].id === `${t.id}0`);
      if (tr) {
        const pr = tr.w.prob === null ? '' : `雨${tr.w.prob}%`, wet = tr.rain > 0;
        h += `<div class="gap trip"><span class="tag ${wet ? 'wet' : ''}">${tr.name} ${tr.to - tr.from}分${cfg.show.sky && pr ? `　${pr}` : ''}${cfg.show.sky && wet && tr.w.mm >= 0.2 ? `　${tr.w.mm.toFixed(1)}mm` : ''}</span></div>`;
      } else h += '<div class="gap"></div>';
    }
    const off = Math.floor(p.min / 1440);
    h += `<div class="row"><div class="when"><b>${L.hm(p.min)}</b><span>${off ? `<em class="nextday" style="font-style:normal">${L.dateLabel(L.addDays(day, off)).replace(/（.*/, '')}</em><br>` : ''}${p.label}</span>
      <select data-c="time" data-k="${p.id}" aria-label="${p.label}時刻">${timeOpts(timeOf(set, p.id))}</select></div>`;
    for (const c of cols) {
      const x = p.cells[c], me = p.loc === c, low = [];
      if (cfg.show.temp && cfg.feel) low.push(`体感 ${n0(x.feel)}℃`);
      if (cfg.show.yday && x.diff !== null) low.push(`前日より ${me && Math.abs(x.diff) >= cfg.ydayTh ? `<b>${signed(x.diff)}</b>` : signed(x.diff)}`);
      const none = x.t === null;
      h += `<div class="cell ${me ? 'me' : ''}" ${me ? `data-me="${i}" style="--c:${tcolor(x.t)}"` : ''}>${none ? '<span class="x">予報なし</span>' :
        `${cfg.show.sky ? `<span role="img" aria-label="${L.KIND_NAME[x.kind] || ''}">${weather(x.kind, x.isDay)}</span>` : ''}${cfg.show.temp ? `<span class="t">${n0(x.t)}°</span>` : ''}${low.length ? `<span class="x">${low.join('<br>')}</span>` : ''}`}</div>`;
    }
    h += '</div>';
  });
  return h + '</div><p class="fine">色のついたほうが、その時刻に自分がいる場所。時刻はタップで変えられます（15分ごと）。</p>';
}
// 自分のいる場所をたどる帯
function ribbon(A) {
  const box = $('.road'), s = $('.ribbon'); if (!box || !A) return;
  const o = box.getBoundingClientRect(); s.setAttribute('viewBox', `0 0 ${o.width} ${o.height}`);
  let defs = '', body = '';
  for (let i = 1; i < A.pts.length; i++) {
    const a = $(`[data-me="${i - 1}"]`), b = $(`[data-me="${i}"]`); if (!a || !b) continue;
    const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    const x0 = p.left + p.width / 2 - o.left, y0 = p.bottom - o.top - 1, x1 = q.left + q.width / 2 - o.left, y1 = q.top - o.top + 1, m = (y0 + y1) / 2;
    defs += `<linearGradient id="g${i}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}"><stop stop-color="${tcolor(A.pts[i - 1].me.t)}"/><stop offset="1" stop-color="${tcolor(A.pts[i].me.t)}"/></linearGradient>`;
    // 横に渡る区間が細くならないよう、直線に近いときも同じ太さの塗りにする
    body += x0 === x1 ? `<rect x="${x0 - 9}" y="${y0}" width="18" height="${y1 - y0}" fill="${tcolor(A.pts[i].me.t)}"/>` : `<path d="M${x0} ${y0}C${x0} ${m + 8} ${x1} ${m - 8} ${x1} ${y1}" fill="none" stroke="url(#g${i})" stroke-width="18"/>`;
  }
  s.innerHTML = `<defs>${defs}</defs>${body}`;
}

function gapBox(A, set) {
  if (!S.cfg.show.gap) return '';
  const g = A.gap, ps = places(set), lo = g.lo.v, hi = g.hi.v, vals = A.pts.filter(p => p.v !== null);
  const span = Math.max(hi - lo, 1), pos = v => ((v - lo) / span) * 100;
  const grad = [0, .25, .5, .75, 1].map(f => `${tcolor(lo + span * f)} ${f * 100}%`).join();
  const nm = p => { const o = Math.floor(p.min / 1440); return `${o ? L.dateLabel(L.addDays(day, o)).replace(/（.*/, ' ') : ''}${L.hm(p.min)} ${ps[p.loc].label}`; };
  return `<section class="b"><h2>自分にとっての気温差</h2><p class="big ${g.over ? 'hot' : ''}">${g.v}℃${g.over ? '　大きめ' : ''}</p>
    <p class="why">${S.cfg.feel ? '体感温度で、' : ''}いちばん低い ${esc(nm(g.lo))} と、いちばん高い ${esc(nm(g.hi))} の差</p>
    ${g.v > 0 ? `<div class="scale" aria-hidden="true"><div class="bar" style="background:linear-gradient(90deg,${grad})"></div>
      ${vals.filter(p => p !== g.lo && p !== g.hi).map(p => `<span style="position:absolute;left:${pos(p.v)}%;top:23px;height:18px;width:2px;background:var(--ink)"></span>`).join('')}
      <span class="p l" style="left:0">${n0(lo)}°</span><span class="q l" style="left:0">${esc(nm(g.lo))}</span><span class="p r" style="left:100%">${n0(hi)}°</span><span class="q r" style="left:100%">${esc(nm(g.hi))}</span></div>` : ''}</section>`;
}
function ydayBox(A) {
  if (!S.cfg.show.yday || !A.yday) return '';
  const y = A.yday;
  return `<section class="b"><h2>前日との気温差</h2><p class="big ${y.over ? 'hot' : ''}">${y.v === 0 ? 'ほぼ同じ' : `${Math.abs(y.v)}℃${y.v < 0 ? '低い' : '高い'}`}</p>
    <p class="why">${L.hm(y.p.min)}の気温を、同じ場所の前日の同じ時刻と比べて${y.v === 0 ? '' : '（いちばん差が大きい時刻）'}</p></section>`;
}
function pressBox(A) {
  if (!S.cfg.show.press || !A.press) return '';
  const pr = A.press, ln = pr.line.filter(q => q.p !== null), W = 340, H = 136, L0 = 6, R = 334, T = 24, B = 96;
  const mn = Math.min(...ln.map(q => q.p)), mx = Math.max(...ln.map(q => q.p)), mid = (mn + mx) / 2, half = Math.max((mx - mn) / 2, 5);
  const X = h => L0 + (h + 6) / 36 * (R - L0), Y = p => B - (p - (mid - half)) / (2 * half) * (B - T);
  let wash = '';
  for (const q of ln) if (q.lv > 0 && q.h >= 0 && q.h <= 24) wash += `<rect x="${X(q.h - .5)}" y="${T - 8}" width="${X(1) - X(0) + .4}" height="${B - T + 16}" fill="var(--press-wash)"/>`;
  const pk = ln.find(q => q.h === pr.h), hiP = ln.filter(q => q.h <= pr.h && q.h >= pr.h - 12).reduce((a, b) => (b.p > a.p ? b : a));
  const lab = (q, dy) => `<circle cx="${X(q.h)}" cy="${Y(q.p)}" r="4" fill="var(--press)"/><text x="${Math.min(Math.max(X(q.h), 22), W - 22)}" y="${Y(q.p) + dy}" text-anchor="middle" style="fill:var(--ink)">${q.p.toFixed(0)}</text>`;
  return `<section class="b"><h2>気圧の下がり方のめやす</h2><p class="big p${pr.lv}">${pr.name}</p>
    <p class="why">${pr.lv ? `${pr.h}時ごろまでの12時間で${pr.d.toFixed(0)}hPa下がります` : `12時間での下がりは、大きくても${pr.d.toFixed(0)}hPa`}</p>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="気圧の変化。最高${mx.toFixed(0)}、最低${mn.toFixed(0)}ヘクトパスカル">${wash}
      ${[0, 6, 12, 18, 24].map(h => `<path d="M${X(h)} ${T - 8}V${B + 8}" stroke="var(--line)"/><text x="${X(h)}" y="${B + 30}" text-anchor="middle">${h}時</text>`).join('')}
      <path d="${ln.map((q, i) => `${i ? 'L' : 'M'}${X(q.h).toFixed(1)} ${Y(q.p).toFixed(1)}`).join('')}" fill="none" stroke="var(--press)" stroke-width="2.5" stroke-linejoin="round"/>
      ${pr.d >= 1 ? lab(hiP, -9) + lab(pk, 18) : ''}</svg>
    <p class="fine">${pr.line.some(q => q.lv) ? '色の時間帯は、下がり方が大きいところ。' : ''}単位はhPa。このアプリのめやすで、診断ではありません。感じ方は人によってちがうので、敏感さは設定で変えられます。</p></section>`;
}
function windBox(A) {
  if (!S.cfg.show.wind) return '';
  return `<section class="b"><h2>移動中の雨と風</h2><dl class="kv">${A.trips.map(t => `<dt>${t.name} ${L.hm(t.from)}〜${L.hm(t.to)}</dt><dd>${t.rain === null ? '予報なし' : `${t.w.snow ? '雪' : '雨'} ${t.w.prob === null ? '' : `${t.w.prob}%　`}${(t.w.mm || 0).toFixed(1)}mm/時<br>風 最大瞬間 ${n0(t.w.gust)}m/s`}</dd>`).join('')}</dl></section>`;
}
function seasonBox(A) {
  const s = S.cfg.show, r = [];
  if (s.heat && A.heat?.name) r.push(['熱中症', `${A.heat.name}（暑さ指数 ${Math.floor(A.heat.v)}、${A.heat.h % 24}時ごろ）`]);
  if (s.uv && A.uv?.v >= 2.5) r.push(['紫外線', `${A.uv.v >= 7.5 ? '非常に強い' : A.uv.v >= 5.5 ? '強い' : '中くらい'}（指数 ${n0(A.uv.v)}、${A.uv.h % 24}時ごろ）`]);
  if (s.ice && A.ice) r.push(['路面', '朝は凍っているかも']);
  if (!r.length) return '';
  return `<section class="b"><h2>季節の注意</h2><dl class="kv">${r.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>${s.heat && A.heat?.name ? '<p class="fine">暑さ指数は気温・湿度・日ざし・風からの推定です。</p>' : ''}</section>`;
}
function pollenBox(A, set) {
  const p = A.pollen; if (!p) return '';
  const where = set.places[1] ? `${places(set)[p.loc].label}のあたり。` : '';
  return `<section class="b"><h2>花粉</h2><p class="big ${p.lv >= 3 ? 'hot' : ''}">${L.POLLEN_NAME[p.lv]}</p>
    <p class="why">${esc(where)}${p.names.join('・')}の時期${p.why.length ? `。${p.why.join('、')}` : ''}<br>${L.POLLEN_TIP[p.lv]}</p>
    <p class="fine">時期と天気から出したこのアプリのめやすで、飛んでいる量の予報ではありません。<a href="https://weathernews.jp/pollen/" target="_blank" rel="noopener">花粉の予報を見る</a></p></section>`;
}
// 設定に出す「次はいつごろ」の説明
function pollenWhen() {
  const set = cur(), reg = set && L.region(set.places[0]);
  if (!set) return '';
  if (!reg) return 'いつもの場所の地域は、花粉のめやすの対象外です。';
  const list = Object.entries(L.POLLEN).filter(([k, v]) => S.cfg.kinds[k] && v.season[reg]);
  if (!list.length) return 'この地域で気にする花粉が選ばれていません。';
  const md = x => `${+x.slice(0, 2)}月${+x.slice(3) <= 10 ? '上旬' : +x.slice(3) <= 20 ? '中旬' : '下旬'}`;
  return `${esc(set.places[0].label)}の地域では、${list.map(([, v]) => `${v.name}が${md(v.season[reg][0])}〜${md(v.season[reg][3])}`).join('、')}ごろ。`;
}
const FEEL = ['平気', 'すこし', 'しんどい'];
function logBox(A) {
  if (!S.cfg.show.log || sample) return '';
  const past = L.dayGap(today(), day) <= 0, r = S.log[day], I = L.insight(S.log);
  let t;
  if (!I.ready) t = `「平気」の日と、それ以外の日が${I.need}日ずつたまると、ちがいを比べます（いま ${I.good}日と${I.bad}日）。`;
  else t = `${I.top ? `<b>いまの記録では、しんどい日は${I.top.name}が大きめ</b>です。` : '気圧や気温差に、はっきりしたちがいはまだ見えません。'}<br>${I.items.map(i => `${i.name}：しんどい日 ${i.bad.toFixed(1)}${i.unit}／平気な日 ${i.good.toFixed(1)}${i.unit}`).join('<br>')}`;
  return `<section class="b"><h2>${day === today() ? '今日' : 'この日'}のからだ</h2>${past ? `<div class="feel3">${FEEL.map((f, i) => `<button data-a="log" data-v="${i}" aria-pressed="${r?.s === i}">${f}</button>`).join('')}</div>` : '<p class="why">その日になったら記録できます。</p>'}
    <p class="why">${t}</p><p class="fine">記録はこの端末の中だけに残ります。見えるのは傾向で、原因とはかぎりません。${Object.keys(S.log).length ? ' <button class="link" data-a="logs">記録を見る</button>' : ''}</p></section>`;
}
const ITEMS = {
  wind: '移動中の雨と風', log: 'しんどかった記録', kafun: '花粉', gap: '自分の気温差', yday: '前日との気温差', press: '気圧',
};
function addBox() {
  const off = Object.keys(ITEMS).filter(k => !S.cfg.show[k] && !(sample && k === 'log'));
  return off.length ? `<section class="b"><h2>ほかに出せるもの</h2><div class="add">${off.map(k => `<button data-a="show" data-v="${k}">＋ ${ITEMS[k]}</button>`).join('')}</div></section>` : '';
}
function hello() {
  const c = [3, 6, 12, 9, 6].map(tcolor);
  return `<header class="top"><h1>マイ天気予報</h1><button class="icon" data-a="settings" aria-label="設定">${ui.gear}</button></header><div class="hello"><h2>家と行き先、2か所の天気を自分の時刻で見る</h2>
  <svg class="demo" viewBox="0 0 340 196" role="img" aria-label="朝は家、昼は職場、夕方は家。いる場所の気温を帯でつないだ図"><defs><linearGradient id="d1" x1="0" x2="1"><stop stop-color="${c[0]}"/><stop offset="1" stop-color="${c[2]}"/></linearGradient></defs>
    <path d="M130 40C130 84 260 54 260 98C260 142 130 112 130 156" fill="none" stroke="url(#d1)" stroke-width="18"/>
    ${[[130, 30, c[0], '3°'], [260, 98, c[2], '12°'], [130, 166, c[4], '6°']].map(([x, y, f, t]) => `<rect x="${x - 50}" y="${y - 24}" width="100" height="48" rx="10" fill="${f}"/><text x="${x}" y="${y + 8}" text-anchor="middle" style="font-size:22px;font-weight:700">${t}</text>`).join('')}
    <text x="0" y="35">7:30 家</text><text x="0" y="103">12:00 職場</text><text x="0" y="171">18:00 家</text></svg>
  <p>場所と、出る時刻・帰る時刻を登録すると、傘・服装・気温差・気圧の下がり方が開いてすぐわかります。登録はこの端末の中だけに残ります。</p>
  <button class="btn full" data-a="newset">場所を登録する</button><button class="btn sub full" data-a="sample">見本を見る</button></div>`;
}

/* ---------- シート ---------- */
const dlg = $('#sheet');
let sheet = null, draft = null, finding = 0, results = null, findMsg = '';
function openSheet(name) { sheet = name; drawSheet(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
function drawSheet() {
  const [title, body] = { settings: settingsV, set: setV, find: findV, logs: logsV, backup: backupV }[sheet]();
  const y = dlg.scrollTop;
  dlg.innerHTML = `<div class="sh"><h2 id="sheet-title">${title}</h2><button class="icon" data-a="close" aria-label="とじる">${ui.close}</button></div><div class="sb">${body}</div>`;
  dlg.scrollTop = y;
}
const seg = (k, opts, val) => `<div class="seg" role="group">${opts.map(([v, t]) => `<button data-a="cfg" data-k="${k}" data-v="${v}" aria-pressed="${String(val) === String(v)}">${t}</button>`).join('')}</div>`;
const sw = (k, t, sub, on = S.cfg.show[k]) => `<label class="sw"><span>${t}${sub ? `<small>${sub}</small>` : ''}</span><input type="checkbox" role="switch" data-c="show" data-k="${k}" ${on ? 'checked' : ''}></label>`;
function settingsV() {
  const c = S.cfg, s = c.show, opt = (k, t, sub, more) => `<div class="opt">${sw(k, t, sub)}${s[k] && more ? `<div class="more">${more}</div>` : ''}</div>`;
  return ['設定', `<h3>出すもの</h3>
    ${opt('sky', '天気と雨', '', `<p class="lab">傘をすすめる雨の確率</p>${seg('rainTh', [[30, '30%から'], [50, '50%から'], [70, '70%から']], c.rainTh)}`)}
    ${opt('temp', '気温', '', `<label class="sw"><span>体感温度も出す<small>気温差も体感で計算します</small></span><input type="checkbox" role="switch" data-c="feel" ${c.feel ? 'checked' : ''}></label>`)}
    ${opt('gap', '自分にとっての気温差', '出る・着く・昼・帰りの中での差', `<p class="lab">「大きめ」と知らせる差</p>${seg('gapTh', [[5, '5℃'], [7, '7℃'], [10, '10℃'], [13, '13℃']], c.gapTh)}`)}
    ${opt('yday', '前日との気温差', '', `<p class="lab">知らせる差</p>${seg('ydayTh', [[3, '3℃'], [5, '5℃'], [7, '7℃'], [10, '10℃']], c.ydayTh)}`)}
    ${opt('press', '気圧の下がり方', '頭痛などのめやすに', `<p class="lab">自分の敏感さ</p>${seg('sens', [['low', 'にぶめ'], ['mid', 'ふつう'], ['high', '敏感']], c.sens)}<p class="fine">12時間で${L.PRESS_STEPS[c.sens][0]}hPa下がると知らせます。</p>`)}
    ${opt('wind', '移動中の雨と風')}
    ${opt('log', 'しんどかった記録', '毎日ひと押し。気圧と気温差のどちらに弱いか比べます')}
    ${opt('kafun', '花粉', '必要な日だけ出ます', `<p class="lab">どのくらいから出すか</p>${seg('kafunMin', [[1, 'すべて'], [2, '中以上'], [3, '多い日']], c.kafunMin)}<p class="lab">気にする花粉</p>${Object.entries(L.POLLEN).map(([k, v]) => `<label class="sw"><span>${v.name}${k === 'kaba' ? '<small>北海道だけ</small>' : ''}</span><input type="checkbox" role="switch" data-c="kind" data-k="${k}" ${c.kinds[k] ? 'checked' : ''}></label>`).join('')}<p class="fine">${pollenWhen()}</p>`)}
    <h3>季節の注意（あてはまる日だけ出ます）</h3>
    ${opt('heat', '熱中症')}${opt('uv', '紫外線')}${opt('ice', '路面の凍結')}
    <h3>見せ方</h3><div class="more"><p class="lab">2か所の見せ方</p>${seg('layout', [['side', '横に並べる'], ['tab', '切り替える']], c.layout)}</div>
    <div class="more"><p class="lab">文字の大きさ</p>${seg('big', [['false', 'ふつう'], ['true', '大きい']], c.big)}</div>
    <h3>この端末のデータ</h3><p class="sub">場所・設定・記録は、この端末の中だけに保存します。予報を調べるときだけ、約1kmに丸めた位置を天気サービスに送ります。毎日使うなら、ホーム画面に追加しておくと消えにくくなります。</p>
    <button class="link" data-a="backup">控えを取る・戻す</button>`];
}
const placeLine = (i, title) => {
  const p = draft.places[i];
  return `<div class="place"><h3 style="margin:10px 0 0">${title}</h3>${p ? `<div class="where"><span>${esc(p.name)}</span><span><button class="link" data-a="find" data-v="${i}">変える</button>${i ? ' <button class="danger" data-a="noplace" style="margin-left:10px">はずす</button>' : ''}</span></div>
    <label class="f" style="margin:4px 0 0"><span>呼び名</span><input data-c="label" data-k="${i}" value="${esc(p.label)}" maxlength="8"></label>` : `<button class="btn ${i ? 'sub' : ''} full" style="margin-top:8px" data-a="find" data-v="${i}">${i ? '行き先をえらぶ' : '場所をえらぶ'}</button>`}</div>`;
};
function setV() {
  const d = draft, sel = (k, v, t) => `<label class="f"><span>${t}</span><select data-c="dt" data-k="${k}">${timeOpts(v)}</select></label>`;
  const has = !!d.places[0];
  return [S.sets.some(s => s.id === d.id) ? '場所と時刻' : '新しいセット', `<label class="f"><span>セットの名前</span><input data-c="name" value="${esc(d.name)}" maxlength="10" list="names"><datalist id="names"><option>通勤<option>通学<option>旅行<option>帰省</datalist></label>
    ${placeLine(0, 'いつもの場所')}${placeLine(1, '行き先（なくてもよい）')}
    <h3>時刻</h3><div class="two">${sel('go0', d.go[0], '出る')}${sel('go1', d.go[1], '着く')}</div>
    ${sel('noon', d.noon, '昼の気温を見る時刻')}
    <label class="sw"><span>帰りも見る</span><input type="checkbox" role="switch" data-c="ret" ${d.ret ? 'checked' : ''}></label>
    ${d.ret ? `<div class="two">${sel('back0', d.back[0], '帰る')}${sel('back1', d.back[1], '帰り着く')}</div><label class="f"><span>帰る日</span><select data-c="nights">${[...Array(8)].map((_, i) => `<option value="${i}" ${i === d.nights ? 'selected' : ''}>${i ? `${i}泊して帰る` : '同じ日'}</option>`).join('')}</select></label>` : ''}
    <div class="acts"><button class="btn full" data-a="saveset" ${has ? '' : 'disabled style="opacity:.4"'}>保存する</button>${S.sets.some(s => s.id === d.id) ? '<button class="danger" data-a="delset">このセットを消す</button>' : ''}</div>`];
}
function findV() {
  return [finding ? '行き先をさがす' : '場所をさがす', `<form class="find" data-f="find"><input class="in" id="q" type="search" enterkeyhint="search" placeholder="駅名・市区町村・建物" aria-label="場所の名前" autocomplete="off"><button class="btn" aria-label="さがす">${ui.search}</button></form>
    <button class="link" data-a="here">いまいる場所を使う</button><p class="sub" role="status">${findMsg}</p>
    <div class="res">${(results || []).map((r, i) => `<button data-a="use" data-v="${i}">${esc(r.name)}<small>${esc(r.sub)}</small></button>`).join('')}</div>
    <div class="acts"><button class="btn sub" data-a="backset">もどる</button></div>`];
}
const logsV = () => ['からだの記録', `<ul class="logs">${Object.keys(S.log).sort().reverse().map(k => `<li><span>${L.dateLabel(k)}　<b>${FEEL[S.log[k].s]}</b></span><button class="danger" data-a="dellog" data-v="${k}">消す</button></li>`).join('') || '<li>まだ記録はありません</li>'}</ul>`];
const backupV = () => ['控えを取る・戻す', `<p class="sub" style="margin:10px 0">機種を変えるときなどに。控えには登録した場所とからだの記録が入るので、人に渡さないでください。</p><button class="btn full" data-a="export">控えのファイルを保存する</button>
  <label class="f" style="margin-top:24px"><span>控えから戻す（いまの登録は置きかわります）</span><input type="file" data-c="import" accept="application/json,.json" style="padding:10px"></label>`];

/* ---------- 場所さがし ---------- */
const PREF = '北海道 青森県 岩手県 宮城県 秋田県 山形県 福島県 茨城県 栃木県 群馬県 埼玉県 千葉県 東京都 神奈川県 新潟県 富山県 石川県 福井県 山梨県 長野県 岐阜県 静岡県 愛知県 三重県 滋賀県 京都府 大阪府 兵庫県 奈良県 和歌山県 鳥取県 島根県 岡山県 広島県 山口県 徳島県 香川県 愛媛県 高知県 福岡県 佐賀県 長崎県 熊本県 大分県 宮崎県 鹿児島県 沖縄県'.split(' ');
async function find(q) {
  q = q.trim(); if (!q) return;
  findMsg = 'さがしています'; results = null; drawSheet(); $('#q').value = q;
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout?.(12000) }); if (!r.ok) throw 0; return r.json(); };
  const [jp, world] = await Promise.allSettled([
    get('https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + encodeURIComponent(q)),
    q.length > 1 ? get('https://geocoding-api.open-meteo.com/v1/search?count=6&language=ja&name=' + encodeURIComponent(q)) : { results: [] }]);
  const out = [];
  if (jp.status === 'fulfilled') {
    const score = t => (t === q ? 0 : t.endsWith(q) ? 1 : t.startsWith(q) ? 2 : t.includes(q) ? 3 : 9);
    for (const f of jp.value) {
      const name = f.properties.title, [lon, lat] = f.geometry.coordinates;
      const pref = PREF[parseInt(String(f.properties.addressCode || '').padStart(5, '0').slice(0, 2), 10) - 1];
      out.push({ name, lat, lon, sub: PREF.some(p => name.startsWith(p)) ? '住所' : pref || '', w: score(name) });
    }
    const seen = new Set(); // 同じ駅が路線ごとに出てくるのをまとめる
    for (let i = 0; i < out.length; i++) { const k = `${out[i].name}|${out[i].sub}|${out[i].lat.toFixed(1)}|${out[i].lon.toFixed(1)}`; if (seen.has(k)) out.splice(i--, 1); else seen.add(k); }
    out.sort((a, b) => a.w - b.w); out.length = Math.min(out.length, 20);
  }
  if (world.status === 'fulfilled') for (const r of world.value.results || []) if (r.country_code !== 'JP') out.push({ name: r.name, lat: r.latitude, lon: r.longitude, sub: [r.country, r.admin1].filter(Boolean).join(' ') });
  results = out;
  findMsg = out.length ? '' : jp.status === 'rejected' && world.status === 'rejected' ? '検索につながりませんでした。電波を確かめて、もう一度さがしてください。' : '見つかりませんでした。「○○市」や「○○駅」のように入れてみてください。';
  if (sheet === 'find') { drawSheet(); $('#q').value = q; }
}
function here() {
  if (!navigator.geolocation) { findMsg = 'この端末では使えません。名前でさがしてください。'; return drawSheet(); }
  findMsg = '場所を調べています'; drawSheet();
  navigator.geolocation.getCurrentPosition(async g => {
    const lat = +g.coords.latitude.toFixed(2), lon = +g.coords.longitude.toFixed(2); let name = 'いまの場所';
    try { const r = await (await fetch(`https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${lat}&lon=${lon}`)).json(); if (r.results?.lv01Nm && r.results.lv01Nm !== '－') name = `${r.results.lv01Nm}のあたり`; } catch { /* 名前がなくても使える */ }
    if (sheet === 'find') use({ name, lat, lon });
  }, () => { findMsg = '場所を使う許可がありません。名前でさがしてください。'; if (sheet === 'find') drawSheet(); }, { timeout: 15000, maximumAge: 6e5 });
}
function use(r) {
  const old = draft.places[finding];
  draft.places[finding] = { name: r.name, lat: +r.lat.toFixed(2), lon: +r.lon.toFixed(2), label: old?.label || (finding ? (/旅/.test(draft.name) ? '旅先' : /学/.test(draft.name) ? '学校' : /勤/.test(draft.name) ? '職場' : '行き先') : '家') };
  results = null; findMsg = ''; openSheet('set');
}

/* ---------- 操作 ---------- */
const TK = { go0: ['go', 0], go1: ['go', 1], back0: ['back', 0], back1: ['back', 1] };
const setTime = (o, k, v) => { if (k === 'noon') o.noon = v; else o[TK[k][0]][TK[k][1]] = v; };
const goDay = d => { const t = today(), g = L.dayGap(t, d); day = g < -1 ? L.addDays(t, -1) : g > 15 ? L.addDays(t, 15) : d; draw(); };
const acts = {
  settings: () => openSheet('settings'), close: () => dlg.close(), reload: () => load(true),
  set: v => { S.cur = v; side = 0; save(); load(); },
  day: v => goDay(L.addDays(today(), +v)), step: v => goDay(L.addDays(day, +v)),
  side: v => { side = +v; draw(); },
  sample: () => { sample = { ...newSet('見本'), id: 'sample', places: [{ name: '東京駅', label: '家', lat: 35.68, lon: 139.77 }, { name: '横浜駅', label: '職場', lat: 35.47, lon: 139.62 }] }; load(); },
  newset: () => { draft = newSet(S.sets.length ? '旅行' : '通勤'); openSheet('set'); },
  editset: () => { draft = structuredClone(cur()); draft.places[1] ??= null; openSheet('set'); },
  find: v => { finding = +v; results = null; findMsg = ''; openSheet('find'); $('#q').focus(); },
  backset: () => openSheet('set'), here, use: v => use(results[+v]),
  noplace: () => { draft.places[1] = null; drawSheet(); },
  saveset: () => {
    if (!draft.places[0]) return;
    draft.name = draft.name.trim() || 'マイセット'; for (const p of places(draft)) p.label = p.label.trim() || p.name;
    sample = null; const i = S.sets.findIndex(s => s.id === draft.id); if (i < 0) S.sets.push(draft); else S.sets[i] = draft;
    S.cur = draft.id; side = 0; save(); dlg.close(); load();
  },
  delset: (v, b) => {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'もう一度押すと消えます'; return; }
    S.sets = S.sets.filter(s => s.id !== draft.id); S.cur = S.sets[0]?.id ?? null; save(); dlg.close(); wx = null; if (S.cur) load(); else draw();
  },
  cfg: (v, b) => { const k = b.dataset.k; S.cfg[k] = v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? +v : v; save(); drawSheet(); draw(); },
  show: v => { S.cfg.show[v] = 1; save(); draw(); },
  log: v => {
    const A = L.analyze(cur(), wx.d, day, S.cfg);
    if (S.log[day]?.s === +v) delete S.log[day];
    else S.log[day] = { s: +v, gap: A.gap.v, yday: A.yday ? Math.abs(A.yday.v) : null, press: A.press ? +A.press.d.toFixed(1) : null };
    save(); draw(); toast(S.log[day] ? '記録しました' : '記録を消しました');
  },
  logs: () => openSheet('logs'), dellog: v => { delete S.log[v]; save(); drawSheet(); draw(); },
  backup: () => openSheet('backup'),
  export: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S)], { type: 'application/json' })); a.download = `mytenki-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); },
};
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (b && !b.disabled) return acts[b.dataset.a](b.dataset.v, b);
  if (e.target === dlg) dlg.close();
});
document.addEventListener('input', e => {
  const c = e.target.dataset.c;
  if (c === 'name') draft.name = e.target.value;
  if (c === 'label') draft.places[+e.target.dataset.k].label = e.target.value;
});
document.addEventListener('change', async e => {
  const t = e.target, k = t.dataset.k;
  switch (t.dataset.c) {
    case 'date': if (t.value) goDay(t.value); break;
    case 'time': setTime(cur(), k, +t.value); save(); draw(); break;
    case 'dt': setTime(draft, k, +t.value); break;
    case 'nights': draft.nights = +t.value; break;
    case 'ret': draft.ret = t.checked; drawSheet(); break;
    case 'show': S.cfg.show[k] = t.checked ? 1 : 0; save(); drawSheet(); draw(); break;
    case 'kind': S.cfg.kinds[k] = t.checked ? 1 : 0; save(); drawSheet(); draw(); break;
    case 'feel': S.cfg.feel = t.checked; save(); draw(); break;
    case 'import': try { if (!adopt(JSON.parse(await t.files[0].text()))) throw 0; sample = null; save(); dlg.close(); toast('控えから戻しました'); if (S.cur) load(); else draw(); } catch { toast('このファイルは読めませんでした'); }
  }
});
document.addEventListener('submit', e => { if (e.target.dataset.f === 'find') { e.preventDefault(); find($('#q').value); $('#q')?.blur(); } });
// 幅や文字の大きさが変わったら、帯をつなぎ直す
new ResizeObserver(() => { if (wx && cur()) ribbon(L.analyze(cur(), wx.d, day, S.cfg)); }).observe($('#app'));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (openedOn !== today()) { openedOn = today(); day = openedOn; } // 日付が変わっていたら今日に戻す
  if (cur()) load();
});

if (S.sets.length) load(); else draw();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
