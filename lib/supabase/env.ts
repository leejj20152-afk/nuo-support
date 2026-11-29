export function isSupabaseConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function hasSupabaseAuthCookie(cookies: ReadonlyArray<{ name: string }>) {
  return cookies.some(({ name }) => name.startsWith("sb-"));
}

