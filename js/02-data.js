// Strokes · What the app knows: the saved state, players, courses
// Part of the app script, loaded in order by index.html (all files share one scope).
/* =========================================================
   2. DATA – what the app knows (one object, saved as JSON)
   ========================================================= */
// A blank course for when nothing is picked (or the course list didn't load)
const BLANK_COURSE = { id: null, name: 'Sample Course', city: '',
  par: [4,3,5,4,4,3,4,4,5, 4,5,3,4,4,4,4,3,5],
  si:  [15,7,11,5,9,17,3,1,13, 4,10,18,2,8,16,12,6,14],
  tees: [{ name: 'White (M)', rating: 69.5, slope: 122, yards: 6100, holes: null }] };

// The old sample round, untouched: Alex/Nick/Jordan/Chris with the sample's first 7 holes and nothing more
const SAMPLE_HOLES = [[5,3,6,5,4,4,5],[4,3,5,4,5,3,4],[6,4,6,5,5,4,5],[5,4,5,5,4,3,5]];
function isLeftoverSample(st) {
  const r = st?.round; if (!r || !r.started || (st.rounds || []).length) return false;
  const ids = ['p1', 'p2', 'p3', 'p4'];
  if (r.playing.length !== 4 || !ids.every(i => r.playing.includes(i))) return false;
  const names = { p2: 'Nick', p3: 'Jordan', p4: 'Chris' };
  if (!Object.entries(names).every(([i, n]) => { const pl = st.players.find(x => x.id === i); return pl && pl.name === n && !pl.friendId; })) return false;
  return ids.every((i, k) => HOLES.every(h => (r.scores[i]?.[h] ?? null) === (SAMPLE_HOLES[k][h] ?? null)));
}
function clearLeftoverSample(st) {
  const fresh = freshState(false);
  st.players = st.players.filter(p => !['p2', 'p3', 'p4'].includes(p.id));
  st.round = fresh.round; st.sample = false;
  if (st.profile && st.profile.name === 'Alex' && st.profile.index === 12.4 && !st.profile.updatedAt) st.profile = fresh.profile;
  const me = st.players.find(p => p.id === st.meId); if (me && me.name === 'Alex' && !st.profile?.name) me.name = 'You';
  st.updatedAt = Date.now();
}
// A new person starts empty: just them, no round, no course. (A demo with a sample round in progress
// opens with ?demo=1 in the address, handy for showing the app off.)
function freshState(demo) {
  if (!demo) {
    const round = { playing: ['p1'], allowance: 100, offLow: true, games: [newGame('skins'), newGame('nassau')], scores: { p1: HOLES.map(() => null) }, wolf: {}, hole: 0, started: false };
    applyCourse(round, findCourse('153d9fce') || BLANK_COURSE); round.noCourse = true;
    return { v: 2, meId: 'p1', sample: false, myCourses: [], rounds: [],
      profile: { name: '', username: '', venmo: '', ghin: '', index: null, updatedAt: 0 },
      players: [{ id: 'p1', name: 'You', index: 18, venmo: '' }], round, history: [] };
  }
  const ids = ['p1','p2','p3','p4'];
  const sample = [[5,3,6,5,4,4,5],[4,3,5,4,5,3,4],[6,4,6,5,5,4,5],[5,4,5,5,4,3,5]];
  const scores = {}; ids.forEach((id, n) => scores[id] = HOLES.map(h => sample[n][h] ?? null));
  const round = {
    playing: ids, allowance: 100, offLow: true,
    games: [newGame('skins'), newGame('nassau'), newGame('wolf')],
    scores, wolf: { 0:'p3', 1:'lone', 2:'p2', 3:'p1', 4:'p2', 5:'p4', 6:'lone' }, hole: 7, started: true };
  applyCourse(round, findCourse('153d9fce') || BLANK_COURSE);   // Encinitas Ranch if the list loaded
  return {
    v: 2, meId: 'p1', sample: true, myCourses: [], rounds: [],
    profile: { name: 'Alex', username: '', venmo: '', ghin: '', index: 12.4, updatedAt: 0 },
    players: [
      { id:'p1', name:'Alex',   index:12.4, venmo:'' },
      { id:'p2', name:'Nick',   index:8.1,  venmo:'' },
      { id:'p3', name:'Jordan', index:18.6, venmo:'' },
      { id:'p4', name:'Chris',  index:15.0, venmo:'' }],
    round, history: []
  };
}

/* ---------- Courses: the bundled list (courses.json) plus your saved ones ---------- */
let COURSES = [], COURSE_SOURCE = '';
// Live search state (not saved: it's just what's on screen right now)
const search = { q: '', results: [], msg: '' };

// Ask our own server (/api/search) for courses. On the Claude-hosted copy this address doesn't exist.
async function runSearch(q) {
  search.q = q.trim(); search.results = [];
  if (search.q.length < 2) { search.msg = 'Type at least 2 letters.'; return render(); }
  search.msg = 'Searching…'; render();
  try {
    const res = await fetch('api/search?q=' + encodeURIComponent(search.q));
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    search.results = data.courses || [];
    search.msg = search.results.length ? `${search.results.length} found. Tap one to load it.` : 'No courses found. Try fewer words.';
  } catch (e) {
    search.msg = e.message || 'Live search only works on the Strokes website (not this preview). Pick from the list or type the course in.';
  }
  renderSoon();
}
// Load one course from our server, check it, save it to My courses and use it for the round
// Load a searched course and keep a copy in My courses (works offline after that)
async function fetchCourse(id) {
  const res = await fetch('api/course?id=' + encodeURIComponent(id));
  const c = await res.json();
  if (!res.ok) throw new Error(c.error);
  if (c.holeCount !== 18 || c.par.some(p => !p)) throw new Error(`${c.name} has ${c.holeCount} holes of data. Strokes scores 18-hole rounds, so pick Custom and type it in.`);
  if (!c.tees.length) throw new Error(`${c.name} has no tee ratings yet. Pick Custom and type rating and slope from the scorecard.`);
  const siOk = [...c.si].sort((a, b) => a - b).every((v, i) => v === i + 1);
  if (!siOk) c.si = c.si.map((v, i) => v || i + 1);       // keep going; Setup shows a warning to fix it
  delete c.holeCount; c.siOk = siOk;
  S.myCourses = [c, ...(S.myCourses || []).filter(x => x.id !== c.id)];
  return c;
}
async function pickRemote(id) {
  search.msg = 'Loading course…'; render();
  try {
    const c = await fetchCourse(id), siOk = c.siOk; delete c.siOk;
    applyCourse(R(), c);
    search.results = []; search.msg = `Loaded ${c.name} and saved it to My courses.${siOk ? '' : ' Check the stroke index row.'}`;
    commit();
  } catch (e) { search.msg = e.message || 'Could not load that course.'; render(); }
}
const allCourses = () => [...(S?.myCourses || []), ...COURSES];
const findCourse = id => id && allCourses().find(c => c.id === id);
// Copy a course into the round. JSON round-trip = a deep copy, so edits never touch the original list
function applyCourse(r, c) {
  r.courseCity = c.city && c.city !== 'My courses' ? c.city : ''; r.courseLat = c.lat || null; r.courseLon = c.lon || null;
  const copy = JSON.parse(JSON.stringify(c)); r.noCourse = false;
  r.courseId = copy.id; r.courseName = copy.name; r.pars = copy.par; r.si = copy.si; r.tees = copy.tees;
  // default tee: the men's tee closest to 6,300 yards (a typical middle tee)
  const men = r.tees.map((t, i) => ({ t, i })).filter(x => !/\(W\)/.test(x.t.name));
  const pick = (men.length ? men : r.tees.map((t, i) => ({ t, i }))).sort((a, b) => Math.abs(a.t.yards - 6300) - Math.abs(b.t.yards - 6300))[0];
  r.teeIdx = pick ? pick.i : 0; r.ptee = {};
}
// A small colour swatch from the tee's name (Blue, Black, Gold…); grey when the name isn't a colour
const TEE_COLORS = { black: '#1d1d1d', blue: '#2557a7', white: '#ffffff', gold: '#c9a24d', yellow: '#e6c229', red: '#b3302a', green: '#2f7d4f', silver: '#b8bcc2', orange: '#d9772b', copper: '#b06a3b', purple: '#6a4c9c', tan: '#c8a97e', combo: 'linear-gradient(90deg,#2557a7 50%,#ffffff 50%)' };
const teeDot = t => { const k = Object.keys(TEE_COLORS).find(c => new RegExp('\\b' + c, 'i').test(t.name)); return `<span class="tdot" style="background:${k ? TEE_COLORS[k] : 'var(--line)'}" aria-hidden="true"></span>`; };
const rate1 = x => Number.isFinite(+x) ? (+x).toFixed(1) : x;   // course rating always shows one decimal (69.0)
const teeLabel = t => `${t.name}${t.yards ? ' · ' + t.yards.toLocaleString() + ' yds' : ''} · ${t.rating} / ${t.slope}`;
function newGame(type) {
  const G = GAMES[type], opts = {};
  G.opts.forEach(o => opts[o.k] = o.def);
  return { id: uid(), type, stake: G.stake, opts };
}

