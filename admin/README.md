# M.2.H VPN & DNS Admin Dashboard

Separate production administration console for **M.2.H VPN & DNS**, hosted at `https://admin.m2hvpn.m2hwebsolution.in` and backed by Firebase Authentication, Cloud Firestore (`m2h-vpndns-admin` / `m2h-admin-db` in `asia-south1`), optional Upstash Redis rate limiting, and Vercel Serverless Route Handlers.

## Architecture & Security Guarantees

- **Isolated Public & Admin Origins**: Public metadata and website stay on `https://m2hvpn.m2hwebsolution.in` (`public/`). The admin dashboard runs as an independent Next.js application (`admin/`) with `X-Frame-Options: DENY`, `X-Robots-Tag: noindex, nofollow, noarchive`, HSTS, and server-side RBAC.
- **No Signing Secrets in Frontend**: Private Ed25519 seeds (`M2H_MANIFEST_SIGNING_KEY_HEX` and `M2H_VERSION_SIGNING_KEY_HEX`) exist strictly in server environment variables and are validated against the embedded Rust public keys (`rust_core/src/manifest.rs` & `rust_core/src/integrity_registry.rs`) before every signature.
- **Fail-Closed Firestore Security Rules**: Client SDK writes are denied across every collection (`allow write: if false`). Server-only collections (`totp_enrollments`, `vpn_server_configs`, `signing_keys_meta`, `api_rate_limits`) deny both reads and writes to clients.
- **Two-Factor & Step-Up Auth**: Supports RFC 6238 TOTP enrollment + recovery backup codes and requires step-up TOTP verification for manifest signing/rollback, release publishing, disabling production servers, and security actions.
- **Privacy-First Telemetry (`/api/telemetry/ingest`)**: Rejects device or DNS telemetry unless affirmative consent is present, strips full URLs, never associates DNS domain aggregates with Device IDs, and never fabricates missing telemetry metrics (`N/A`).

## Environment Variables

Copy `.env.example` to `.env.local` for local development or configure in Vercel Project Settings (`m2h-vpndns-admin`):

- `NEXT_PUBLIC_FIREBASE_*`: Firebase Web SDK config (`m2h-vpndns-admin` web app)
- `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `FIREBASE_DATABASE_ID=m2h-admin-db`
- `ADMIN_SESSION_SECRET`: 64+ hex characters for session HMAC & AES-256-GCM secret sealing
- `BOOTSTRAP_SUPER_ADMIN_EMAILS`: Comma-separated initial Super Admin email(s)
- `M2H_MANIFEST_SIGNING_KEY_HEX`, `M2H_VERSION_SIGNING_KEY_HEX`: Isolated server-only signing seeds
- `GITHUB_PUBLISH_REPO`, `GITHUB_PUBLISH_BRANCH`, `GITHUB_PUBLISH_TOKEN`, `VERCEL_PUBLIC_DEPLOY_HOOK_URL`: Atomic mirror publishing to `https://m2hvpn.m2hwebsolution.in`
- `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (optional distributed rate-limiter)
- `TELEMETRY_INGEST_KEY` (optional bearer key for consented clients)

## Verification Commands

```powershell
cd admin
npm run typecheck
npm test
npm run build
```
