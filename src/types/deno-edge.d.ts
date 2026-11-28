// Minimal ambient types so `tsc --noEmit` strictly checks Supabase Edge Functions
// without requiring `// @ts-nocheck` or conflicting with Deno's runtime globals.
declare namespace Deno {
  interface Env {
    get(key: string): string | undefined;
  }

  const env: Env;
  function serve(handler: (req: Request) => Response | Promise<Response>): void;
}

declare module "npm:web-push@3.6.7" {
  const webpush: {
    setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
    sendNotification(
      subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
      payload?: string,
    ): Promise<unknown>;
  };
  export default webpush;
}
