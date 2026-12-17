export const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://ordo-domus.vercel.app",
  "https://www.scientiam.app.br",
  "https://scientiam.app.br",
];

function isLocalhostOrigin(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  return (
    (parsed.protocol === "http:" || parsed.protocol === "https:") &&
    (host === "localhost" || host === "127.0.0.1")
  );
}

export function isOriginAllowed(origin: string | null, allowedOriginsRaw?: string): boolean {
  if (!origin) return false;

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }

  if (isLocalhostOrigin(parsed)) return true;

  const normalized = parsed.origin.toLowerCase();
  const hostname = parsed.hostname.toLowerCase();
  const raw = allowedOriginsRaw ?? Deno.env.get("ALLOWED_ORIGINS") ?? "";
  const configured = raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (configured.length > 0) {
    return configured.some((pattern) => {
      if (pattern.startsWith("*.")) {
        const suffix = pattern.slice(1);
        return parsed.protocol === "https:" && hostname.endsWith(suffix);
      }
      return normalized === pattern || (parsed.protocol === "https:" && hostname === pattern);
    });
  }

  if (DEFAULT_ALLOWED_ORIGINS.includes(normalized)) return true;
  return parsed.protocol === "https:" && hostname.endsWith(".vercel.app");
}

export function buildCorsHeaders(origin: string | null): Record<string, string> {
  const isAllowed = isOriginAllowed(origin);
  return {
    ...(isAllowed && origin ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}
