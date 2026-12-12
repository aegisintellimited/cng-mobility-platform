# CNG Vehicle Conversion Financing & Workshop Orchestration Platform

A self-hosted, VPS-ready platform for **bank-agnostic CNG vehicle conversion financing** for Nigerian e-hailing drivers (Bolt / inDrive), enforcing a strict **72-hour conversion & escrow workflow**, automated Monday collections, and SON/NADDC workshop governance.

---

## Architecture & Tech Stack

- **Frontend / PWA:** Next.js 15 (App Router, TypeScript), Tailwind CSS v4, installable Driver Mobile PWA (`public/manifest.json`, `public/sw.js`).
- **Backend & RBAC:** Next.js API Routes with Zod validation and HMAC-signed JWT HttpOnly cookies (`DRIVER`, `WORKSHOP`, `FIELD_OPS`, `SUPER_ADMIN`).
- **Database & Queue:** PostgreSQL 16 + Prisma ORM, Redis 7 + BullMQ (`src/worker/index.ts`) for Monday weekly debits, 24h/72h SLA checks, and quarterly workshop audit alerts.
- **Reverse Proxy:** Caddy 2 with automatic Let's Encrypt HTTPS/SSL (`Caddyfile`).
- **Sandbox & Live Adapters (`src/lib/adapters/`):**
  - `dojah.ts` — BVN/NIN/Driver's License & FRSC Vehicle Ownership name-match
  - `mono.ts` — 6-month Open Banking inflow scan for Bolt/inDrive payouts
  - `paystack.ts` — Deposit payment, NIBSS e-Mandate / Card Tokenization, weekly Monday debits
  - `gps.ts` — GPS Tracker initial ping, heartbeat, and Remote Engine Immobilizer
  - `notifications.ts` — Termii SMS + Resend Email

---

## Quick Start (Ubuntu VPS Deployment)

### 1. Prerequisites
- Ubuntu 22.04 / 24.04 LTS VPS with Docker Engine & Docker Compose v2
- Domain A-record pointed to your VPS IP (e.g., `cng.yourdomain.com`)

### 2. Configure Environment
```bash
cp .env.example .env
# Edit .env with your DOMAIN, POSTGRES_PASSWORD, JWT_SECRET, and API keys
```
Set `ADAPTER_MODE=sandbox` for local/staging end-to-end testing, or `ADAPTER_MODE=live` for production API calls.

### 3. Build & Start Stack
```bash
docker compose up -d --build
```

### 4. Push Schema & Seed Database
```bash
docker compose exec web npx prisma db push
docker compose exec web npx tsx prisma/seed.ts
```

### 5. Demo Accounts (Seeded)
All demo accounts use password `CngDemo2026!`:
- **Driver PWA (`/driver`):** `driver@cng.ng`
- **Workshop Partner (`/workshop`):** `workshop@cng.ng`
- **Field Ops / Aburo (`/admin`):** `fieldops@cng.ng` (restricted RBAC: cannot release escrow, edit settings, or blacklist)
- **Super Admin / Treasury (`/admin`):** `admin@cng.ng`

---

## State Machine (72-Hour Conversion & Escrow)

1. `APPLIED` → `KYC_VERIFIED` (Dojah BVN/NIN/FRSC + Mono 6-month inflow scan)
2. `APPROVED_ESCROW_LOCKED` (≤24h): E-sign Hire-Purchase/Murabaha + Paystack mandate + deposit → ring-fenced escrow locked → auto-assigns nearest 4.2★+ workshop.
3. `IN_CONVERSION` → `AWAITING_DRIVER_CONFIRMATION` (24h–72h): Workshop must pass Verification Gate (geo-tagged pre/post photos, VIN match, SON/NADDC OEM whitelist serials with duplicate rejection, live GPS ping).
4. `DUAL_CONFIRMED` → `ACTIVE_REPAYMENT`: Driver enters Pickup OTP + live GPS heartbeat verified → Escrow releases payout → Weekly Monday schedule & CNG Priority QR Pass issued.
5. `ARREARS` / `IMMOBILIZED`: BullMQ Monday debit failures trigger arrears tracking; 14+ days past due enables Super Admin GPS Remote Engine Immobilizer.
6. `COMPLETED`: All installments cleared → generates digital **Lien Release & Title Handover Certificate**.

---

## Webhook Endpoints

- **Paystack Webhook:** `https://cng.yourdomain.com/api/webhooks/paystack` (verifies `x-paystack-signature` HMAC-SHA512 in `live` mode)
- **GPS Telematics Webhook:** `https://cng.yourdomain.com/api/webhooks/gps`
