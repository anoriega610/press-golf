// GET /api/weather?at=<ISO tee time>&city=Carlsbad, CA  (or &lat=..&lon=..)
//   →  { ok: true, temp, feels, rain, wind, gust, code, label, hi, lo, at }
//   →  { ok: false, reason: 'too-far' | 'no-place' }   when there's no forecast to show yet
// Forecasts come from Open-Meteo (no key needed), looked up on Vercel's server and cached for 30 minutes.
// Open-Meteo's free tier is for non-commercial use; a paid plan is needed once Strokes charges money.
const LABELS = { 0: 'Clear', 1: 'Mostly clear', 2: 'Partly cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow',
  75: 'Heavy snow', 77: 'Snow', 80: 'Showers', 81: 'Showers', 82: 'Heavy showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorms', 96: 'Thunderstorms', 99: 'Thunderstorms' };

export default async function handler(req, res) {
  const at = new Date(String(req.query.at || ''));
  if (isNaN(at)) return res.status(400).json({ error: 'Bad tee time.' });
  const hoursOut = (at - Date.now()) / 3600e3;
  if (hoursOut > 15 * 24) return res.status(200).json({ ok: false, reason: 'too-far' });
  if (hoursOut < -6) return res.status(200).json({ ok: false, reason: 'past' });
  try {
    let lat = parseFloat(req.query.lat), lon = parseFloat(req.query.lon);
    if (!isFinite(lat) || !isFinite(lon)) {
      const city = String(req.query.city || '').split(',')[0].trim().slice(0, 60);
      if (!city || /my courses/i.test(city)) return res.status(200).json({ ok: false, reason: 'no-place' });
      const g = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=5&language=en&format=json&name=${encodeURIComponent(city)}`)).json();
      const state = String(req.query.city || '').split(',')[1]?.trim().toLowerCase();
      const hit = (g.results || []).find(x => x.country_code === 'US' && (!state || [x.admin1, x.admin1_code].some(a => String(a || '').toLowerCase().startsWith(state)))) || (g.results || []).find(x => x.country_code === 'US') || (g.results || [])[0];
      if (!hit) return res.status(200).json({ ok: false, reason: 'no-place' });
      lat = hit.latitude; lon = hit.longitude;
    }
    const day = at.toISOString().slice(0, 10), next = new Date(at.getTime() + 864e5).toISOString().slice(0, 10);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lon.toFixed(3)}&timezone=GMT&temperature_unit=fahrenheit&wind_speed_unit=mph`
      + `&hourly=temperature_2m,apparent_temperature,precipitation_probability,wind_speed_10m,wind_gusts_10m,weather_code&start_date=${day}&end_date=${next}`;
    const f = await (await fetch(url)).json();
    const times = f.hourly?.time || [];
    if (!times.length) return res.status(200).json({ ok: false, reason: 'too-far' });
    // the hour closest to the tee time, plus the high and low over the next five hours (about a round)
    let k = 0, best = Infinity; times.forEach((t, i) => { const d = Math.abs(Date.parse(t + 'Z') - at); if (d < best) { best = d; k = i; } });
    const span = f.hourly.temperature_2m.slice(k, k + 5).filter(v => v != null), H = f.hourly, r = v => v == null ? null : Math.round(v);
    res.setHeader('Cache-Control', 's-maxage=1800, stale-while-revalidate=3600');
    res.status(200).json({ ok: true, at: times[k] + 'Z', temp: r(H.temperature_2m[k]), feels: r(H.apparent_temperature[k]), rain: r(H.precipitation_probability[k]),
      wind: r(H.wind_speed_10m[k]), gust: r(H.wind_gusts_10m[k]), code: H.weather_code[k], label: LABELS[H.weather_code[k]] || '',
      hi: span.length ? r(Math.max(...span)) : null, lo: span.length ? r(Math.min(...span)) : null });
  } catch (e) {
    console.error(e);
    res.status(502).json({ error: 'Weather is unavailable right now.' });
  }
}
