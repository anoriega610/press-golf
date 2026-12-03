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
| `index.html` | The page itself: header, tab bar, and the list of app files to load |
| `css/app.css` | All the styling |
| `js/01-…18-*.js` | The app, split by job (games, setup, scoring, leagues, accounts…). They load in order and share one scope; `18-boot.js` starts it up |
| `courses.json` | Built-in San Diego course list (tees, ratings, slopes, yardages) |
| `api/search.js` | Server code: `/api/search?q=pebble` searches OpenGolfAPI |
| `api/course.js` | Server code: `/api/course?id=…` loads one course and converts it to Strokes' format |
| `api/_lib.js` | Shared helper that does the converting |
| `package.json` | Tells Vercel this is a modern Node.js project |
| `config.js` | Supabase project URL and public key (turns on accounts) |
| `supabase/setup.sql` | One-time database setup: the table and its privacy rules |
| `manifest.webmanifest`, `sw.js`, `icons/` | Make Strokes installable and usable offline |
| `vendor/` | The Supabase sign-in library, kept with the site so it works offline |

## Put it online (free, about 10 minutes)

1. **Make a GitHub account** at github.com if you don't have one.
2. **Create a repository:** click **+ → New repository**, name it `strokes`, keep it Public, click **Create repository**.
3. **Upload the files:** on the new repo page click **uploading an existing file**, drag in everything from this folder (including the `api` folder), then click **Commit changes**.
4. **Make a Vercel account** at vercel.com and choose **Continue with GitHub**.
5. **Import the project:** click **Add New → Project**, pick `strokes`, leave every setting as it is, click **Deploy**.
6. In about a minute you'll get an address like `strokes-yourname.vercel.app`. That's your website.

From then on, every change you commit to GitHub goes live automatically.

## Try it on your computer first (optional)

Install Node.js (nodejs.org), open a terminal in this folder and run:

```
npx vercel dev
```

Then open http://localhost:3000. (Opening `index.html` straight from the folder won't load the app files; use `vercel dev` or `python3 -m http.server`. but course search needs the server, so it only works through `vercel dev` or the live site.)

## Accounts (Supabase)

Everything always saves on the device. With accounts switched on, signed-in players also sync to every device where they sign in: set up a game on the computer, open Strokes on your phone, and it's there.

To switch accounts on:
1. Create a free project at supabase.com.
2. In the project, open **SQL Editor → New query**, paste everything from `supabase/setup.sql`, and click **Run**.
3. Under **Authentication → URL Configuration**, set **Site URL** to your Strokes address (for example `https://strokes-golf-games.vercel.app`).
4. Copy the **Project URL** and the **publishable** (or **anon public**) key from **Project Settings → API Keys / Data API** into `config.js`. Never use the secret or service_role key here.

Sync rule: whichever copy was changed most recently wins. Each person's data is one row, protected so only they can read or change it.

## Installing on a phone

- **iPhone:** open the site in Safari → Share → **Add to Home Screen**.
- **Android:** open it in Chrome → **Install app** (or use the Install button on the Account tab).

After the first visit it opens and keeps scoring even with no signal; it syncs again when you're back online.

## Data credits

Course data from [OpenGolfAPI](https://opengolfapi.org), © OpenStreetMap contributors, licensed under ODbL 1.0. Course ratings are community data, so check them against the course scorecard.

## iPhone app (Capacitor)

The iPhone app is a native shell (in `ios/`) that loads the live site, so website updates reach the app without a new App Store release. It needs a Mac with Xcode and Node 24 or newer.

    npm install
    npm run ios      # copies the config into the Xcode project and opens it

In Xcode: pick your iPhone at the top, set your Apple ID under Signing & Capabilities, and press Run.
