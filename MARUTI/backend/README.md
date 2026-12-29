# KRISHAN backend gateway (staging)

This Worker is a first real backend component, not a production deployment.

## What it does
- Exposes `POST /v1/chat`.
- Verifies Supabase Auth RS256 access tokens using the project's JWKS.
- Allows only the configured owner user ID.
- Calls Cloudflare Workers AI server-side; no model/provider secret is embedded in the APK.
- Keeps this endpoint read-only. It cannot modify KEYCASE.STORE, orders, payments, GitHub, or Cloudflare deployments.

## Required staging configuration
Create a separate Worker (do not attach this to the live KEYCASE.STORE Worker) and bind:
- `AI`: Cloudflare Workers AI binding.
- `SUPABASE_URL`: `https://nmfngctyvkhpaqngbuyw.supabase.co`
- `OWNER_USER_ID`: the owner's Supabase Auth user UUID, stored as a Worker secret/variable.

Example binding in a separate staging `wrangler.toml`:
```toml
name = "krishan-ai-staging"
main = "worker.js"
compatibility_date = "2026-12-29"

[ai]
binding = "AI"
```

Set `SUPABASE_URL` and `OWNER_USER_ID` using Wrangler secrets/vars, never commit credentials. Enable Workers AI for the Cloudflare account and check applicable usage/limits.

## Important next integration
The Android app still needs Supabase Google sign-in, secure token storage, and an HTTPS API client before it can call this endpoint. No owner UUID or credential has been added to source. Website actions must be implemented as separate allow-listed tools with preview, audit log, and explicit owner approval. Cashfree remains out of scope.
