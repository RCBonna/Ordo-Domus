// Minimal ambient types so `tsc --noEmit` strictly checks Supabase Edge Functions
// without requiring `// @ts-nocheck` or conflicting with Deno's runtime globals.
declare namespace Deno {
  interface Env {
    get(key: string): string | undefined;
  }

  const env: Env;
  function serve(handler: (req: Request) => Response | Promise<Response>): void;
}
