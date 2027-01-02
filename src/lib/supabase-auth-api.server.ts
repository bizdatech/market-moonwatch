// lovable-skill: supabase-auth-expo@2. A newer skill release replaces this file; extend behavior in app code.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

class ApiUserRefusalError extends Error {
  readonly status = 403;
  readonly code = "email_unavailable" as const;

  constructor(message: string) {
    super(message);
    this.name = "ApiUserRefusalError";
  }
}

function bearerToken(request: Request): string | null {
  const header = request.headers.get("Authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.split(".").length === 3 ? token : null;
}

export async function authenticateApiRequest(request: Request, allowAnonymous = false) {
  const token = bearerToken(request);
  let userId: string | null = null;
  let supabase: SupabaseClient | null = null;
  if (token) {
    const url = process.env["SUPABASE_URL"];
    const key = process.env["SUPABASE_PUBLISHABLE_KEY"];
    if (!url || !key) throw new Error("Missing SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY");
    supabase = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.getClaims(token);
    if (data?.claims?.sub && !error) {
      userId = data.claims.sub;
    } else if (!allowAnonymous) {
      return null;
    }
    // A public operation serves public data, so a lapsed session on the phone runs it as a caller without one.
  }
  if (!userId && !allowAnonymous) return null;
  let userPromise: ReturnType<SupabaseClient["auth"]["getUser"]> | undefined;
  return {
    userId,
    getDataAccessToken: async () => token,
    async getUser() {
      if (!userId || !token || !supabase) return null;
      userPromise ??= supabase.auth.getUser(token);
      const { data, error } = await userPromise;
      if (error) {
        if (
          error.status === 401 ||
          error.status === 403 ||
          error.name === "AuthSessionMissingError" ||
          error.code === "session_not_found" ||
          error.code === "session_expired" ||
          error.code === "user_not_found" ||
          error.code === "bad_jwt"
        ) {
          return null;
        }
        throw error;
      }
      if (!data.user) return null;
      if (!data.user.email) {
        throw new ApiUserRefusalError("An email address is required on your account.");
      }
      return {
        id: data.user.id,
        email: data.user.email,
        emailVerified: Boolean(data.user.email_confirmed_at),
      };
    },
  };
}
