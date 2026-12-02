// Shared helpers for the API routes.
// Files that start with "_" are not turned into web addresses by Vercel.

export const OGA = 'https://api.opengolfapi.org/api/v1';

const num = v => (v === null || v === undefined || v === '' || isNaN(+v)) ? null : +v;

// Turn an OpenGolfAPI course record into the shape Strokes uses:
// { id, name, city, state, par[18], si[18], tees:[{ name, rating, slope, yards, holes[18] | null }] }
export function normalize(c) {
  const rawHoles = c.holes_data || c.holes || [];
  const holes = [...rawHoles].sort((a, b) => (a.number || 0) - (b.number || 0));

  const tees = (c.tees || []).map(t => {
    const base = t.tee_name || t.name || t.tee_color || 'Tee';
    const g = /^f/i.test(t.gender || '') ? 'W' : 'M';
    // per-hole yardages are keyed by lowercase tee name or colour, e.g. { blue: 347, white: 297 }
    const keys = [base, t.tee_color].filter(Boolean).map(s => String(s).toLowerCase());
    let holeYards = holes.map(h => {
      const y = h.yardages || {};
      for (const k of keys) if (y[k] != null) return num(y[k]);
      return null;
    });
    if (holeYards.length !== 18 || holeYards.some(v => v == null)) holeYards = null;
    return {
      name: `${base} (${g})`,
      rating: num(t.course_rating ?? t.rating),
      slope: num(t.slope ?? t.slope_rating),
      yards: num(t.yardage ?? t.total_yards ?? t.yards),
      holes: holeYards,
    };
  })
  .filter(t => t.rating && t.slope)               // a tee without a rating can't be used for handicaps
  .sort((a, b) => (b.yards || 0) - (a.yards || 0));

  return {
    id: 'oga-' + c.id,
    name: c.course_name || c.name || 'Course',
    city: [c.city, c.state].filter(Boolean).join(', '),
    lat: num(c.latitude ?? c.lat ?? c.location?.latitude) || undefined,
    lon: num(c.longitude ?? c.lng ?? c.lon ?? c.location?.longitude) || undefined,
    holeCount: holes.length,
    par: holes.map(h => num(h.par)),
    si: holes.map(h => num(h.handicap_index ?? h.handicap ?? h.stroke_index)),
    tees,
  };
}
