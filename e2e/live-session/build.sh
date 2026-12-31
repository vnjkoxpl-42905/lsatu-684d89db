# A built copy of the app for the two-browser checks, using the local backend's test accounts.
cd "$(dirname "$0")/../.."
NODE_ENV=development VITE_SUPABASE_URL=http://127.0.0.1:54431 VITE_SUPABASE_PUBLISHABLE_KEY=local VITE_SUPABASE_PROJECT_ID=local \
VITE_LIVE_TESTERS=10000000-0000-4000-8000-000000000002 \
exec node --max-old-space-size=4096 node_modules/vite/bin/vite.js build --mode development --logLevel warn --config e2e/live-session/app.vite.config.ts
