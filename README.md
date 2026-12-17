# Meridian Bank — Advanced Digital Banking Management System

A full-stack, role-based Digital Banking Management System built with **Next.js 14 (App Router)**, **TypeScript**, **Tailwind CSS**, **Redux Toolkit & RTK Query**, **Recharts**, **NestJS**, **TypeORM**, and **PostgreSQL**.

---

## Project Overview

Meridian Bank simulates a real-world digital banking environment with strict server-side authorization, atomic financial transactions, multi-account management, loan workflows, deposit/withdrawal approvals, and real-time analytics dashboards for **Admin**, **Bank Staff**, and **Customer** roles.

---

## Application Features

- **Role-Based Dashboards & Analytics:**
  - **Admin & Bank Staff:** Total customers, total accounts, total bank balance, total deposits, total withdrawals, total transactions, pending loans, monthly transaction volume bar chart, and account distribution pie chart (powered by Recharts & live PostgreSQL aggregations).
  - **Customer:** Multi-account switcher, balance overview, cashflow chart, recent transactions, and quick actions.
- **Fund Transfers:**
  - Atomic transfers between own accounts or to other customers within the bank.
  - Server-side validation of balance, minimum balance, account status (`ACTIVE` vs `FROZEN`), daily transfer limit, single transaction limit, and transaction PIN.
- **Deposit & Withdrawal Requests:**
  - Customers submit deposit or withdrawal requests with amount and description.
  - Staff/Admin approve or reject requests with atomic balance updates and self-approval prevention.
- **Loan Management System:**
  - Customers apply for loans (`PERSONAL`, `HOME`, `AUTO`, `EDUCATION`, `BUSINESS`), track status (`PENDING`, `UNDER_REVIEW`, `APPROVED`, `REJECTED`, `ACTIVE`, `COMPLETED`), view monthly repayment schedules, and pay installments atomically.
  - Bank Staff review applications, add internal notes, and forward to Admin.
  - Admin approves (atomically disburses funds via `LOAN_DISBURSEMENT` transaction and generates repayment schedule) or rejects applications.
- **Transaction History & Filtering:**
  - Search by transaction ID/reference, filter by type and date, pagination, and detailed transaction view.

---

## User Roles & Permissions

| Role | Capabilities |
|---|---|
| **Admin** | View bank-wide analytics, manage customers & accounts, approve/reject/disburse loans, approve/reject deposit & withdrawal requests, view all transactions. |
| **Bank Staff** | View analytics, review & forward loan applications with internal notes (cannot approve own loans), approve/reject deposit & withdrawal requests, view transactions. |
| **Customer** | Manage own accounts, transfer funds, submit deposit/withdrawal requests, apply for loans & repay installments, view own transaction history. |

---

## Redux Toolkit Architecture

Global state is organized into feature-based slices under `frontend/src/store/slices/`:
- `authSlice.ts` — In-memory JWT access token, authenticated user profile, and initialization state.
- `accountSlice.ts` — Currently selected customer bank account ID.
- `loanSlice.ts` — Selected loan ID and loan status filter state.
- `uiSlice.ts` — Sidebar open/close state and UI preferences.

---

## RTK Query Implementation

API data fetching, caching, and automatic cache invalidation are handled by RTK Query under `frontend/src/store/api/`:
- `baseApi.ts` — Shared `fetchBaseQuery` with `Authorization: Bearer` header injection and single-flight `/auth/refresh` retry on `401`.
- `authApi.ts` — Login, logout, and session refresh.
- `accountsApi.ts` — Customer accounts and balances.
- `transactionsApi.ts` — Transfers, transaction history, and cashflow summary.
- `loansApi.ts` — Loan applications, staff review, admin approve/reject, and repayments.
- `requestsApi.ts` — Deposit & withdrawal requests and approvals.
- `analyticsApi.ts` — Admin/Staff overview metrics and chart data.

---

## Authentication Strategy

- **Access Token:** Short-lived JWT (`15m`), stored **in memory** (Redux `authSlice`), never in `localStorage`.
- **Refresh Token:** Long-lived JWT (`7d`), stored in an **httpOnly cookie** scoped to `/api/auth`; its SHA-256 hash is persisted in PostgreSQL.
- **Token Rotation:** Every `/auth/refresh` issues a new refresh token and invalidates the previous one.
- **Server-Side Guards:** Global `JwtAuthGuard` and `RolesGuard` (`@Roles()`) enforce authentication and role permissions on every API route.

---

## Transaction Processing Logic

All financial mutations (fund transfers, loan disbursements, loan repayments, deposit/withdrawal approvals) execute inside a **PostgreSQL database transaction** (`DataSource.transaction`) with **pessimistic write locks (`FOR UPDATE`)**:
1. Verify transaction PIN (for transfers) and account ownership.
2. Lock involved account row(s) in deterministic order to prevent deadlocks.
3. Validate account status (`ACTIVE`), sufficient balance, minimum balance, and transfer limits using exact integer-cent arithmetic.
4. Update account balances and insert an immutable `Transaction` ledger record (with `idempotencyKey` to prevent duplicate submissions).
5. Any validation failure rolls back the entire transaction.

---

## Database Structure

Core TypeORM entities (`backend/src/`):
- `User` (`users`) — `id`, `fullName`, `email`, `passwordHash`, `pinHash`, `role`, `status`, `refreshTokenHash`
- `Account` (`accounts`) — `id`, `accountNumber`, `type`, `status`, `balance`, `dailyTransferLimit`, `maxSingleTransaction`, `minimumBalance`, `ownerId`
- `Transaction` (`transactions`) — `id`, `reference`, `type`, `status`, `amount`, `fee`, `description`, `senderAccountId`, `receiverAccountId`, `senderBalanceAfter`, `receiverBalanceAfter`, `idempotencyKey`, `createdAt`
- `Loan` (`loans`) — `id`, `userId`, `accountId`, `loanType`, `requestedAmountCents`, `approvedAmountCents`, `interestRateBps`, `durationMonths`, `monthlyIncomeCents`, `employmentStatus`, `description`, `status`, `staffNotes`, `remainingBalanceCents`, `disbursedAt`
- `LoanRepayment` (`loan_repayments`) — `id`, `loanId`, `installmentNumber`, `dueDate`, `amountCents`, `paidAmountCents`, `status`, `paidAt`, `transactionId`
- `BalanceRequest` (`balance_requests`) — `id`, `userId`, `accountId`, `type`, `amountCents`, `description`, `status`, `reviewedById`, `reviewNote`, `transactionId`

---

## Security Implementation

- Server-side balance, limit, and ownership validation (frontend values are never trusted).
- Bcrypt hashing for passwords and transaction PINs.
- Pessimistic row locking (`FOR UPDATE`) and idempotency keys for financial operations.
- Self-approval prevention on loan reviews and deposit/withdrawal requests.
- Blocked/inactive users rejected on every authenticated request.

---

## Environment Variables

### Backend (`backend/.env`)
```env
PORT=4000
DATABASE_URL=postgres://bank:bank@localhost:5432/bank
DATABASE_SSL=false
JWT_ACCESS_SECRET=change-me-access
JWT_REFRESH_SECRET=change-me-refresh
ACCESS_TTL=15m
REFRESH_TTL=7d
FRONTEND_URL=http://localhost:3000
COOKIE_SECURE=false
```

### Frontend (`frontend/.env.local`)
```env
NEXT_PUBLIC_API_URL=http://localhost:4000/api
```

---

## Local Setup Instructions

```bash
# 1. Start PostgreSQL (or use a hosted PostgreSQL like Neon)
docker compose up -d

# 2. Backend setup
cd backend
cp .env.example .env
npm install
npm run seed
npm run start:dev        # http://localhost:4000/api

# 3. Frontend setup (in a new terminal)
cd ../frontend
cp .env.local.example .env.local
npm install
npm run dev              # http://localhost:3000
```

---

## Deployment Instructions

- **Backend (Render / Railway / Fly.io):**
  - Set `DATABASE_URL` to your hosted PostgreSQL (e.g., Neon), `DATABASE_SSL=true`, `COOKIE_SECURE=true`, and `FRONTEND_URL=<your-vercel-url>`.
  - Build command: `npm install && npm run build`
  - Start command: `npm run start:prod`
- **Frontend (Vercel):**
  - Set `NEXT_PUBLIC_API_URL=<your-backend-url>/api`.
  - Deploy `frontend/` as a Next.js project.

---

## Demo Credentials

*(Password for all accounts: `Password@123` | Transaction PIN: `1234`)*

| Role | Email |
|---|---|
| **Admin** | `admin@bank.demo` |
| **Bank Staff** | `staff@bank.demo` |
| **Customer (2 accounts)** | `customer@bank.demo` |
| **Customer (transfer recipient)** | `nusrat@bank.demo` |
