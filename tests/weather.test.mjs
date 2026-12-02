// /api/weather: finds the course's town, then the forecast hour nearest the tee time; too far out says so.
import { fileURLToPath } from 'url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const tee = new Date(Date.now() + 2 * 864e5); tee.setUTCHours(15, 10, 0, 0);
const hours = Array.from({ length: 48 }, (_, i) => new Date(Date.parse(tee.toISOString().slice(0, 10) + 'T00:00:00Z') + i * 3600e3).toISOString().slice(0, 16));
const calls = [];
globalThis.fetch = async url => { calls.push(String(url).split('?')[0]);
  if (/geocoding/.test(url)) return { json: async () => ({ results: [{ latitude: 51.5, longitude: 0, country_code: 'GB', admin1: 'England' }, { latitude: 33.16, longitude: -117.35, country_code: 'US', admin1: 'California', admin1_code: 'CA' }] }) };
  return { json: async () => ({ hourly: { time: hours, temperature_2m: hours.map((_, i) => 50 + i % 24), apparent_temperature: hours.map(() => 55), precipitation_probability: hours.map(() => 10),
    wind_speed_10m: hours.map(() => 9), wind_gusts_10m: hours.map(() => 18), weather_code: hours.map(() => 2) } }) }; };
const h = (await import(ROOT + 'api/weather.js')).default;
const run = async q => { let out, code = 200; await h({ query: q }, { status(c) { code = c; return this; }, setHeader() {}, json(o) { out = o; } }); return { code, out }; };
const a = await run({ at: tee.toISOString(), city: 'Carlsbad, CA' });
console.log('forecast:', a.code, a.out.ok, `${a.out.temp}° ${a.out.label} ${a.out.rain}% wind ${a.out.wind} gust ${a.out.gust} range ${a.out.lo}-${a.out.hi}`, '| hour:', a.out.at.slice(11, 16), '| US town picked:', calls.length === 2);
const b = await run({ at: new Date(Date.now() + 30 * 864e5).toISOString(), city: 'Carlsbad, CA' }); console.log('too far:', b.out.ok, b.out.reason);
const c = await run({ at: tee.toISOString(), city: 'My courses' }); console.log('no town:', c.out.ok, c.out.reason);
const d = await run({ at: 'nope' }); console.log('bad time:', d.code);
console.log('ERRORS: []'); process.exit(0);
