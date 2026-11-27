# Strokes

Golf games, scoring, settle-up and handicap tracking for your group.

- **Games:** Skins, Nassau, Stableford, Stroke play pot, Best ball (2 v 2), Wolf
- **Scoring:** hole-by-hole entry with handicap strokes, net scores and a full scorecard
- **Settle up:** fewest payments to square everyone, with Venmo payment links
- **Handicap:** World Handicap System index from your posted rounds
- **Courses:** 17 San Diego courses built in, plus live search of ~16,800 US courses via OpenGolfAPI

## What's in this folder

| File | What it does |
|---|---|
| `index.html` | The whole app: screens, game engine, handicap math |
| `courses.json` | Built-in San Diego course list (tees, ratings, slopes, yardages) |
| `api/search.js` | Server code: `/api/search?q=pebble` searches OpenGolfAPI |
| `api/course.js` | Server code: `/api/course?id=…` loads one course and converts it to Strokes' format |
| `api/_lib.js` | Shared helper that does the converting |
| `package.json` | Tells Vercel this is a modern Node.js project |

## Put it online (free, about 10 minutes)

1. **Make a GitHub account** at github.com if you don't have one.
2. **Create a repository:** click **+ → New repository**, name it `press-golf`, keep it Public, click **Create repository**.
3. **Upload the files:** on the new repo page click **uploading an existing file**, drag in everything from this folder (including the `api` folder), then click **Commit changes**.
4. **Make a Vercel account** at vercel.com and choose **Continue with GitHub**.
5. **Import the project:** click **Add New → Project**, pick `press-golf`, leave every setting as it is, click **Deploy**.
6. In about a minute you'll get an address like `press-golf.vercel.app`. That's your website.

From then on, every change you commit to GitHub goes live automatically.

## Try it on your computer first (optional)

Install Node.js (nodejs.org), open a terminal in this folder and run:

```
npx vercel dev
```

Then open http://localhost:3000. (Opening `index.html` by double-clicking also works, but course search needs the server, so it only works through `vercel dev` or the live site.)

## How saving works right now

On your own site, everything saves in the browser on that device (rounds, players, handicap history, My courses). A good next step is accounts with a database (for example Supabase) so data follows you across devices and your group can share one live scorecard.

## Data credits

Course data from [OpenGolfAPI](https://opengolfapi.org), © OpenStreetMap contributors, licensed under ODbL 1.0. Course ratings are community data, so check them against the course scorecard.
