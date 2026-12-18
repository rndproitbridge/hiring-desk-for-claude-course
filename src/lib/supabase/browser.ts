import { createBrowserClient } from "@supabase/ssr";

/** For live updates only. Reads and writes go through the server. */
export const browserClient = () =>
  createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
