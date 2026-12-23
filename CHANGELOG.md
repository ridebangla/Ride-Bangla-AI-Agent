# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added (video tips)
- Messenger/Instagram product carousel (photo, name, price, buttons "এটি নিতে চাই" / "বিস্তারিত") with postback handling.
- Selling-flow prompt: one-field-at-a-time order details, price firmness, size advice from the business's own chart, payment-claim and parcel-status honesty, reply in the customer's script.
- Comment replies use catalog prices and the commenter's script.
- Order receipt guidance after take_order (status stays pending until the team confirms).

### Fixed
- Repeated sign-in on one device: session upkeep (`GET /api/auth` status, silent `/api/auth/restore`) shared the 5-requests/minute sign-in rate bucket, so a few page loads produced 429s and the restore failed into the login screen. Upkeep now has its own 240/min bucket, the sign-in bucket is 20/min (per-account DB lockout unchanged), and a restore that throws (cold start / DB hiccup) retries once with cookies intact before ever showing login.
- Inbox slow to open: the list loaded EVERY message of EVERY listed conversation and the per-channel lists were unbounded. Now newest 40 messages per row and top skip+take per channel; list polling 6s -> 10s.
### Added
- Human-active window reworked (replaces the 3-hour silence): the AI never talks over a person mid-conversation — a customer message arriving within 25s of a human reply waits out that window, and the AI stays silent only if the human wrote again; otherwise it answers. After the window a customer message is answered immediately. The AI's own check-in after the human goes quiet is due 15 min later. The AI ON/OFF switches are unchanged (OFF = silent, ON = speaks).
- The AI no longer talks over a human: when the owner / a team member replies to a customer (dashboard reply, or a Page-inbox / phone-app echo on Messenger & Instagram), `conversation.metadata.humanReplyAt` is set and the AI stores the customer's next messages in silence for 3 hours. If the customer then stays quiet, ONE gentle AI nudge follows (cancelled if anyone writes in the thread meanwhile). Per-conversation and global switches are unchanged.
- Agent prompt: objection / hesitation handling ("I'll ask my husband", "will the colour fade?", "too expensive") — welcome the decision, give catalog facts, ask the real worry, answer it honestly, never pressure or invent guarantees.
- Customer PHOTOS / screenshots on Messenger, Instagram and WhatsApp Cloud were silently dropped (only text and voice were handled). They are now downloaded and perceived; the vision step receives the business's catalog names so the agent says which product it is, then answers price/stock from the catalog (search_catalog / recommend_alternative → similar items when the product is not available). Photo fetch failure → honest "send the name" reply, never silence.
- "Asked the price, then went quiet": after a turn with buying signals (price / product / delivery / quantity / payment, English, Banglish and Bangla script) ONE gentle reminder is scheduled per conversation (`warm_followup`, +3h, no price in the text). Delivery reuses the follow-up processor gates (24h window, takeover, already ordered, blocked, channel switches); the processor now also cancels it if the customer replied after it was scheduled. (`src/lib/ai/price-reminder.ts`)
- Junk DMs: pure spam (non-link) and repeated abuse in a chat are stored for the owner and get no reply; the first rude message still gets the calm salesperson reply.

### Fixed
- Cron endpoints (`/api/followups/process`, `/api/websites/reindex-all`, booking reminders, takeover revert) only exported POST while Vercel Cron calls GET, so scheduled jobs answered 405 and never ran. A GET with `Authorization: Bearer $CRON_SECRET` now runs the job; `vercel.json` also schedules follow-up processing daily (Hobby limit — for timely reminders use Vercel Pro with `*/10 * * * *` or an external scheduler POSTing with the secret).
### Fixed
- "I'm not a robot" puzzle: only the first attempt worked. `/api/auth/human/*` shared the 5-requests/minute `auth` rate-limit bucket with sign-in (one login = 3 calls), so any retry got 429 ("Could not load the check" / "Not quite"). The puzzle now has its own 60/min bucket in `middleware.ts`, and the human-drag heuristics were relaxed for fast swipes and touch screens (min drag 150ms, 4 samples, tolerance 4.5%). Still single-use, HMAC-signed, Firestore-burned.
- Dashboard pages crashed ("This page hit a problem") as soon as the API started answering: list routes return the paginated envelope `{data, pagination}` but Conversations, Tickets, Admin (users/API keys), Automation, SLA, Canned responses, Webhooks, Knowledge (+test), Customers and Activity expected bare arrays / old shapes (`x.map is not a function`). New `src/lib/api-list.ts` (`asList`/`asPagination`) unwraps every shape tolerantly.
- First visit of a dashboard page returned an empty 5xx ("This page couldn't load") that worked on retry: cold start + Firestore reads exceeded the default function time limit. Dashboard layout now sets `maxDuration = 60`; new `(dashboard)/error.tsx` boundary (auto-retry once, then a Try-again card); Super Admin default-business lookup cached 60s so it adds no per-request latency.
- Inbox channel switch: shortened the AI-OFF banner ("AI is off on Website — you reply directly.") and stopped the OFF pill wrapping.
- Super Admin dashboard: with several businesses every API call returned 400 BUSINESS_REQUIRED, so Inbox, Conversations, Orders, Catalog, Bookings, Channels, Integrations, Team Performance, Tickets, Analytics etc. all showed "Could not load" and the AI ON/OFF switch failed. Without `?business=` a Super Admin now works inside the company's own (single internal) account; `?business=` still overrides; the company account is recognised by the `isInternalAccount` flag OR `company_identity/current.aiBusinessIds`; if none/several are flagged the oldest active business is used (previous release only trusted the flag, which was not set on the live data, so the error persisted).

### Added
- Facebook/Instagram comments: abusive, spam and "don't buy / scam / bad product" comments are hidden automatically from the page (Graph API hide) and get no reply; genuine questions and service complaints are never hidden. Every hide is stored with category + matched term (`hidden`, `moderation`). Settings: `commentModeration {enabled, hideDiscouraging}` (default on).
- Agent prompt: calm professional-salesperson handling of angry/rude/abusive customers on every channel; comment replies now follow salesperson rules (facts only, invite to inbox for orders).
- Dashboard voice dictation: `POST /api/voice/transcribe` + mic button on Knowledge content and onboarding paste box; Bengali/English language hint and business-name spelling hint for Whisper/Gemini.
- Company businesses can index each Ride Bangla site in one call: `POST /api/business/websites {companySite:"tools"}`.
- `submit_team_report` tool (company sites + AI portal only): defects, feedback and reviews from visitors go to a new `team_reports` collection (the Admin Panel's separate Reports section; the Admin Console must read it), never the ticket queue. Tenant turns cannot use it.
- Per-site AI identity for Ride Bangla's own websites (`src/lib/company-surfaces.ts`): on main/studio/tools/it/co and the app webs the agent answers only from that site's own knowledge, never another site's services; it states that Ride Bangla's own sites carry no hosting fee/limit (fees apply to subscribers), and names the CEO (Enamul Seddik, co.ridebangla.bd) as its creator. Resolved server-side from Origin host + company business.


### Fixed
- Profile: every admin (including the Super Admin with no business workspace) can set their own name and photo (`PUT /api/profile {adminName, adminPhoto}`); the header avatar shows it. Sidebar: "Knowledge" group renamed "Train your AI" (teach by text or voice, My websites deep-link `/settings?tab=websites`).
- Build: landing themes no longer download Space Grotesk / Playfair / Lora / Sora at build time (Turbopack `next/font/google` multi-entry failure broke every deploy); they use system font stacks, Inter stays. CSP unchanged.
- Human-check puzzle no longer fails with HTTP 503 ("Could not load the check") when `HUMAN_CHALLENGE_SECRET` is not set: the signing key is derived from `JWT_SECRET` (domain-separated); still fails closed if neither exists.
- Build: landing-theme Space Grotesk font is requested as a variable font (no weight list) — fixes Turbopack "next/font/google queries have exactly one entry"; support-mirror logger typing.
- WhatsApp/Messenger/Instagram webhooks answer each customer message exactly once (atomic provider-message-id claim) — provider retries no longer cause duplicate replies or duplicate orders.
- Onboarding "no website" path: landing-page publish is pre-ticked (owner can untick).

- Auth: `requireAuth` now authorizes cookie sessions against the admin's CURRENT role in the database instead of the role frozen in the JWT, so a demoted member loses permissions immediately rather than when the token expires.
- Auth: an API key can no longer pass a route that declares no permission. Session-only routes (wallet, onboarding, notifications, 2FA, billing) were reachable by any active key because the scope check was skipped when no permission was passed.
- Pricing page: the free-trial card promised "1,000 AI conversations" although no usage quota applies during the trial, and the FAQ said the agent pauses when the trial ends although a lapsed trial moves to the free tier (100 AI messages/month). Both now match what the code enforces.
- AI prompt: the knowledge section had no size limit, so a business with a large indexed website (up to 1,000 entries) could push every prompt past the model's context window. It now keeps entries in priority order within an 80,000-character budget and tells the model when entries were left out; it also no longer re-sorts the caller's array in place.
- Catalog: product search, message matching and price-band lookups scanned only the 30-60 most recently updated products, so older products were never found by the agent on larger catalogs. They now scan up to 500 (the Growth plan size).
- Orders: `take_order` prices catalog items (those with a productId) from the catalog instead of the model-supplied price, so a customer's chat can no longer set an order total.
- Website knowledge: re-indexing a website deleted its previous knowledge entries before the new ones were saved, so an empty scrape (blocked page, JS-only shell) or a failure part-way left the business with no knowledge from that site while the status still said "indexed". An empty result is now reported as failed and keeps the old entries; new entries are saved first and the superseded ones removed afterwards, with a rollback of the partial set on error.
- Widget: the "done" avatar clip uses the idle framing (full width, 17%) instead of the working-clip framing, which put the head top on the circular slot's edge and made the avatar zoom on idle -> done.

## [0.2.2] - 2026-04-08

### Added

- Role-Based Access Control (RBAC): 4 roles (admin/supervisor/agent/viewer), 40+ granular permissions, route auth helper
- AI Guardrails: confidence scoring, blocked topic detection, human approval triggers, sentiment analysis, intent detection, suggested replies
- Conversation Management Engine: 4 routing strategies, transfer, merge, snooze, SLA breach auto-escalation, macro execution
- Internationalization (i18n): 6 languages (EN, TR, DE, ES, AR, FR), RTL support, 100+ translation keys
- GDPR Compliance: PII detection/redaction, customer data export, data deletion/anonymization, retention policy enforcement
- Plugin System: hook-based event architecture, 11 built-in events, priority pipeline
- Custom Fields: 8 field types, validation, support for conversation/ticket/customer entities
- Live Chat Widget: embeddable JS widget for customer websites, configurable colors/position/greeting
- Campaign Manager: customer segmentation, proactive messaging, target audience matching
- Flow Builder: 7 node types, decision tree flows, variable interpolation, cycle validation
- 46 new tests (274 total across 25 files)

### Fixed

- Email IMAP listener crash on processEmail failure (now catches and logs)
- WhatsApp message handler crash on any processing error (now wrapped in try-catch)
- AI engine crash on OpenAI API error (now returns graceful fallback message)
- Phone speech handler crash on AI error (now returns user-friendly TwiML)
- Conversation satisfaction endpoint missing existence check (now returns 404)
- Conversation PUT accepting invalid status values (now enum validated)
- Conversation PUT accepting invalid satisfaction values (now integer 1-5 validated)
- Message creation using invalid default role "admin" (now defaults to "assistant")
- Message creation accepting any role string (now validated against enum)
- Webhook PUT accepting unvalidated body (now validates URL, method, known fields only)
- Webhook PUT/DELETE missing existence check (now returns 404)
- InternalNote orphaned on conversation deletion (now cascade deletes via FK)
- Admin role enum mismatch between validations and RBAC (now aligned: admin/supervisor/agent/viewer)
- Conversation channel accepting free-form string (now enum: whatsapp/email/phone/api/widget)

## [0.2.1] - 2026-04-07

### Added

- Cross-channel conversation continuity: automatic customer identity resolution across WhatsApp, Email, and Phone
- `customerId` foreign key on Conversation model linking conversations to unified Customer profiles
- Customer resolver module with phone number normalization and cross-field matching
- Unified customer timeline endpoint: `GET /api/customers/:id/conversations`
- Kubernetes Helm chart (`helm/ride-bangla-ai-agent/`) with deployment, service, ingress, HPA, PVC, secrets
- OpenAPI 3.0 specification served at `GET /api/openapi.json`
- Webhook delivery system with exponential retry (3 attempts) and HMAC-SHA256 signatures
- Webhook delivery log and manual retry endpoint: `/api/webhooks/:id/deliveries`
- Request ID tracking (`X-Request-Id` header) on every API response
- Rate limit headers on all API responses (`X-RateLimit-Limit`, `X-RateLimit-Remaining`, `X-RateLimit-Reset`)
- API version header (`X-API-Version: 2026-04-07`)
- CORS support via `CORS_ORIGIN` environment variable
- Standardized error response format: `{ error: { code, message, requestId } }`
- `AppError` class with factory methods (`notFound`, `badRequest`, `unauthorized`, `tooManyRequests`, `internal`)
- Graceful shutdown handler (SIGTERM/SIGINT with connection cleanup)
- Pagination helper module (`src/lib/pagination.ts`) shared across all endpoints
- Export endpoint now supports `customers` and `knowledge` types with date range filters and 50K record limit
- Database compound indexes for query performance
- 51 new tests (228 total across 21 files)

### Changed

- All 14 list endpoints now paginated (max 100 per page, default 20)
- Existing `/api/customers` and `/api/activity` pagination capped at 100
- Export endpoint limits records to prevent memory exhaustion
- Chat endpoint hardened with try/catch, input validation, and 10K character limit
- Dockerfile upgraded to multi-stage build with non-root user and HEALTHCHECK
- Docker Compose updated with app health check, resource limits, and production defaults
- Health check endpoint now reports OpenAI reachability, memory usage, and environment
- AI `get_customer_history` tool supports cross-channel lookup via `customerId`
- Conversation detail API includes linked customer data

### Removed

- Unused `socket.io` and `socket.io-client` dependencies

## [0.1.1] - 2026-04-06

### Security

- Remove hardcoded JWT secret fallback — `JWT_SECRET` env var now required
- Mask sensitive fields (API keys, passwords, tokens) in settings API responses
- Fix XSS vulnerability in email HTML generation
- Fix CRLF header injection in email subject lines
- Add security headers (X-Content-Type-Options, X-Frame-Options, X-XSS-Protection, Referrer-Policy, Permissions-Policy)
- Add rate limiting: 5 req/min on auth endpoints, 60 req/min on general API
- Add JWT structure validation in middleware
- Add webhook fetch timeout (10s AbortController)
- Add Zod input validation schemas for all API endpoints

### Added

- Vitest test suite: 177 tests across 15 files (unit, API, middleware, security)
- Structured logger (`src/lib/logger.ts`) with timestamps, levels, and JSON context
- Rate limiting module (`src/lib/rate-limit.ts`) with sliding window algorithm
- Security utilities (`src/lib/security.ts`) for HTML escaping, secret masking, CRLF sanitization
- Input validation schemas (`src/lib/validations.ts`) with Zod for all API endpoints

### Changed

- Replace 79 console.log/console.error calls across 37 files with structured logger
- Add test step to CI pipeline (GitHub Actions)
- Harden next.config.ts: disable X-Powered-By, enable React strict mode

## [0.1.0] - 2026-04-05

### Added

- Multi-channel support: WhatsApp (QR/API), Email (IMAP/SMTP), Phone (Twilio + ElevenLabs + Whisper)
- AI engine with OpenAI GPT integration and function calling
- 6 AI tools: ticket creation, team routing, internal email, customer history, webhooks, follow-ups
- 19-page admin dashboard with unified inbox
- Customer CRM with profiles, notes, tags, and cross-channel history
- Ticket system with priority levels, department assignment, and SLA tracking
- Knowledge base with categories, entries, priority levels, and test mode
- Automation rules engine: auto-route, auto-tag, auto-reply, keyword alerts
- Business hours configuration with weekly schedule and offline messages
- SLA rules with first response and resolution time targets
- Canned responses with keyboard shortcuts and usage tracking
- Analytics dashboard with line, bar, and donut charts (pure CSS/SVG)
- Activity audit log with entity filtering and pagination
- Admin user management with role-based access (admin, editor, viewer)
- API key generation and management
- Webhook management with test functionality
- Interactive API documentation with live request testing
- Customer satisfaction surveys (1-5 star rating)
- Dark mode with persistent theme preference
- Onboarding checklist for guided setup
- JWT authentication with setup wizard
- Docker Compose deployment
- CSV/JSON data export
- Health check endpoint
- GitHub Actions CI pipeline
