import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const D = '2026-12-24';
function fake(fn, from = -2, days = 18) {
  const hourly = { time: [] };
  for (const v of L.VARS) hourly[v] = [];
  for (let h = from * 24; h < (from + days) * 24; h++) {
    const d = L.addDays(D, Math.floor(h / 24)), hh = String(((h % 24) + 24) % 24).padStart(2, '0');
    hourly.time.push(`${d}T${hh}:00`);
    const base = { temperature_2m: 10, apparent_temperature: 10, relative_humidity_2m: 50, precipitation: 0, precipitation_probability: 0, weather_code: 0, wind_speed_10m: 2, wind_gusts_10m: 4, pressure_msl: 1015, uv_index: 1, shortwave_radiation: 0, is_day: 1 };
    const o = { ...base, ...fn(h) };
    for (const v of L.VARS) hourly[v].push(o[v]);
  }
  return L.prepare({ hourly });
}
const cfg = { feel: false, gapTh: 7, ydayTh: 5, rainTh: 50, sens: 'mid', show: { yday: 1, press: 1, ice: 1, heat: 1, uv: 1, wind: 1 } };
const set = { places: [{}, {}], go: [450, 495], noon: 720, ret: true, back: [1035, 1080], nights: 0 };

test('15分の値は前後の1時間をつなぐ', () => {
  const d = fake(h => ({ temperature_2m: h }));
  assert.equal(L.lerp(d, 'temperature_2m', D, 450), 7.5);
  assert.equal(L.lerp(d, 'temperature_2m', D, 465), 7.75);
});
test('月またぎ・年またぎ', () => {
  assert.equal(L.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(L.dayGap('2026-12-24', '2027-01-02'), 9);
  assert.equal(L.dateLabel('2026-12-24'), '12月24日（木）');
});
test('気温差は自分のいる場所どうしで比べる', () => {
  const home = fake(() => ({ temperature_2m: 2 })), work = fake(h => ({ temperature_2m: h === 12 ? 13 : 5 }));
  const r = L.analyze(set, [home, work], D, cfg);
  assert.equal(r.gap.v, 11); assert.equal(r.gap.hi.id, 'noon'); assert.equal(r.gap.lo.loc, 0);
  assert.deepEqual(r.pts.map(p => p.loc), [0, 1, 1, 1, 0]);
});
test('前日の同じ時刻との差', () => {
  const d = fake(h => ({ temperature_2m: h < 0 ? 12 : 5 }));
  const r = L.analyze(set, [d, d], D, cfg);
  assert.equal(r.yday.v, -7);
  assert.ok(r.msgs.some(m => m.text.includes('7℃低い')));
});
test('雨は移動の時間帯だけを見る', () => {
  const only = hr => fake(h => ({ precipitation: h === hr ? 2 : 0, precipitation_probability: h === hr ? 80 : 0 }));
  const run = hr => L.analyze(set, [only(hr), only(hr)], D, cfg).trips.map(t => t.rain);
  assert.deepEqual(run(7), [0, 0]);   // 6〜7時の雨は 7:30出発に関係ない
  assert.deepEqual(run(8), [2, 0]);   // 7〜8時
  assert.deepEqual(run(9), [2, 0]);   // 8〜9時（8:15着）
  assert.deepEqual(run(10), [0, 0]);
  assert.deepEqual(run(18), [0, 2]);  // 17〜18時
  assert.deepEqual(run(19), [0, 0]);  // 18:00着なら18時以降は関係ない
});
test('気圧は12時間の下がり幅、敏感さで段階が変わる', () => {
  const d = fake(h => ({ pressure_msl: h < 6 ? 1020 : h < 16 ? 1020 - (h - 6) : 1010 }));
  const lv = s => L.analyze(set, [d, d], D, { ...cfg, sens: s }).press;
  assert.equal(lv('mid').d, 10); assert.equal(lv('mid').h, 16);
  assert.deepEqual(['low', 'mid', 'high'].map(s => lv(s).lv), [1, 2, 3]);
});
test('凍結はぬれたあとの冷えこみ', () => {
  const mk = rain => fake(h => ({ temperature_2m: h > -2 && h < 8 ? -1 : 6, precipitation: h === -6 ? rain : 0 }));
  assert.equal(L.analyze(set, [mk(3), mk(3)], D, cfg).ice, true);
  assert.equal(L.analyze(set, [mk(0), mk(0)], D, cfg).ice, false);
});
test('暑さ指数', () => {
  const w = L.wbgt(33, 60, 800, 2);
  assert.ok(w > 30 && w < 33, String(w));
  assert.equal(L.wbgt(null, 1, 1, 1), null);
});
test('1か所・泊まり・日付またぎ・予報切れ', () => {
  const d = fake(() => ({}));
  assert.equal(L.analyze({ ...set, places: [{}] }, [d], D, cfg).pts.every(p => p.loc === 0), true);
  const trip = L.plan({ ...set, nights: 2 });
  assert.equal(trip.pts.at(-1).min, 1080 + 2880);
  const night = L.plan({ ...set, go: [1320, 1380], back: [420, 480] });
  assert.deepEqual(night.pts.map(p => [p.id, p.loc]), [['noon', 0], ['go0', 0], ['go1', 1], ['back0', 1], ['back1', 0]]);
  const end = L.analyze({ ...set, nights: 3 }, [d, d], L.addDays(D, 14), cfg);
  assert.equal(end.ready, true); assert.equal(end.complete, false);
  assert.equal(L.analyze(set, [d, d], L.addDays(D, 40), cfg).ready, false);
});
test('記録のまとめは5日ずつたまってから', () => {
  const log = {};
  for (let i = 0; i < 5; i++) { log['b' + i] = { s: 2, press: 10 + i, gap: 6 + i % 2, yday: 2 }; log['g' + i] = { s: 0, press: 3 + i % 2, gap: 6 + i % 2, yday: 2 }; }
  assert.equal(L.insight(log).top.k, 'press');
  delete log.b0;
  assert.equal(L.insight(log).ready, false);
});
const pcfg = { ...cfg, show: { ...cfg.show, kafun: 1 }, kafunMin: 1, kinds: { sugi: 1, kaba: 1, ine: 0, kiku: 0 } };
const tokyo = { lat: 35.68, lon: 139.77 };
test('花粉：時期と地域', () => {
  assert.equal(L.region(tokyo), 'main');
  assert.equal(L.region({ lat: 43.06, lon: 141.35 }), 'hokkaido');
  assert.equal(L.region({ lat: 38.26, lon: 140.87 }), 'tohoku');
  assert.equal(L.region({ lat: 33.59, lon: 130.4 }), 'kyushu');
  assert.equal(L.region({ lat: 26.2, lon: 127.7 }), null);
  assert.equal(L.phase('sugi', 'main', '2026-12-24'), 0);
  assert.equal(L.phase('sugi', 'main', '2027-02-10'), 1);
  assert.equal(L.phase('sugi', 'main', '2027-03-10'), 2);
  assert.equal(L.phase('sugi', 'hokkaido', '2027-03-10'), 0);
});
test('花粉：天気で段階が変わる', () => {
  const lv = fn => L.pollenLevel('sugi', 'main', fake(fn), '2026-12-24');
  assert.equal(lv(() => ({})).lv, 0); // 時期でなければ出さない
  const d = (fn, day = '2027-03-10') => {
    const raw = fake(fn);
    raw.idx = new Map([...raw.idx].map(([k, i]) => [L.addDays(k.slice(0, 10), L.dayGap(D, day)) + k.slice(10), i]));
    return L.pollenLevel('sugi', 'main', raw, day).lv;
  };
  assert.equal(d(() => ({})), 2);
  assert.equal(d(() => ({ temperature_2m: 18 })), 3);
  assert.equal(d(() => ({ temperature_2m: 5 })), 1);
  assert.equal(d(h => (h >= 0 ? { precipitation: 1 } : {})), 1);
  assert.equal(d(h => (h < 0 ? { precipitation: 1 } : {})), 3);
});
test('花粉：時期でない日は画面にもひとことにも出ない', () => {
  const d = fake(() => ({}));
  const A = L.analyze({ ...set, places: [tokyo, tokyo] }, [d, d], D, pcfg);
  assert.equal(A.pollen, undefined);
  assert.ok(!A.msgs.some(m => m.k === 'pollen'));
});
