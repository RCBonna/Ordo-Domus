<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://github.com/user-attachments/assets/0aa67016-6eaf-458a-adb2-6e31a0763ed6" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/174ecf3f-12e3-4455-8e9a-f54f37514951

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` (see [.env.example](.env.example))
3. Run the app:
   - Interactive Windows service menu (Frontend + Backend check/start):
     `powershell -ExecutionPolicy Bypass -File .\OrdoDomus-Iniciar.ps1`
   - Or directly via Vite:
     `npm run dev`
