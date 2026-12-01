// Supabase settings for accounts and sync.
// Both values are meant to be public: the database's row-level security rules
// are what keep each person's data private, not these keys.
// Leave them empty and Strokes still works, saving on each device only.
window.STROKES_CONFIG = {
  supabaseUrl: 'https://cgwsoifadfktyenjmyhy.supabase.co',
  supabaseAnonKey: 'sb_publishable_7j8TCGLJGXCdV2CMzB8zqg_iS48NLyj',
  // Cloudflare Turnstile site key (public): the bot check on sign-in. The secret key lives only in Supabase.
  turnstileSiteKey: '0x4AAAAAAGbvyLlxrZEyu1-B',
  // Sentry error reports: the 'Loader Script' address from Sentry (public). Empty = off.
  sentryLoader: 'https://js.sentry-cdn.com/7d74b1bf092d42541031e320216c535e.min.js',
  // Public half of the phone-notification key pair (the private half lives only in Vercel)
  vapidPublicKey: 'BIM1GBTJ07sWZoflX8N3T1usGWAguh-uHRGDqBbBaUl2UPL_sAIpOQMbyKjZ5hTgBUn6mYZJ5V60BDkS5BDa368',
};
