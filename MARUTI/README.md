# KRISHAN — Personal AI Assistant

KRISHAN is planned as a private-first Android assistant with a separately secured website-management agent for KEYCASE.STORE.

## Product goals
- Dedicated Android application, initially installed only on the owner's phone.
- Hindi/English conversational assistant with speech input and spoken responses.
- Android actions through explicit, permissioned integrations (not unrestricted OS access).
- KEYCASE.STORE management: product/media/content edits, design changes, diagnostics, SEO tasks and deployment preparation.
- Preview-first website workflow. Production deployment, destructive edits, payment changes and sensitive order actions require explicit confirmation.

## Security boundaries
- Never embed AI, Supabase service-role, Cloudflare or GitHub secrets in the Android APK or public repository.
- Android app authenticates to a backend; the backend stores provider credentials as server-side secrets.
- Use least-privilege credentials, audit logs, rate limits and owner approval for privileged actions.
- Do not expose customer/order personal data to the conversational model unless necessary and authorized.
- Existing Cashfree payment integration is out of scope unless the owner explicitly authorizes a separate change.

## Delivery stages
1. Android app shell and voice interaction.
2. Secure backend and account/device enrollment.
3. Conversational AI and long-term memory controls.
4. Android integrations, with Android permission prompts and confirmation for sensitive actions.
5. KEYCASE.STORE read-only diagnostics, then staged edit/preview actions.
6. Approval-gated GitHub/Cloudflare deployment and audit history.
7. Optional invitation-based sharing with separate user accounts and permissions.

## Wake phrase
"Hey KRISHAN" is a target feature, not yet implemented. Continuous wake-word detection while locked is constrained by Android background microphone and foreground-service policies, device vendor battery management, and user-visible microphone permissions. The app must not claim always-on capability until tested on the target device.

## Current status
This repository contains the initial Android application shell. AI responses, cloud backend, wake-word detection, device control, and website-management actions are not yet connected.
