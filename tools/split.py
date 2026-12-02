# One-time: split the single-file app into index.html + css/app.css + js/*.js (kept for the record).
import re, os
src = open('index.html').read().split('\n')
L = lambda a, b: '\n'.join(src[a - 1:b]) + '\n'      # 1-based, inclusive
def find(pat, start=1):
    for i in range(start - 1, len(src)):
        if re.search(pat, src[i]): return i + 1
    raise SystemExit('not found: ' + pat)
style_a, style_b = find(r'^<style>$'), find(r'^</style>$')
main_a = find(r'^<script>$', find(r'vendor/supabase'))      # the app script, after the Supabase library
assert src[main_a] == '{', src[main_a]
main_b = find(r'^</script>$', main_a) ; assert src[main_b - 2] == '}', src[main_b - 2]
boot = find(r'^loadCourses\(\)\.then', main_a)
cut = lambda pat: find(pat, main_a)
parts = [
  ('helpers.js',   'Small tools used everywhere',                          main_a + 2,            cut(r'2\. DATA') - 2),
  ('data.js',      'What the app knows: the saved state, players, courses', cut(r'2\. DATA') - 1,  cut(r'3\. HANDICAP MATH') - 2),
  ('handicap.js',  'World Handicap System math',                           cut(r'3\. HANDICAP MATH') - 1, cut(r'4\. ROUND CONTEXT') - 2),
  ('context.js',   'Round context: everything a game needs to score itself', cut(r'4\. ROUND CONTEXT') - 1, cut(r'5\. GAME ENGINE') - 2),
  ('games.js',     'Every game (Skins, Nassau, Wolf, Hi-Lo…) as a plug-in', cut(r'5\. GAME ENGINE') - 1, cut(r'6\. SETTLE UP') - 2),
  ('settle.js',    'Settle up: fewest payments that zero everyone out',     cut(r'6\. SETTLE UP') - 1, cut(r'7\. VIEWS') - 2),
  ('setup.js',     'Play setup, Ryder Cup, scheduled rounds, forecast, game votes', cut(r'7\. VIEWS') - 1, cut(r'^/\* ---------- Play tab: set up, then score') - 1),
  ('round.js',     'Scoring a round, game sheets, strokes, summary, payments, round history', cut(r'^/\* ---------- Play tab: set up, then score'), cut(r'^/\* ---------- Home ---------- \*/') - 1),
  ('home.js',      'Home tab', cut(r'^/\* ---------- Home ---------- \*/'), cut(r'8\. RENDER \+ ROUTING') - 2),
  ('pages.js',     'Leagues, player profiles, Discover and the Game Guide', cut(r'8\. RENDER \+ ROUTING') - 1, cut(r'^const VIEWS = \{') - 1),
  ('render.js',    'Render and routing: tabs live in the URL hash',         cut(r'^const VIEWS = \{'), cut(r'9\. EVENTS') - 2),
  ('events.js',    'Events: one listener per event type, routed by data-* attributes', cut(r'9\. EVENTS') - 1, cut(r'10\. SAVING') - 2),
  ('saving.js',    'Saving: on this device, and to your account when signed in', cut(r'10\. SAVING') - 1, cut(r'11\. ACCOUNTS') - 2),
  ('accounts.js',  'Accounts, your profile and friends',                    cut(r'11\. ACCOUNTS') - 1, cut(r'^/\* ---------- Feed, notifications and live rounds') - 1),
  ('social.js',    'Feed, notifications, live rounds and shared scoring',   cut(r'^/\* ---------- Feed, notifications and live rounds'), cut(r'^/\* ---------- Instant updates') - 1),
  ('realtime.js',  'Instant updates, GHIN, sign-in forms and bot protection', cut(r'^/\* ---------- Instant updates'), cut(r'12\. INSTALLING') - 2),
  ('install.js',   'Home-screen install, offline and phone alerts',         cut(r'12\. INSTALLING') - 1, boot - 1),
  ('boot.js',      'Start-up: load courses and saved data, then draw',      boot, main_b - 2),
]
# every line of the app script lands in exactly one file, in order
covered = [n for _, _, a, b in parts for n in range(a, b + 1)]
assert covered == list(range(main_a + 2, main_b - 1)), (covered[:3], covered[-3:], main_a, main_b)
os.makedirs('js', exist_ok=True); os.makedirs('css', exist_ok=True)
tags = []
for i, (name, what, a, b) in enumerate(parts):
    fn = f'{i + 1:02d}-{name}'
    open('js/' + fn, 'w').write(f'// Strokes · {what}\n// Part of the app script, loaded in order by index.html (all files share one scope).\n' + L(a, b))
    tags.append(f'<script src="/js/{fn}"></script>')
open('css/app.css', 'w').write(L(style_a + 1, style_b - 1))
html = src[:style_a - 1] + ['<link rel="stylesheet" href="/css/app.css">'] + src[style_b:main_a - 1] + tags + src[main_b:]
open('index.html', 'w').write('\n'.join(html))
print('\n'.join(f'{t}  {b - a + 1} lines' for t, (_, _, a, b) in zip(tags, parts)))
