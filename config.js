// Supabase settings for accounts and sync.
// Both values are meant to be public: the database's row-level security rules
// are what keep each person's data private, not these keys.
// Leave them empty and Strokes still works, saving on each device only.
window.STROKES_CONFIG = {
  supabaseUrl: 'https://cgwsoifadfktyenjmyhy.supabase.co',
  supabaseAnonKey: 'sb_publishable_7j8TCGLJGXCdV2CMzB8zqg_iS48NLyj',
  // Public half of the phone-notification key pair (the private half lives only in Vercel)
  vapidPublicKey: 'BH4GQ9aJGCeH8uB3jk2uGSyzQzot2sDOM-sfqxF5Lw6YJ3GtrsbmVTu8VHb7TJFrL59Mr9B1-WFTQc9Ja4PNbOY',
};
