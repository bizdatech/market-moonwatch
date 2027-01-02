// lovable-skill: expo-backend-api@16. A newer skill release replaces this file; extend behavior in app code.
export interface ApiUser {
  id: string;
  email: string;
  emailVerified: boolean;
}

export type ApiAuthErrorCode = "sign_in_required" | "email_scope_missing" | "email_unavailable";

export interface ApiAuthContext {
  userId: string | null;
  getDataAccessToken(): Promise<string | null>;
  getUser(): Promise<ApiUser | null>;
}

export class ApiAuthError extends Error {
  readonly status: number;
  readonly code: ApiAuthErrorCode;

  constructor(message: string, status = 401, code: ApiAuthErrorCode = "sign_in_required") {
    super(message);
    this.name = "ApiAuthError";
    this.status = status;
    this.code = code;
  }
}

function asApiAuthError(error: unknown): ApiAuthError | null {
  if (error instanceof ApiAuthError) return error;
  if (!error || typeof error !== "object") return null;
  const { message, status, code } = error as { message?: unknown; status?: unknown; code?: unknown };
  if (
    typeof message === "string" &&
    (status === 401 || status === 403) &&
    (code === "sign_in_required" || code === "email_scope_missing" || code === "email_unavailable")
  ) {
    return new ApiAuthError(message, status, code);
  }
  return null;
}

interface ApiAuthBindingResult {
  userId: string | null;
  getDataAccessToken(): Promise<string | null>;
  getUser?(): Promise<ApiUser | null>;
}

interface ApiAuthBinding {
  authenticateApiRequest(request: Request, allowAnonymous: boolean): Promise<ApiAuthBindingResult | null>;
}

const authSetups = import.meta.glob<{ AUTH_SETUP: string }>("/src/integrations/auth/setup.ts", { eager: true });
const startSources = import.meta.glob<string>("/src/start.ts", { eager: true, query: "?raw", import: "default" });
const startSource = startSources["/src/start.ts"] ?? "";
// An app whose src/start.ts calls lovableAuth() is on Lovable Auth and has no setup.ts.
const startSetup = /@lovable\.dev\/lovable-auth-js\/tanstack["']/.test(startSource)
  ? { AUTH_SETUP: /["']lovable-sso["']/.test(startSource) ? "lovable-sso" : "lovable-auth" }
  : undefined;
const apiAuthModules = import.meta.glob<ApiAuthBinding>([
  "/src/lib/lovable-auth-api.server.ts",
  "/src/lib/supabase-auth-api.server.ts",
]);

export async function authenticateApiRequest(request: Request, allowAnonymous = false): Promise<ApiAuthContext> {
  const setup = authSetups["/src/integrations/auth/setup.ts"] ?? startSetup;
  const hasLovableBinding = Boolean(apiAuthModules["/src/lib/lovable-auth-api.server.ts"]);
  let path = "/src/lib/supabase-auth-api.server.ts";
  if (setup || hasLovableBinding) {
    if (setup?.AUTH_SETUP !== "lovable-auth") throw new Error("Unsupported or missing generated auth setup");
    path = "/src/lib/lovable-auth-api.server.ts";
  }
  const loadBinding: (() => Promise<ApiAuthBinding>) | undefined = apiAuthModules[path];
  if (!loadBinding) throw new Error(`Missing ${path}. Run the project's Expo auth skill after expo-backend-api.`);
  const binding = await loadBinding();
  const identity = await binding.authenticateApiRequest(request, allowAnonymous);
  if (!identity) throw new ApiAuthError("Sign-in required");
  return {
    userId: identity.userId,
    getDataAccessToken: () => identity.getDataAccessToken(),
    getUser: async () => {
      if (identity.getUser) {
        try {
          return await identity.getUser();
        } catch (error) {
          throw asApiAuthError(error) ?? error;
        }
      }
      if (!identity.userId) return null;
      throw new Error(
        `${path} is an older release without getUser(). Rerun the project's Expo auth skill to update it.`,
      );
    },
  };
}
