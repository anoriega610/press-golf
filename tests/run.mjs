// Runs every *.test.mjs here and checks its output. Each test prints what it saw; the checks below say
// what a passing run must contain. A test fails if it crashes, logs an error, or misses a check.
//   node tests/run.mjs            all tests
//   node tests/run.mjs groups     just tests whose name contains "groups"
import { spawn } from 'child_process'; import fs from 'fs'; import { fileURLToPath } from 'url';
const DIR = fileURLToPath(new URL('.', import.meta.url));
const EXPECT = {
  'late-add': [/list rows: Alex You \/ Jack Ryan/, /on hole: 4/, /mid-round hint: true/, /catch-up line: Kim Lee joined late: holes 1–3 to fill in\./, /boxes: 3/,
    /kim scores: 5,4,-/, /still to fill: Kim Lee joined late: hole 3 to fill in\./, /after par fill: 5,4,\d \| card gone: true/],
  'play-round': [/scorecard rows: 6/, /finish button: true/, /after finish -> hash: #summary/],
  'invite-join': [/jack: You're in ✓/, /nick after signing in: #live \| You're in ✓/, /pat: You're in ✓/, /sam after signup: #live \| You're in ✓/,
    /nick linked to his account: true/, /started on server: true/, /next round playing: Alex \| Jack still saved: false \| Nick still saved: true/],
  'phone-alerts': [/card: Phone alerts \| Turn on alerts/, /after on: .*✓ On for this phone/, /after off: .*Alerts are off/, /nick has none: 0/, /declined: Alerts are blocked/],
  'setup-steps': [/play home: Play \| Start a Round, Schedule a Round, Continue Setup/, /Step 1 of 6 — Who's Playing\?/, /Step 2 of 6 — How Are You Playing\?/, /format buttons: Foursome, Multi-group \(off\), Ryder Cup \| 4 players\./,
    /Step 3 of 6 — Where Are You Playing\?/, /Step 4 of 6 — Pick Everyone's Tees/, /everyone set: Green \(M\), Green \(M\), Green \(M\), Green \(M\)/,
    /Step 5 of 6 — Singles or Teams\?/, /Step 6 of 6 — Pick Your Games/, /2 players after tees: Step 5 of 5 — Pick Your Games/, /strokes summary: Strokes summary \| allowance control: true/],
  'guest-form': [/name = "Jac" \| ghin = 1234567 \| focused: true \| caret: 3 \| page redrew: true/, /jack: You're in ✓/, /check button: Check GHIN 1234567/],
  'schedule-invite': [/vote shortlist: Skins, Wolf, Hi-Lo/, /jack vote card: Vote on the Games \| Skins, Wolf, Hi-Lo/, /jack voted: Vote saved ✓/, /host tally: 2 votes so far: Skins 2 · Hi-Lo 1/, /vote on games step: The Group Voted \| Skins 2 · Hi-Lo 1 \| Add Skins, Hi-Lo/, /games after vote: skins,hilo \| Top picks added ✓/, /Step 3 of 3 — Invite your group/, /host invite going: Alexyou, Jack Ryan, Kim Lee \| out: Can't make it: Sam Fox/, /playing: Alex, Jack Ryan, Kim Lee/, /home again: Edit setup/, /playing line: true/],
  'groups': [/date box same element: true \| focused: true/, /time box same element: true \| focused: true \| next disabled: false/, /nick after join: Alex, Nick/,
    /dan after sign in: #social \| You're in Saturday Foursome\. \| members: Alex, Dan Test, Nick/, /playing after group: Alex, Nick \| notice: Added 1 friend\. Dan Test isn't your friend yet/],
  'rounds-delete': [/reminders scheduled: 4h,12h,24h \| You owe .* Mark it paid in Strokes\./, /detail: true \| group: 4 \| sections: The Group, Games, Settle Up \| settle: 3 of 3 open/, /marked paid: Paid ✓ \| server mark: true \| reminders cleared: true/,
    /round popup: Delete this round\?/, /cancel kept it: 1/, /esc closes: true/, /back on list: #rounds$/m, /after deleting the round: rounds 0 \| tied score left false \| posts 0 \| live 0/],
  'delete-account': [/cancel keeps account: true/, /after delete: user false \| profile false \| friendships 0 \| local data null \| alex still there true/],
  'reset-links': [/popup: Reset this round's links\?/, /link changed: true/, /old link form: false \| Round unavailable/, /new link form: true/],
  'signup-typo': [/phone option hidden: true/, /typo caught: Did you mean 4jhowe4@gmail\.com\?/, /signed up as: 4jhowe4@gmail\.com \| signed in: true/],
  'friend-search': [/search box: Search by name, username or email/, /suggestions: Jo Park@jog · In your group Sunday Crew \| Sam Lee@samg · 1 mutual friend/, /2 letters: Type at least 3 letters/,
    /"nick nor": Nick Noriega/, /"nol": Eve Nolan@eveg \| Add Friend/, /"ola" \(middle of a word\): 0 \| No one found/, /hidden by name: 0/, /hidden by username: Sam Lee/,
    /after adding Jo: true \| suggestions now: Sam Lee@samg · 1 mutual friend \| waiting: true/, /after hiding: 0/, /setting: Let people find me by searching my name \| on: true/, /turned off: false \| Saved: only people with your exact username or email/],
  'hilo': [/setup: Hi-Lo \| team game: true \| pairs: pairs \| players: 4-4/, /two points: All square \| money 0,0,0,0 \| sums to zero: true/,
    /log: Hole 1: low Team 1, high Team 2 \/ Hole 2: low push, high push \/ Hole 3: low Team 1, high Team 2/, /with total: Team 2 \(Jordan & Chris\) up 1 point \| money -2,-2,2,2/, /net: Team 2 \(Jordan & Chris\) up 3 points/],
  'leagues': [/tabs: Home, Social, Play, Leagues, Discover/, /guide button on Play: true/, /guide sections: Your Favorites, Individual Games, Head to Head Games, Team Games, Multi-Round \| games listed: 16 \| tab lit: #discover/,
    /hi-lo card: Hi-Lo☆Favorite \| Exactly 4 players/, /handicap from home: true/, /average shows qualify box: true \| name kept: Sunday League/,
    /created: Sunday League \| \[10,8,6\] points \| page: true/, /invited: invited \| note to Nick: true/,
    /points board: 1Alex Noriegalow 68 218 \| 2Jo Parklow 68 110 \| 2Nick Noriegalow 70 110 \| 4Sam Leelow 75 16/,
    /average board: 1Alex Noriegalow 68 270\.0 \| –Jo Park1 more to qualify/, /stableford best-1 board: 1Alex Noriegalow 68 21 count40 \| 1Jo Parklow 68 140 \| 3Nick/,
    /fixed: 77 69 41 \| Score fixed\./, /9-hole board: 1Sam Leelow 38 119 \| –Alex Noriega 0– \| –Jo Park 0– \| –Nick Noriega 0– \| Stableford points, net scores · 9-hole rounds/, /list: Sunday League.*1st\d+ stableford/, /event options: Foursome \| Multi-group \| League round: Sunday League \| Ryder Cup/, /round header: League: Sunday League/,
    /posted: 2 \| u-alex 18h/, /net = gross - hcp: true \| same day: true/, /confirm: Remove Alex Noriega's score\?/, /score removed: true/,
    /nick profile: Nick Noriega \| 8\.4GHIN index \| stats: 2rounds \/ 80\.0scoring average \/ 78best/, /nick games: Skins2 \/ Nassau1 \| recent: 2/,
    /my profile: Alex Noriega \| rounds: 1round/, /non-friend: Profile Not Available/, /leaderboard links: .*#player\/me/, /friend link: true \| view profile: true/,
    /delete confirm: Delete Sunday League\?/, /deleted: true \| back to list: #leagues/],
  'favorites': [/empty favorites: Tap ☆ Favorite/, /favorites: Wolf, Hi-Lo \| hi-lo star: ★Favorite true \| jump chip: ★ Favorites/, /after unstar: Wolf$/m,
    /course starred: ★Favorite \| quick picks: Omni La Costa – Champions \(South\) \| select group: ★ Favorites/, /games step first picks: (✓ )?Wolf/,
    /quick pick: Park Hyatt Aviara -> Omni La Costa – Champions \(South\)/, /saved: \["hilo","wolf"\] \| true/],
  'cup-par': [/hole 1 start: Alex par:4\/Par\(unsaved\) ; Nick par:4\/Par\(unsaved\)/, /after taps: Alex birdie:3\/−1 · Birdie ; Nick dbl:6\/\+2 · Double ; Jordan par:4\/Par ; Chris par:4\/Par\(unsaved\)/,
    /hole 1 saved: 3,6,4,4 \| now on hole: Hole 2/, /eagle: Alex eagle:2\/−2 · Eagle/, /hole 2 after just looking: 2,–,–,–/, /card marks: birdie3 eagle2 dbl6 par4/,
    /cup step: cup \| rounds: Round 1, Round 2, Round 3 \| course pickers: 3/, /added: Round 1, Round 2, Round 3, Round 4/, /cut popup: Cut round 3\?/, /after cut: Round 1, Round 2, Round 3 \| round 2 course: true/,
    /round 1 plays its course: true/, /cup round live: .* \| edit button: Edit Cup/, /editing: Edit the Ryder Cup \| steps: Step 1 of 1 .* \| live round locked: Being played now \| cut buttons: 2 \| team buttons off: true/,
    /added mid-cup: Round 1, Round 2, Round 3, Round 4/, /cut mid-cup: Round 1, Round 2, Round 3$/m, /back to scoring: true/],
  'pay-discover': [/tabs: Home, Social, Play, Leagues, Discover/, /round views: Scores, Card, Games, Money, Strokes/, /after 18: Money \| hash: #round \| .*Settle Up/,
    /home Money button opens: #round Money/, /summary: #summary \| mark buttons: 3/, /summary paid: Paid ✓/, /home money: Money \| You're owed \$72 \| rows: 2/,
    /after mark on home: 2 -> 1/, /row opens round: true \| games: Skins, Nassau, Wolf \| settle: 1 of 3 open/, /undo: 2 of 3 open/,
    /discover: Discover \| views: Games, Courses, Favorites \| games: 16 \| tab lit: #discover/, /courses: Find a Course/, /favorites: Favorite Courses, Favorite Games \| fav courses: Omni La Costa/,
    /play here \(round over\): #round/, /old game guide link: .* Discover/],
  'play-home': [/strip: Hole 8 · Encinitas Ranch.*Back to Scoring → \| link: #round/, /no strip on home: true/, /strip gone after discard: true/, /play home: Play \| buttons: Start a Round, Schedule a Round \| continue: You have a round partly set up/,
    /after round: Play \| play again card: Alex, Nick, Jordan, Chris \/ Omni La Costa – Champions \(South\) \/ Skins, Nassau, Wolf/, /play again opens: games \| Step 6 of 6/, /round copied: 4 players \| Omni La Costa/,
    /close: Play \| You have a round partly set up \(4 players at Omni/, /continue: games/, /start fresh: players \| players: 1/],
  'standin': [/stand-in tag: 1 \| editor box off until they join: true/, /claim list: I'm Nick 2 holes scored, kept for you \| I'm someone new/, /button: Take My Spot/, /nick: You're in ✓/,
    /host: spot taken over: true \| name: Nick \| scores kept: 2 \| still one Nick: 1/, /editor box now on: true/, /nick phone: Score keeper \| scoring screen: true/, /server has nick hole 3: 5/],
  'weather': [/forecast: 200 true 65° Partly cloudy 10% wind 9 gust 18 range 65-69 \| hour: 15:00 \| US town picked: true/, /too far: false too-far/, /no town: false no-place/, /bad time: 400/],
  'boards': [/tabs: Index, Most Birdies, Low Gross, Low Net/, /index: 1 Sam3\.2 \| 2 Nick8\.4 \| 3 Alex 11\.7/, /birdies: 1 Nick2 rounds5 \| 2 Alex 1 round2 \| – Sam–/,
    /gross: 1 Alex Omni La Costa – Champions \(South\) · \w+ \d+70 \| 2 SamLa Costa · \w+ \d+74 \| 3 NickAviara · \w+ \d+78/, /net: 1 Alex .*57 \| 2 NickAviara · \w+ \d+70 \| – Sam–/],
  'names': [/sign-up fields: First name, Last name, Email/, /without names: Add your first and last name/, /name prompt: Add Your Name \| .*friends see you as anoriega610/, /only first name: Add both/,
    /saved: true \| Alex \/ Noriega \/ Alex Noriega/, /profile form: Alex Noriega/, /leaderboard: 1 Nick Noriega8\.4 \| – Alex Noriega You/, /feed author: @nickn/, /second device asks again: false \| name there: Alex Noriega/],
  'signup-typing': [/sign-up form: true/, /banner: Alex invited you to the group Denver/, /email = friend@gmail\.com \| password kept: true \| focus kept: acPass/, /names kept: Jo Park/],
  'resend-confirm': [/hasn't been confirmed yet/, /resend button: Resend confirmation email/, /sent to: stuck@gmail\.com \| button: Sent\. Try again in 60s \| disabled: true/, /second tap ignored: true/],
  'captcha': [/check box on page: true \| widget drawn: true/, /every try had one: true \| fresh each time: true/, /signed in: true \| check box gone after sign-in: true/],
  'blank-course': [/old pay link lands on: #round/, /picked shown: Choose a course… \| tees table: false \| next disabled: true \| Pick a course to continue\./,
    /tees table: true \| next disabled: false/, /saved under new name: true \| old name used: false/, /old save loaded: true \| moved to new name: true \| old name cleared: true/],
  'home-social': [/home index: 11\.7 \| GHIN Index · #1234567/, /home order: index > round buttons > Your Stats > leaderboard/,
    /leaderboard: 1 Sam3\.2 \| 2 Nick8\.4 \| 3 Alex Test You11\.7 \| 4 Dan15\.1/, /social order: Profile > Friends > Groups > Feed/],
  'fresh-start': [/round in progress: false \| greeting: Good (morning|afternoon|evening) \| set up button: false/, /play starts at: Play \| play again: false/, /demo shows sample: true/, /old sample cleared: true \| no Alex: true/, /leftover sample cleared: true \| name kept: Good (morning|afternoon|evening), Jake \| sample players gone: Jake$/m],
  'legal-pages': [/privacy: Privacy Policy \| sections: \d+/, /terms: Terms of Service \| sections: \d+/],
};
const only = process.argv[2] || '';
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.test.mjs') && f.includes(only)).sort();
const run = f => new Promise(res => {
  const p = spawn(process.execPath, [DIR + f], { cwd: DIR }); let out = '';
  const kill = setTimeout(() => { p.kill('SIGKILL'); out += '\nTIMED OUT'; }, 300000);
  p.stdout.on('data', b => out += b); p.stderr.on('data', b => out += b);
  p.on('close', code => { clearTimeout(kill); res({ code, out }); });
});
let failed = 0;
// run in parallel, a few at a time
const queue = [...files], results = {};
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { const f = queue.shift(); results[f] = await run(f); } }));
for (const f of files) {
  const { code, out } = results[f], name = f.replace('.test.mjs', ''), problems = [];
  if (code !== 0) problems.push('exited with code ' + code);
  if (!/ERRORS: (0 )?\[\]/.test(out)) problems.push('logged errors or never finished');
  // capitalization doesn't matter: button and heading wording can change case without breaking a check
  for (const re of EXPECT[name] || []) if (!new RegExp(re.source, re.flags.replace('i', '') + 'i').test(out)) problems.push('missing: ' + re);
  if (!EXPECT[name]) problems.push('no checks listed in tests/run.mjs');
  if (problems.length) { failed++; console.log(`✗ ${name}\n  ${problems.join('\n  ')}\n--- output ---\n${out.split('\n').filter(l => !/^\s+at |Not implemented/.test(l)).slice(-25).join('\n')}\n`); }
  else console.log(`✓ ${name}`);
}
console.log(`\n${files.length - failed}/${files.length} passed`);
process.exit(failed ? 1 : 0);
