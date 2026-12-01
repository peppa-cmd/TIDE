/* TIDE 2.0: tides for Old Leigh. Static web app; no keys in the browser. */
'use strict';
(function () {
  var PLACE = { name: 'Old Leigh', lat: 51.5408, lon: 0.6503 };
  var REF = { lat: 51.5167, lon: 0.7167 };          // Southend-on-Sea tidal station 0110
  var MARINE = { lat: 51.505, lon: 0.74 };          // open water off Southend for the sea model
  var MSL_ABOVE_CD = 3.1;                           // approx. mean sea level above Chart Datum at Southend
  var TZ = 'Europe/London';
  var DAYS = 7;
  var MAP_CENTRE = [51.525, 0.675];

  /* ---------- small helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function setText(id, s) { var n = $(id); if (n && n.textContent !== String(s)) n.textContent = s; }
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  };
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function now() { return Date.now() / 1000; }
  function m(h) { return h.toFixed(2) + ' m'; }
  var toastTimer = null;
  function toast(s) { var t = $('toast'); t.textContent = s; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2600); }

  /* ---------- UK time ---------- */
  var fParts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  var fTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  var fDay = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'short' });
  var fWk = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, weekday: 'short' });
  var fDate = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: 'numeric', month: 'short' });
  var fZone = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, timeZoneName: 'short' });
  function parts(t) { var o = {}; fParts.formatToParts(new Date(t * 1000)).forEach(function (p) { o[p.type] = p.value; }); return o; }
  function dayKey(t) { var p = parts(t); return p.year + '-' + p.month + '-' + p.day; }
  function offsetAt(t) { var s = Math.floor(t), p = parts(s); return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute, +p.second) / 1000 - s; }
  function midnight(key) { var a = key.split('-').map(Number), g = Date.UTC(a[0], a[1] - 1, a[2]) / 1000, t = g - offsetAt(g); return g - offsetAt(t); }
  function addDays(key, n) { var a = key.split('-').map(Number); return new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)).toISOString().slice(0, 10); }
  function localHour(key, h) { var s = midnight(key), t = s + h * 3600; return t + offsetAt(s) - offsetAt(t); }
  function hm(t) { return fTime.format(new Date(t * 1000)); }
  function dayLabel(t) { return fDay.format(new Date(t * 1000)); }
  function zone(t) { var p = fZone.formatToParts(new Date(t * 1000)).filter(function (x) { return x.type === 'timeZoneName'; })[0]; return p ? p.value : ''; }
  function dur(s) { var mm = Math.max(0, Math.round(s / 60)); return mm >= 60 ? Math.floor(mm / 60) + 'h ' + (mm % 60) + 'm' : mm + 'm'; }
  function relDay(t) { var k = dayKey(t), today = dayKey(now()); if (k === today) return 'Today'; if (k === addDays(today, 1)) return 'Tomorrow'; return dayLabel(t); }

  /* ---------- sun & moon ---------- */
  var RAD = Math.PI / 180;
  function sunAlt(t) {
    var d = t / 86400 - 10957.5;                             // days since J2000.0
    var g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = (18.697374558 + 24.06570982441908 * d) % 24;
    var H = (gmst * 15 + PLACE.lon) * RAD - ra, la = PLACE.lat * RAD;
    return Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H)) / RAD;
  }
  var sunCache = {};
  function sunTimes(key) {
    if (sunCache[key]) return sunCache[key];
    var s = midnight(key), e = midnight(addDays(key, 1)), rise = null, set = null, prev = sunAlt(s) + 0.833;
    for (var t = s + 300; t <= e; t += 300) {
      var v = sunAlt(t) + 0.833;
      if (prev < 0 && v >= 0 && rise === null) rise = t - 300 + 300 * (-prev / (v - prev));
      if (prev >= 0 && v < 0) set = t - 300 + 300 * (prev / (prev - v));
      prev = v;
    }
    return (sunCache[key] = { rise: rise, set: set });
  }
  var SYNODIC = 29.530588853, NEW_MOON = 947182440;   // 2000-01-06 18:14 UTC
  function moonAt(t) {
    var age = (((t - NEW_MOON) / 86400) % SYNODIC + SYNODIC) % SYNODIC, f = age / SYNODIC;
    var names = ['New moon', 'Waxing crescent', 'First quarter', 'Waxing gibbous', 'Full moon', 'Waning gibbous', 'Last quarter', 'Waning crescent'];
    var toNew = SYNODIC - age, toFull = (SYNODIC / 2 - age + SYNODIC) % SYNODIC;
    return { f: f, name: names[Math.round(f * 8) % 8], lit: Math.round((1 - Math.cos(f * 2 * Math.PI)) / 2 * 100), toNew: toNew, toFull: toFull };
  }
  function moonPath(f, c, r) {
    var waxing = f < 0.5, cosp = Math.cos(f * 2 * Math.PI), rx = Math.abs(cosp) * r;
    var outer = waxing ? 1 : 0, inner = cosp > 0 ? (waxing ? 0 : 1) : (waxing ? 1 : 0);
    return 'M' + c + ' ' + (c - r) + 'A' + r + ' ' + r + ' 0 0 ' + outer + ' ' + c + ' ' + (c + r) + 'A' + rx.toFixed(2) + ' ' + r + ' 0 0 ' + inner + ' ' + c + ' ' + (c - r) + 'Z';
  }

  /* ---------- tide model ---------- */
  var T = { events: [], source: null, fetched: null, station: 'Southend-on-Sea' };
  function findPair(t) {
    var e = T.events, lo = 0, hi = e.length - 1;
    if (hi < 1 || t < e[0].t || t > e[hi].t) return null;
    while (hi - lo > 1) { var mid = (lo + hi) >> 1; if (e[mid].t <= t) lo = mid; else hi = mid; }
    var a = e[lo], b = e[hi], d = b.t - a.t;
    if (a.type === b.type || d < 7200 || d > 36000) return null;
    return [a, b];
  }
  function heightAt(t) {
    var p = findPair(t); if (!p) return null;
    var f = (t - p[0].t) / (p[1].t - p[0].t);
    return p[0].h + (p[1].h - p[0].h) * (1 - Math.cos(Math.PI * f)) / 2;
  }
  function levelAt(t) {
    var p = findPair(t); if (!p) return null;
    var a = p[0], b = p[1], h = heightAt(t), span = b.t - a.t, f = (t - a.t) / span;
    var q = clamp((h - Math.min(a.h, b.h)) / Math.max(0.01, Math.abs(b.h - a.h)), 0, 1);
    var rising = b.type === 'High';
    var rate = (b.h - a.h) * Math.PI * Math.sin(Math.PI * f) / 2 / (span / 3600);
    var near = Math.abs(a.t - t) <= 900 ? a : Math.abs(b.t - t) <= 900 ? b : null, state;
    if (near) state = near.type === 'High' ? 'High water' : 'Low water';
    else if (q > 0.88) state = rising ? 'Nearly high water' : 'Just past high water';
    else if (q < 0.12) state = rising ? 'Just turned, coming in' : 'Nearly low water';
    else state = rising ? 'Tide coming in' : 'Tide going out';
    return { h: h, q: q, rising: rising, rate: rate, state: state, prev: a, next: b, near: near };
  }
  function nextEvent(type, t) { for (var i = 0; i < T.events.length; i++) if (T.events[i].type === type && T.events[i].t > t) return T.events[i]; return null; }
  function eventsIn(s, e) { return T.events.filter(function (x) { return x.t >= s && x.t < e; }); }
  function dayRange(key) {
    var s = midnight(key), e = midnight(addDays(key, 1)), best = 0;
    for (var i = 1; i < T.events.length; i++) {
      var a = T.events[i - 1], b = T.events[i];
      if (a.type !== b.type && b.t >= s && a.t < e) best = Math.max(best, Math.abs(b.h - a.h));
    }
    return best || null;
  }
  function rangeLabel(r) {
    if (r === null) return null;
    if (r >= 4.8) return { cls: 'spr', short: 'Springs', text: 'Spring tides: big range, very high highs and low lows.' };
    if (r <= 3.7) return { cls: 'nep', short: 'Neaps', text: 'Neap tides: gentle range, the water doesn’t go far out.' };
    return { cls: '', short: 'Mid', text: 'Between springs and neaps.' };
  }
  function covers(key) { var s = midnight(key); return !!(findPair(s + 6 * 3600) || findPair(s + 18 * 3600)); }

  function validEvents(list) {
    if (!Array.isArray(list)) return [];
    var seen = {};
    return list.filter(function (e) {
      return e && (e.type === 'High' || e.type === 'Low') && isFinite(e.t) && isFinite(e.h) && !seen[e.t] && (seen[e.t] = 1);
    }).map(function (e) { return { t: +e.t, h: +e.h, type: e.type, approx: !!e.approx }; })
      .sort(function (a, b) { return a.t - b.t; });
  }
  // Turn an hourly sea-level series into estimated highs and lows (parabolic peak fit).
  function extremesFromSeries(ts, vs) {
    var ev = [];
    for (var i = 1; i < vs.length - 1; i++) {
      var a = vs[i - 1], b = vs[i], c = vs[i + 1];
      if (a == null || b == null || c == null) continue;
      var isMax = b >= a && b > c, isMin = b <= a && b < c;
      if (!isMax && !isMin) continue;
      var den = a - 2 * b + c, off = den ? clamp(0.5 * (a - c) / den, -0.5, 0.5) : 0;
      ev.push({ t: ts[i] + off * (ts[i + 1] - ts[i]), h: b - 0.25 * (a - c) * off + MSL_ABOVE_CD, type: isMax ? 'High' : 'Low', approx: true });
    }
    var out = [];
    ev.forEach(function (e) {
      var last = out[out.length - 1];
      if (last && last.type === e.type) { if ((e.type === 'High') === (e.h > last.h)) out[out.length - 1] = e; return; }
      if (last && e.t - last.t < 7200) { out.pop(); return; }
      out.push(e);
    });
    return out;
  }

  /* ---------- data loading ---------- */
  var W = { weather: null, marine: null };
  function getJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  var inflight = {};
  function cached(key, maxAge, url) {
    var c = store.get(key, null);
    if (c && now() - c.fetched < maxAge) return Promise.resolve(c);
    if (inflight[key]) return inflight[key];
    return (inflight[key] = getJSON(url).then(function (d) { var v = { fetched: now(), data: d }; store.set(key, v); return v; })
      .catch(function (err) { if (c) return c; throw err; })
      .then(function (v) { delete inflight[key]; return v; }, function (err) { delete inflight[key]; throw err; }));
  }
  function loadMarine(force) {
    var url = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + MARINE.lat + '&longitude=' + MARINE.lon +
      '&hourly=sea_level_height_msl,sea_surface_temperature,wave_height&timezone=GMT&timeformat=unixtime&past_days=1&forecast_days=8';
    if (force) store.set('tide.marine', null);
    return cached('tide.marine', 1800, url).then(function (c) { W.marine = c; return c; }, function () { return null; });
  }
  function loadWeather(force) {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + PLACE.lat + '&longitude=' + PLACE.lon +
      '&hourly=temperature_2m,apparent_temperature,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m' +
      '&timezone=GMT&timeformat=unixtime&wind_speed_unit=mph&forecast_days=8';
    if (force) store.set('tide.weather', null);
    return cached('tide.weather', 1200, url).then(function (c) { W.weather = c; return c; }, function () { return null; });
  }
  function useOfficial(d) {
    var ev = validEvents(d.events);
    if (ev.length < 4 || ev[ev.length - 1].t < now() + 6 * 3600) return false;
    T.events = ev; T.source = 'admiralty'; T.fetched = d.fetched || null; T.station = d.station || 'Southend-on-Sea (0110)';
    return true;
  }
  function useModel(c) {
    if (!c || !c.data || !c.data.hourly) return false;
    var h = c.data.hourly, ev = extremesFromSeries(h.time || [], h.sea_level_height_msl || []);
    if (ev.length < 4) return false;
    T.events = ev; T.source = 'model'; T.fetched = c.fetched; T.station = 'Open-Meteo sea model off Southend';
    return true;
  }
  function loadTides(force) {
    return getJSON('tides.json').then(function (d) {
      if (useOfficial(d)) { store.set('tide.official', d); return true; }
      throw new Error('stale');
    }).catch(function () {
      var old = store.get('tide.official', null);
      if (old && useOfficial(old)) return true;
      return loadMarine(force).then(function (c) { return useModel(c); });
    });
  }
  var loading = false, lastLoad = 0;
  function loadAll(force) {
    if (loading) return;
    loading = true; lastLoad = now();
    notice(force ? 'Refreshing…' : 'Checking the tide…');
    var tides = loadTides(force).then(function (ok) {
      loading = false;
      if (!ok) { notice('Couldn’t load any tide predictions. Check your connection and tap Refresh.', true); render(); return; }
      describeSource(); buildDays(); render();
    });
    loadWeather(force).then(function () { render(); });
    loadMarine(force).then(function () { render(); });
    return tides;
  }
  function describeSource() {
    if (T.source === 'admiralty') {
      notice('Official ADMIRALTY predictions for Southend' + (T.fetched ? ', updated ' + relDay(T.fetched).toLowerCase() + ' at ' + hm(T.fetched) : '') + '. The curve between highs and lows is estimated.');
      $('copyright').classList.remove('hidden');
    } else {
      notice('Official predictions are unavailable right now, so these times come from a rough sea model and could be out by 30 minutes or more.', true);
      $('copyright').classList.add('hidden');
    }
  }
  function notice(s, warn) { setText('status', s); $('status').classList.toggle('warn', !!warn); }

  /* ---------- state ---------- */
  var S = {
    day: dayKey(now()), follow: true, t: now(), playing: null,
    need: store.get('tide.need', 3.5), plans: store.get('tide.plans', [])
  };
  S.plans = (Array.isArray(S.plans) ? S.plans : []).filter(function (p) { return p && isFinite(p.t) && p.t > now() - 86400; });
  (function deepLink() {
    var q = new URLSearchParams(location.search), t = +q.get('t');
    if (t && isFinite(t) && t > now() - 3600 && t < now() + DAYS * 86400) { S.follow = false; S.t = t; S.day = dayKey(t); }
  })();
  function dayBounds() { return [midnight(S.day), midnight(addDays(S.day, 1))]; }
  function selectTime(t, keepFollow) {
    var b = dayBounds(); S.t = clamp(t, b[0], b[1] - 60);
    if (!keepFollow) S.follow = false;
    schedule();
  }
  function selectDay(key, t) {
    stopPlay(); S.day = key; S.follow = false;
    var b = dayBounds();
    S.t = t !== undefined ? t : key === dayKey(now()) ? now() : b[0] + 12 * 3600;
    S.follow = t === undefined && key === dayKey(now());
    chartKey = null; buildDays(); render();
  }
  function goNow() { stopPlay(); S.follow = true; S.day = dayKey(now()); S.t = now(); chartKey = null; buildDays(); render(); }
  var frame = null;
  function schedule() { if (frame === null) frame = requestAnimationFrame(function () { frame = null; render(); }); }

  /* ---------- rendering ---------- */
  function render() {
    if (S.follow) { S.t = now(); if (dayKey(S.t) !== S.day) { S.day = dayKey(S.t); chartKey = null; buildDays(); } }
    var b = dayBounds(), t = S.t, v = levelAt(t);
    var sc = $('scrub'); sc.max = Math.round((b[1] - b[0]) / 60) - 1; sc.value = Math.round((t - b[0]) / 60);
    setText('mode', S.follow ? 'NOW' : 'PLANNING'); $('mode').classList.toggle('plan', !S.follow);
    var clk = relDay(t) + ' · ' + hm(t) + ' ' + zone(t);
    setText('clock', clk); setText('selClock', clk);
    if (v) {
      setText('state', v.state);
      setText('height', m(v.h));
      setText('phase', v.near ? 'Turning' : (v.rising ? 'Rising ' : 'Falling ') + Math.abs(v.rate).toFixed(1) + ' m/hr');
      setText('meaning', (S.follow ? 'Right now' : 'At ' + hm(t) + ' on ' + dayLabel(t)) + ', about ' + m(v.h) + ' above Chart Datum at Southend. ' +
        (v.rising ? 'High water at ' + hm(v.next.t) + '.' : 'Low water at ' + hm(v.next.t) + '.'));
    } else {
      setText('state', T.events.length ? 'No estimate for this time' : 'Finding the tide…');
      setText('height', '— m'); setText('phase', T.events.length ? 'Outside forecast' : 'Loading');
      setText('meaning', T.events.length ? 'Predictions cover today and the next few days.' : 'Height above Chart Datum at Southend, the reference port for Leigh.');
    }
    ['Low', 'High'].forEach(function (k) {
      var e = nextEvent(k, t);
      setText('next' + k, e ? hm(e.t) : '—');
      setText(k.toLowerCase() + 'Date', e ? (e.approx && T.source === 'model' ? '≈ ' : '') + m(e.h) + ' · ' + relDay(e.t) + ' · in ' + dur(e.t - t) : 'Beyond the forecast');
    });
    renderLive();
    drawScene(t, v);
    drawChart(t, v);
    renderConditions(t);
    renderWindows();
    renderEvents();
    renderWeek();
    updateMap(t, v);
    setText('planHint', 'Selected: ' + dayLabel(t) + ' at ' + hm(t) + (v ? ' · ' + m(v.h) + ', ' + v.state.toLowerCase() : ''));
  }
  function renderLive() {
    var box = $('liveStrip');
    if (S.follow || !T.events.length) { box.classList.add('hidden'); return; }
    box.classList.remove('hidden');
    var n = now(), v = levelAt(n), nl = nextEvent('Low', n), nh = nextEvent('High', n);
    box.textContent = 'Right now: ' + (v ? v.state.toLowerCase() + ', ' + m(v.h) : 'no estimate') + ' · next low ' + (nl ? hm(nl.t) : '—') + ' · next high ' + (nh ? hm(nh.t) : '—');
    var btn = document.createElement('button'); btn.textContent = 'Back to now'; btn.onclick = goNow; box.appendChild(btn);
  }

  /* scene: sky follows the sun, the water and boats follow the tide */
  function mix(c1, c2, f) {
    var a = [1, 3, 5].map(function (i) { return parseInt(c1.substr(i, 2), 16); }), b = [1, 3, 5].map(function (i) { return parseInt(c2.substr(i, 2), 16); });
    return '#' + a.map(function (x, i) { return ('0' + Math.round(x + (b[i] - x) * f).toString(16)).slice(-2); }).join('');
  }
  var SKY = [[-12, '#16213a', '#2b3a5c'], [-6, '#2d3c66', '#6a5f7e'], [-1, '#5b6c9a', '#f0a57c'], [4, '#8fbfd5', '#f8cf9f'], [12, '#9fd3e0', '#f4ead8'], [90, '#8ccbe0', '#eef4ec']];
  function skyAt(alt) {
    for (var i = 1; i < SKY.length; i++) if (alt <= SKY[i][0]) {
      var f = clamp((alt - SKY[i - 1][0]) / (SKY[i][0] - SKY[i - 1][0]), 0, 1);
      return [mix(SKY[i - 1][1], SKY[i][1], f), mix(SKY[i - 1][2], SKY[i][2], f)];
    }
    return [SKY[0][1], SKY[0][2]];
  }
  function waterY(h) { return clamp(176 - h * 8, 118, 186); }
  function drawScene(t, v) {
    var alt = sunAlt(t), sky = skyAt(Math.max(-12, alt));
    $('skyA').setAttribute('stop-color', sky[0]); $('skyB').setAttribute('stop-color', sky[1]);
    var st = sunTimes(dayKey(t)), x = 200;
    if (st.rise && st.set) x = 30 + 340 * clamp((t - st.rise) / (st.set - st.rise), -0.1, 1.1);
    var y = 108 - alt * 2.4;
    $('sun').setAttribute('transform', 'translate(' + x.toFixed(1) + ' ' + clamp(y, -40, 140).toFixed(1) + ')');
    $('sun').style.opacity = alt > -3 ? 1 : 0;
    $('stars').setAttribute('opacity', clamp((-alt - 3) / 8, 0, 1).toFixed(2));
    var mo = moonAt(t);
    $('moonG').setAttribute('transform', 'translate(330 30)');
    $('moonG').setAttribute('opacity', alt < -4 && mo.lit > 8 ? 0.9 : 0);
    var h = v ? v.h : 2.5, wy = waterY(h);
    $('water').setAttribute('transform', 'translate(0 ' + wy.toFixed(1) + ')');
    placeBoat('boat1', 236, 168, wy, -9);
    placeBoat('boat2', 330, 151, wy, 7);
  }
  function placeBoat(id, x, rest, wy, tilt) {
    var floating = wy < rest, y = floating ? wy + 1 : rest;
    $(id).setAttribute('transform', 'translate(' + x + ' ' + y.toFixed(1) + ') rotate(' + (floating ? 0 : tilt) + ')');
  }

  /* chart */
  var chartKey = null, chartEls = {};
  function sv(tag, attrs, parent) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  var CH = { w: 600, top: 18, bottom: 150, hmax: 6.5 };
  function cx(t, b) { return (t - b[0]) / (b[1] - b[0]) * CH.w; }
  function cy(h) { return CH.bottom - clamp(h, 0, CH.hmax) / CH.hmax * (CH.bottom - CH.top); }
  function drawChart(t, v) {
    var svg = $('chart'), b = dayBounds(), key = S.day + '|' + S.need + '|' + T.events.length + '|' + (T.events[0] ? T.events[0].t : 0);
    if (chartKey !== key) {
      chartKey = key; while (svg.firstChild) svg.removeChild(svg.firstChild);
      var st = sunTimes(S.day);
      if (st.rise) sv('rect', { x: 0, y: 0, width: cx(st.rise, b).toFixed(1), height: CH.bottom, fill: '#2b3550', opacity: 0.09 }, svg);
      if (st.set) sv('rect', { x: cx(st.set, b).toFixed(1), y: 0, width: (CH.w - cx(st.set, b)).toFixed(1), height: CH.bottom, fill: '#2b3550', opacity: 0.09 }, svg);
      windowsFor(S.day).forEach(function (w) {
        sv('rect', { x: cx(w[0], b).toFixed(1), y: 0, width: (cx(w[1], b) - cx(w[0], b)).toFixed(1), height: CH.bottom, fill: '#cfe7e1', opacity: 0.7 }, svg);
      });
      [2, 4, 6].forEach(function (h) {
        sv('line', { x1: 0, x2: CH.w, y1: cy(h), y2: cy(h), stroke: '#e3d8c0', 'stroke-width': 1 }, svg);
        sv('text', { x: 4, y: cy(h) - 3, 'font-size': 10, fill: '#9a927f' }, svg).textContent = h + ' m';
      });
      sv('line', { x1: 0, x2: CH.w, y1: cy(S.need), y2: cy(S.need), stroke: '#5aa6a3', 'stroke-dasharray': '3 4', 'stroke-width': 1.4 }, svg);
      sv('line', { x1: 0, x2: CH.w, y1: CH.bottom, y2: CH.bottom, stroke: '#cbbf9f' }, svg);
      [0, 6, 12, 18, 24].forEach(function (hr) {
        var x = cx(localHour(S.day, hr), b);
        sv('line', { x1: x, x2: x, y1: CH.bottom, y2: CH.bottom + 5, stroke: '#cbbf9f' }, svg);
        sv('text', { x: clamp(x, 14, CH.w - 14), y: CH.bottom + 20, 'font-size': 12, fill: '#6f7c76', 'text-anchor': 'middle' }, svg).textContent = ('0' + hr).slice(-2) + ':00';
      });
      var d = [], fill = [], pen = false;
      for (var s = b[0]; s <= b[1]; s += 300) {
        var h = heightAt(s);
        if (h === null) { pen = false; continue; }
        d.push((pen ? 'L' : 'M') + cx(s, b).toFixed(1) + ' ' + cy(h).toFixed(1)); pen = true;
      }
      if (d.length) {
        var area = d.join(' ').replace(/M/g, 'L').replace(/^L/, 'M');
        var first = d[0].slice(1).split(' ')[0], last = d[d.length - 1].slice(1).split(' ')[0];
        sv('path', { d: area + ' L' + last + ' ' + CH.bottom + ' L' + first + ' ' + CH.bottom + 'Z', fill: '#2f7f8c', opacity: 0.12 }, svg);
        sv('path', { d: d.join(' '), fill: 'none', stroke: '#2f7f8c', 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }, svg);
      }
      eventsIn(b[0], b[1]).forEach(function (e) {
        var x = cx(e.t, b), y = cy(e.h), hi = e.type === 'High';
        sv('circle', { cx: x, cy: y, r: 4, fill: hi ? '#2f7f8c' : '#8c785a', stroke: '#fff', 'stroke-width': 1.5 }, svg);
        sv('text', { x: clamp(x, 18, CH.w - 18), y: hi ? y - 8 : y + 16, 'font-size': 11, 'font-weight': 700, fill: '#1f3a40', 'text-anchor': 'middle' }, svg).textContent = hm(e.t);
      });
      chartEls.cursor = sv('line', { y1: 0, y2: CH.bottom, stroke: '#a8432a', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }, svg);
      chartEls.dot = sv('circle', { r: 6.5, fill: '#a8432a', stroke: '#fff', 'stroke-width': 2.5 }, svg);
      if (dayKey(now()) === S.day) chartEls.nowMark = sv('line', { y1: CH.bottom - 6, y2: CH.bottom + 6, stroke: '#1f3a40', 'stroke-width': 3 }, svg);
      else chartEls.nowMark = null;
    }
    var x = cx(t, b);
    chartEls.cursor.setAttribute('x1', x); chartEls.cursor.setAttribute('x2', x);
    chartEls.dot.setAttribute('visibility', v ? 'visible' : 'hidden');
    if (v) { chartEls.dot.setAttribute('cx', x); chartEls.dot.setAttribute('cy', cy(v.h)); }
    if (chartEls.nowMark) { var nx = cx(now(), b); chartEls.nowMark.setAttribute('x1', nx); chartEls.nowMark.setAttribute('x2', nx); }
  }
  function chartPointer(ev) {
    var r = $('chart').getBoundingClientRect(), b = dayBounds();
    var f = clamp((ev.clientX - r.left) / r.width, 0, 1);
    stopPlay(); selectTime(b[0] + f * (b[1] - b[0]));
  }

  /* afloat windows */
  function windowsFor(key) {
    var s = midnight(key), e = midnight(addDays(key, 1)), out = [], start = null, need = S.need;
    function above(t) { var h = heightAt(t); return h !== null && h >= need; }
    function edge(a, b2, wantAbove) { for (var i = 0; i < 12; i++) { var mid = (a + b2) / 2; if (above(mid) === wantAbove) b2 = mid; else a = mid; } return b2; }
    var prev = above(s); if (prev) start = s;
    for (var t = s + 300; t <= e; t += 300) {
      var cur = above(t);
      if (cur && !prev) start = edge(t - 300, t, true);
      if (!cur && prev && start !== null) { out.push([start, edge(t - 300, t, false)]); start = null; }
      prev = cur;
    }
    if (start !== null) out.push([start, e]);
    return out;
  }
  function renderWindows() {
    setText('paddleVal', S.need.toFixed(1) + ' m');
    Array.prototype.forEach.call(document.querySelectorAll('#presets button'), function (bt) { bt.setAttribute('aria-pressed', String(Math.abs(+bt.dataset.h - S.need) < 0.01)); });
    var box = $('windows'), key = S.day + S.need + T.events.length;
    if (box.dataset.key === key) return; box.dataset.key = key; box.textContent = '';
    if (!T.events.length) { box.textContent = 'Waiting for tide predictions…'; return; }
    var w = windowsFor(S.day), b = dayBounds();
    if (!w.length) { box.textContent = covers(S.day) ? 'The tide doesn’t reach ' + S.need.toFixed(1) + ' m on ' + dayLabel(b[0]) + '.' : 'No predictions for this day yet.'; return; }
    w.forEach(function (x) {
      var peak = eventsIn(x[0], x[1]).filter(function (e) { return e.type === 'High'; })[0];
      var row = document.createElement('div'); row.className = 'window';
      var l = document.createElement('div');
      var bb = document.createElement('b'); bb.textContent = (x[0] <= b[0] + 60 ? 'from midnight' : hm(x[0])) + ' – ' + (x[1] >= b[1] - 60 ? 'midnight' : hm(x[1]));
      var sp = document.createElement('div'); sp.className = 'small'; sp.textContent = dur(x[1] - x[0]) + (peak ? ' · peak ' + m(peak.h) + ' at ' + hm(peak.t) : '');
      l.appendChild(bb); l.appendChild(sp);
      var go = document.createElement('button'); go.textContent = 'Show'; go.onclick = function () { stopPlay(); selectTime(Math.max(x[0], b[0]) + 60); window.scrollTo({ top: 0, behavior: 'smooth' }); };
      row.appendChild(l); row.appendChild(go); box.appendChild(row);
    });
  }
  function setNeed(h) { S.need = Math.round(clamp(h, 0.5, 6) * 10) / 10; store.set('tide.need', S.need); chartKey = null; render(); }

  /* events & week */
  function renderEvents() {
    var b = dayBounds(), box = $('events'), key = S.day + T.events.length + (T.events[0] ? T.events[0].t : '');
    setText('eventDay', dayLabel(b[0]) + ' · ' + (T.source === 'model' ? 'model estimate' : 'ADMIRALTY prediction, Southend') + ' · times in ' + zone(b[0] + 43200));
    if (box.dataset.key === key) return; box.dataset.key = key; box.textContent = '';
    var ev = eventsIn(b[0], b[1]);
    if (!ev.length) { box.textContent = T.events.length ? 'No highs or lows predicted for this day yet.' : 'Loading tide times…'; return; }
    ev.forEach(function (e) {
      var row = document.createElement('div'); row.className = 'event';
      var k = document.createElement('span'); k.className = 'kind';
      var dot = document.createElement('i'); dot.className = 'dot ' + e.type;
      var lab = document.createElement('span'); lab.textContent = (e.approx ? '≈ ' : '') + (e.type === 'High' ? 'High water' : 'Low water') + ' · ' + m(e.h);
      k.appendChild(dot); k.appendChild(lab);
      var bt = document.createElement('button'); bt.textContent = hm(e.t); bt.setAttribute('aria-label', 'Show ' + e.type + ' water at ' + hm(e.t));
      bt.onclick = function () { stopPlay(); selectTime(e.t); };
      row.appendChild(k); row.appendChild(bt); box.appendChild(row);
    });
  }
  function renderWeek() {
    var box = $('week'), today = dayKey(now()), key = today + S.day + T.events.length + (T.events[0] ? T.events[0].t : '');
    if (box.dataset.key === key) return; box.dataset.key = key; box.textContent = '';
    for (var i = 0; i < DAYS; i++) (function (k) {
      var s = midnight(k), ev = eventsIn(s, midnight(addDays(k, 1)));
      var row = document.createElement('div'); row.className = 'week-row' + (k === S.day ? ' sel' : ''); row.tabIndex = 0; row.setAttribute('role', 'button');
      var d = document.createElement('div'); d.className = 'd';
      var db = document.createElement('b'); db.textContent = k === today ? 'Today' : fWk.format(new Date((s + 43200) * 1000));
      var ds = document.createElement('span'); ds.textContent = fDate.format(new Date((s + 43200) * 1000));
      d.appendChild(db); d.appendChild(ds);
      var rl = rangeLabel(dayRange(k));
      if (rl && rl.cls) { var tag = document.createElement('div'); tag.className = 'springtag ' + rl.cls; tag.textContent = rl.short; d.appendChild(tag); }
      row.appendChild(d);
      ['High', 'Low'].forEach(function (type) {
        var c = document.createElement('div'); c.className = 'col';
        var em = document.createElement('em'); em.textContent = type === 'High' ? 'HIGH' : 'LOW'; c.appendChild(em);
        var list = ev.filter(function (e) { return e.type === type; });
        if (!list.length) c.appendChild(document.createTextNode(ev.length ? '—' : '·'));
        list.forEach(function (e, j) { if (j) c.appendChild(document.createElement('br')); c.appendChild(document.createTextNode(hm(e.t) + '  ' + e.h.toFixed(1) + ' m')); });
        row.appendChild(c);
      });
      function pick() { selectDay(k); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      row.onclick = pick; row.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } };
      box.appendChild(row);
    })(addDays(today, i));
  }
  function buildDays() {
    var box = $('days'), today = dayKey(now()); box.textContent = '';
    for (var i = 0; i < DAYS; i++) (function (k, i) {
      var s = midnight(k), bt = document.createElement('button'); bt.className = 'day'; bt.setAttribute('role', 'tab');
      bt.setAttribute('aria-selected', String(k === S.day));
      var b = document.createElement('b'); b.textContent = i === 0 ? 'Today' : i === 1 ? 'Tmrw' : fWk.format(new Date((s + 43200) * 1000));
      var sp = document.createElement('span'); sp.textContent = fDate.format(new Date((s + 43200) * 1000));
      bt.appendChild(b); bt.appendChild(sp);
      if (T.events.length && !covers(k)) bt.disabled = true;
      bt.onclick = function () { selectDay(k); };
      box.appendChild(bt);
    })(addDays(today, i), i);
    var sel = box.querySelector('[aria-selected="true"]'); if (sel && sel.scrollIntoView && box.scrollWidth > box.clientWidth) box.scrollLeft = sel.offsetLeft - 40;
  }

  /* conditions */
  var WMO = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle',
    61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Showers', 81: 'Heavy showers', 82: 'Violent showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm', 96: 'Thunder & hail', 99: 'Thunder & hail' };
  var DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  function nearestIdx(times, t) {
    if (!times || !times.length) return -1;
    var best = -1, bd = Infinity;
    for (var i = 0; i < times.length; i++) { var d = Math.abs(times[i] - t); if (d < bd) { bd = d; best = i; } }
    return bd <= 3600 ? best : -1;
  }
  function num(arr, i) { var x = arr && arr[i]; return typeof x === 'number' && isFinite(x) ? x : null; }
  function renderConditions(t) {
    setText('condTime', relDay(t) + ' · ' + hm(t));
    var w = W.weather && W.weather.data && W.weather.data.hourly, i = w ? nearestIdx(w.time, t) : -1;
    if (i >= 0) {
      var temp = num(w.temperature_2m, i), feels = num(w.apparent_temperature, i), rain = num(w.precipitation_probability, i), code = num(w.weather_code, i);
      setText('wxMain', (temp === null ? '—' : Math.round(temp) + '°C') + (code !== null && WMO[code] ? ' · ' + WMO[code] : ''));
      setText('wxSub', (feels === null ? '' : 'Feels ' + Math.round(feels) + '°C · ') + 'Rain ' + (rain === null ? '—' : rain + '%'));
      var ws = num(w.wind_speed_10m, i), wd = num(w.wind_direction_10m, i), wg = num(w.wind_gusts_10m, i);
      setText('windMain', ws === null ? '—' : Math.round(ws) + ' mph' + (wd === null ? '' : ' ' + DIRS[Math.round(wd / 22.5) % 16]));
      var surgeNote = wd !== null && ws !== null && ws >= 20 && wd >= 0 && wd <= 90 ? ' · onshore, tide may run higher' : '';
      setText('windSub', (wg === null ? '' : 'Gusts ' + Math.round(wg) + ' mph') + surgeNote);
    } else {
      setText('wxMain', W.weather ? 'No forecast' : '—'); setText('wxSub', W.weather ? 'for this time' : 'Loading…');
      setText('windMain', '—'); setText('windSub', ' ');
    }
    var mr = W.marine && W.marine.data && W.marine.data.hourly, j = mr ? nearestIdx(mr.time, t) : -1;
    var sst = j >= 0 ? num(mr.sea_surface_temperature, j) : null, wave = j >= 0 ? num(mr.wave_height, j) : null;
    setText('seaMain', sst === null ? '—' : Math.round(sst) + '°C');
    setText('seaSub', wave === null ? (W.marine ? 'Sea temperature off Southend' : 'Loading…') : 'Waves ' + wave.toFixed(1) + ' m off Southend');
    var st = sunTimes(dayKey(t));
    setText('sunMain', (st.rise ? hm(st.rise) : '—') + ' → ' + (st.set ? hm(st.set) : '—'));
    var alt = sunAlt(t);
    setText('sunSub', alt > 0 ? (st.set && st.set > t ? 'Sunset in ' + dur(st.set - t) : 'Daylight') : st.rise && st.rise > t ? 'Sunrise in ' + dur(st.rise - t) : 'After dark');
    var mo = moonAt(t);
    $('moonIcon').innerHTML = '<circle cx="10" cy="10" r="8" fill="#d8d3c4"/><path d="' + moonPath(mo.f, 10, 8) + '" fill="#f7e9b8" stroke="#c9b67a" stroke-width=".6"/>';
    setText('moonMain', mo.name);
    setText('moonSub', mo.lit + '% lit · ' + (mo.toFull < mo.toNew ? 'full in ' + Math.round(mo.toFull) + ' d' : 'new in ' + Math.round(mo.toNew) + ' d'));
    var r = dayRange(dayKey(t)), rl = rangeLabel(r);
    setText('rangeMain', r === null ? '—' : r.toFixed(1) + ' m · ' + rl.short);
    setText('rangeSub', r === null ? 'Waiting for predictions' : rl.text);
  }

  /* map */
  var map = null, overlay = null, marker = null, leafletLoading = false;
  function colour(h) {
    var stops = [[237, 217, 171], [124, 203, 195], [45, 143, 174], [36, 63, 145]], x = clamp(h / 2, 0, 3), i = Math.min(2, Math.floor(x)), f = x - i;
    return 'rgb(' + stops[i].map(function (c, j) { return Math.round(c + (stops[i + 1][j] - c) * f); }).join(',') + ')';
  }
  function loadLeaflet() {
    if (window.L) { initMap(); return; }
    if (leafletLoading) return; leafletLoading = true;
    var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css';
    document.head.appendChild(css);
    var js = document.createElement('script'); js.src = 'vendor/leaflet/leaflet.js';
    js.onload = function () { leafletLoading = false; initMap(); };
    js.onerror = function () {
      leafletLoading = false;
      $('map').innerHTML = '<div class="mapfallback">The map couldn’t load.<br><br><button id="retryMap">Try again</button></div>';
      $('retryMap').onclick = loadLeaflet;
    };
    document.head.appendChild(js);
  }
  function initMap() {
    if (map || !window.L) return;
    $('map').textContent = '';
    map = L.map('map', { scrollWheelZoom: false, tap: false }).setView(MAP_CENTRE, 13);
    var tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map);
    tiles.on('tileerror', function () { setText('mapError', 'Some map tiles didn’t load. The tide shading still updates.'); });
    tiles.on('load', function () { setText('mapError', ''); });
    // Illustrative area only: no bathymetry, inundation model or spatial measurements.
    overlay = L.polygon([[51.535, 0.615], [51.532, 0.65], [51.532, 0.68], [51.529, 0.715], [51.525, 0.75], [51.495, 0.75], [51.495, 0.615]],
      { stroke: true, color: '#ffffff', weight: 1, dashArray: '5 5', fillOpacity: 0, interactive: false }).addTo(map);
    L.circleMarker([PLACE.lat, PLACE.lon], { radius: 6, color: '#a8432a', weight: 2, fillColor: '#fffaf0', fillOpacity: 1 }).addTo(map).bindTooltip('Old Leigh', { permanent: true, direction: 'top' });
    L.circleMarker([REF.lat, REF.lon], { radius: 4, color: '#1f3a40' }).addTo(map).bindTooltip('Southend tide station');
    marker = L.marker([51.512, 0.66], { interactive: false }).addTo(map);
    render();
  }
  function updateMap(t, v) {
    var h = v ? v.h : null;
    setText('mapReadout', h === null ? 'No estimate for this time' : m(h) + ' · ' + (v.rising ? 'rising' : 'falling') + ' · ' + relDay(t) + ' ' + hm(t));
    $('legendPin').style.left = (h === null ? 0 : clamp(h / 6, 0, 1) * 100) + '%';
    if (!map) return;
    overlay.setStyle({ fillColor: h === null ? '#ddd' : colour(h), fillOpacity: h === null ? 0 : 0.55 });
    marker.setIcon(L.divIcon({ html: '<div class="map-label">Estimated height<b>' + (h === null ? '—' : m(h)) + '</b></div>', iconSize: [116, 52], iconAnchor: [58, 26] }));
  }
  var fullMap = false;
  function toggleMap() {
    fullMap = !fullMap;
    $('mapCard').classList.toggle('expanded', fullMap);
    setText('expandMap', fullMap ? 'Close' : 'Full view');
    $('expandMap').setAttribute('aria-expanded', String(fullMap));
    document.body.style.overflow = fullMap ? 'hidden' : '';
    if (!map) loadLeaflet();
    if (map) setTimeout(function () { map.invalidateSize(); }, 80);
  }

  /* plans, sharing, calendar */
  function savePlans() { store.set('tide.plans', S.plans); drawPlans(); }
  function drawPlans() {
    var box = $('plans'); box.textContent = '';
    S.plans = S.plans.filter(function (p) { return p.t > now() - 86400; }).sort(function (a, b) { return a.t - b.t; });
    if (!S.plans.length) { box.textContent = 'No saved plans yet.'; return; }
    S.plans.forEach(function (p) {
      var row = document.createElement('div'); row.className = 'plan';
      var w = document.createElement('div'); w.className = 'what'; w.textContent = relDay(p.t) + ' · ' + hm(p.t) + (p.note ? ' · ' + p.note : '');
      var v = levelAt(p.t), d = document.createElement('div');
      d.textContent = v ? m(v.h) + ' · ' + v.state.toLowerCase() : 'Tide estimate not available yet';
      var r = document.createElement('div'); r.className = 'btnrow';
      [['View', function () { selectDay(dayKey(p.t), p.t); window.scrollTo({ top: 0, behavior: 'smooth' }); }],
       ['Add to calendar', function () { calendar(p); }],
       ['Share', function () { share(p.t, p.note); }],
       ['Remove', function () { S.plans = S.plans.filter(function (x) { return x !== p; }); savePlans(); toast('Plan removed'); }]
      ].forEach(function (a) { var bt = document.createElement('button'); bt.textContent = a[0]; bt.onclick = a[1]; r.appendChild(bt); });
      row.appendChild(w); row.appendChild(d); row.appendChild(r); box.appendChild(row);
    });
  }
  function describe(t) {
    var v = levelAt(t);
    return dayLabel(t) + ' at ' + hm(t) + ' at Old Leigh' + (v ? ': tide ' + m(v.h) + ', ' + v.state.toLowerCase() + ' (' + (v.rising ? 'high' : 'low') + ' water ' + hm(v.next.t) + ').' : '.');
  }
  function linkFor(t) { return location.origin + location.pathname + '?t=' + Math.round(t); }
  function share(t, note) {
    var text = (note ? note + ' · ' : '') + describe(t), url = linkFor(t);
    if (navigator.share) { navigator.share({ title: 'TIDE · Old Leigh', text: text, url: url }).catch(function () {}); return; }
    var full = text + ' ' + url;
    if (navigator.clipboard) navigator.clipboard.writeText(full).then(function () { toast('Copied to clipboard'); }, function () { prompt('Copy this:', full); });
    else prompt('Copy this:', full);
  }
  function calendar(p) {
    function z(t) { return new Date(t * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); }
    function esc(s) { return String(s).replace(/[\\,;]/g, function (c) { return '\\' + c; }).replace(/\n/g, '\\n'); }
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TIDE//Old Leigh//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      'UID:tide-' + Math.round(p.t) + '@old-leigh', 'DTSTAMP:' + z(now()), 'DTSTART:' + z(p.t), 'DTEND:' + z(p.t + 7200),
      'SUMMARY:' + esc(p.note || 'Sea time at Old Leigh'), 'LOCATION:' + esc('Old Leigh, Leigh-on-Sea'),
      'DESCRIPTION:' + esc(describe(p.t) + ' Estimated; check before you go. ' + linkFor(p.t)), 'END:VEVENT', 'END:VCALENDAR'];
    var blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'tide-old-leigh.ics'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  /* play */
  function stopPlay() { if (S.playing) { clearInterval(S.playing); S.playing = null; } setText('playBtn', '▶ Play the day'); $('playBtn').setAttribute('aria-pressed', 'false'); }
  function togglePlay() {
    if (S.playing) { stopPlay(); return; }
    S.follow = false; setText('playBtn', '❚❚ Pause'); $('playBtn').setAttribute('aria-pressed', 'true');
    S.playing = setInterval(function () { var b = dayBounds(), t = S.t + 600; selectTime(t >= b[1] - 60 ? b[0] : t); }, 120);
  }

  /* install prompt */
  var deferredInstall = null;
  function setupInstall() {
    var standalone = navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    if (standalone || store.get('tide.installDismissed', false)) return;
    var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (ios) {
      $('installText').innerHTML = 'Keep TIDE on your Home Screen: tap <b>Share</b> <svg class="share-glyph" viewBox="0 0 14 16" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M7 1v9M4 4l3-3 3 3M3 7H1.5v8h11V7H11"/></svg> then <b>Add to Home Screen</b>.';
      $('install').classList.remove('hidden');
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault(); deferredInstall = e;
      $('installText').textContent = 'Install TIDE so it opens like an app, straight from your Home Screen.';
      $('installBtn').classList.remove('hidden'); $('install').classList.remove('hidden');
    });
    $('installBtn').onclick = function () { if (!deferredInstall) return; deferredInstall.prompt(); deferredInstall = null; $('install').classList.add('hidden'); };
    $('installClose').onclick = function () { store.set('tide.installDismissed', true); $('install').classList.add('hidden'); };
  }

  /* ---------- wire up ---------- */
  $('scrub').addEventListener('input', function () { stopPlay(); selectTime(dayBounds()[0] + (+this.value) * 60); });
  var chart = $('chart'), dragging = false;
  chart.addEventListener('pointerdown', function (e) { dragging = true; try { chart.setPointerCapture(e.pointerId); } catch (x) {} chartPointer(e); });
  chart.addEventListener('pointermove', function (e) { if (dragging) chartPointer(e); });
  ['pointerup', 'pointercancel'].forEach(function (n) { chart.addEventListener(n, function () { dragging = false; }); });
  $('nowBtn').onclick = goNow;
  $('playBtn').onclick = togglePlay;
  $('refreshBtn').onclick = function () { loadAll(true); };
  $('paddleDown').onclick = function () { setNeed(S.need - 0.1); };
  $('paddleUp').onclick = function () { setNeed(S.need + 0.1); };
  Array.prototype.forEach.call(document.querySelectorAll('#presets button'), function (bt) { bt.onclick = function () { setNeed(+bt.dataset.h); }; });
  $('saveBtn').onclick = function () {
    var note = $('planNote').value.trim().slice(0, 80);
    S.plans = S.plans.filter(function (p) { return Math.abs(p.t - S.t) > 60; });
    S.plans.push({ t: Math.round(S.t), note: note });
    S.plans = S.plans.slice(-50); savePlans(); $('planNote').value = '';
    toast('Saved on this device');
  };
  $('shareBtn').onclick = function () { share(S.t); };
  $('centreBtn').onclick = function () { if (map) map.setView(MAP_CENTRE, 13); else loadLeaflet(); };
  $('expandMap').onclick = toggleMap;
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && fullMap) toggleMap(); });
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); loadLeaflet(); } }, { rootMargin: '200px' });
    io.observe($('mapCard'));
  } else loadLeaflet();

  setInterval(function () {
    if (document.hidden) return;
    if (S.follow) render(); else renderLive();
    if (now() - lastLoad > 1800) loadAll(false);
  }, 30000);
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { stopPlay(); return; }
    if (S.follow) render();
    if (now() - lastLoad > 600) loadAll(false);
  });

  setupInstall();
  buildDays(); drawPlans(); render();
  loadAll(false).then(drawPlans);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
