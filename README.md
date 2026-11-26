# HealthDekho — Insurance Management System (IMS)

HealthDekho IMS is a full-stack enterprise insurance administration and customer self-service platform. It centralizes customer policy management, eligible product discovery, Spring AI-assisted policy recommendations, deterministic policy registration, installment-based premium collection with late-penalty enforcement, and multi-criteria policy search.

---

## Architecture & Technology Stack

HealthDekho follows a layered enterprise architecture (`Controller` → `Service` → `Repository` → `Entity / DTO` + `AI Integration`) with strict DTO boundaries (no JPA entities exposed on REST endpoints), declarative transaction management, bean validation, and deterministic financial/date logic (`BigDecimal` and `java.time`).

| Layer | Technology |
| --- | --- |
| **Backend** | Java 21, Spring Boot 3.5.7, Spring Web, Spring Security (Stateless JWT + BCrypt), Spring Data JPA, Bean Validation |
| **Database & Migrations** | PostgreSQL (`prod`, Flyway disabled + `ddl-auto=validate`) / H2 in PostgreSQL compatibility mode (`dev` & `test` via Flyway `V1__init_schema.sql`, `V2__seed_sample_data.sql`) |
| **AI Integration** | Spring AI `1.1.8` (`spring-ai-starter-model-bedrock-converse`, AWS Bedrock Claude Haiku 4.5) with deterministic offline fallback (`mock-ai`) |
| **Frontend** | React 18 (functional components & hooks), React Router v6, Axios (JWT interceptors & centralized error extraction), Vite, Vitest |
| **Cloud & CI/CD** | AWS Elastic Beanstalk (Corretto 21), S3 + CloudFront, AWS Secrets Manager (`prod/capstone`), GitHub Actions CI + JaCoCo |

---

## Implemented Capabilities (`FR-1` – `FR-5`)

### FR-1: Customer Authentication, Dashboard & Product Discovery
- **Stateless JWT Authentication**: BCrypt-hashed customer and admin authentication (`/api/auth/login`, `/api/auth/me`) with role-scoped access (`CUSTOMER`, `ADMIN`), protected routes, and explicit error feedback on invalid credentials.
- **Personalized Customer Dashboard**: Displays all registered policies for the authenticated customer (`Policy Identifier`, `Policy Name`, `Policy Type`, `Policy Term`, `Start Date`, `Maturity Date`, `Premium Frequency`, `Premium Amount`, `Sum Insured`, and `Policy Status`), total coverage summary, and an empty-state guide when no policies exist.
- **Available Insurance Product Catalog**: Retrieves active products excluding any product the customer has already registered for, with one-click **Register** navigation that pre-populates the registration workflow.

### FR-2: AI-Powered Insurance Policy Recommendations
- **Preference-Driven Advisory**: Accepts optional **Date of Birth**, **Insurance Goals & Priorities**, **Preferred Policy Term**, and **Preferred Insurance Type** (`TERM`, `HEALTH`, `SAVINGS`), computing customer age via `java.time` and rejecting future dates.
- **Database-Grounded AI Guardrails**: Integrates Spring AI with an active, unregistered product catalog retrieved from the database and strictly filters AI outputs against database product codes so non-existent plans or altered pricing can never be returned.
- **Auditability & Offline Fallback**: Persists every recommendation interaction and ranked item (`ai_recommendation_request`, `ai_recommendation_item`), marks items selected for registration, and supports deterministic rule-based scoring via the `mock-ai` profile when no external LLM key is configured.

### FR-3: Insurance Policy Registration & Installment Scheduling
- **Pre-Populated Registration Workflow**: Automatically fills customer profile details (`Customer Name`, `Date of Birth`, `Contact Information`) and selected product terms (`Policy Type`, `Policy Name`, `Policy Term`, `Premium Payment Frequency`, `Premium Amount`, `Sum Insured`), defaults `Policy Start Date` to today, and computes `Policy Maturity Date` and `Total Premium Payable` using `BigDecimal`.
- **Business Rule Enforcement**: Validates mandatory fields, non-future DOB, product entry-age eligibility (`min_entry_age` – `max_entry_age`), positive financial/term invariants, and unique `(customer_id, product_id)` duplicate-registration rules.
- **Automated Schedule Creation**: Generates unique `HDP-YYYY-XXXX` policy identifiers and persists the full installment schedule (`MONTHLY`, `QUARTERLY`, `HALF_YEARLY`, `YEARLY`) with a 1-month grace period per installment.

### FR-4: Premium Payment Management & Compliance
- **Policy Schedule Lookup**: Searches by `Policy Identifier` to display policy overview metrics (`Start Date`, `Maturity Date`, `Total Premium Payable`, `Total Premium Paid`, `Total Remaining Amount`) and the sequential installment table (`YearMonth` billing period, `Due Date`, `Grace End Date`, `Status`: `PAID`, `PARTIALLY_PAID`, `PENDING`, `OVERDUE`).
- **Multi-Installment, Partial & Late-Penalty Processing**: Supports paying one or multiple eligible installments, partial payments, real-time 10% post-grace-period late penalty preview and assessment, duplicate/overpayment guards, immutable transaction references (`TXN-HD-XXXXXX`), and automatic transition to `FULLY_PAID` once all installments and balances are settled.

### FR-5: Customer Insurance Policy Search
- **Multi-Criteria Paginated Search**: Searches policies via Spring Data JPA `Specification` and `Collectors.groupingBy` aggregation using **Policy Identifier**, **Customer Name**, or **Policy Identifier + Date of Birth**.
- **Validation, Role Scoping & Reporting**: Rejects empty or DOB-only queries, scopes results to the signed-in customer (while `ADMIN` searches across all customers), displays an 11-column summary table (`Total Premium Payable`, `Payment Status`, `Total Premium Paid`, `Remaining Premium`, etc.) with pagination controls, and renders a clear empty state when no records match.

---

## Database Design

Flyway migrations manage the normalized schema (`NUMERIC(19,2)` for currency, `DATE` for business dates, `TIMESTAMP WITH TIME ZONE` for audit timestamps):

- `customer` — Authenticated customer and operations admin accounts (`email` unique, `date_of_birth <= CURRENT_DATE`).
- `insurance_product` — Master catalog of active insurance plans, pricing, frequency, and entry-age bounds.
- `customer_policy` — Registered policies linked to `customer` and `insurance_product` with `UNIQUE(customer_id, product_id)`.
- `premium_installment` — Scheduled installment obligations, grace deadlines, accrued penalties, and paid amounts.
- `premium_payment` — Immutable payment ledger (`transaction_reference` unique) linked to installments.
- `ai_recommendation_request` & `ai_recommendation_item` — Auditable AI advisory prompt inputs, model/prompt metadata, rationale, suitability, and registration conversion flag.

---

## REST API Overview

| Domain | Method & Path | Purpose |
| --- | --- | --- |
| Auth | `POST /api/auth/login`, `GET /api/auth/me` | Authenticate user and retrieve current profile |
| Dashboard & Products | `GET /api/dashboard/policies`, `GET /api/products/available`, `GET /api/products/{productId}` | View customer policies and eligible unregistered products |
| AI Recommendations | `POST /api/recommendations`, `GET /api/recommendations` | Generate and retrieve persisted policy recommendations |
| Policy Registration | `POST /api/policies` | Register an eligible policy and generate installment schedule |
| Premium Payments | `GET /api/payments/policies/{policyNumber}`, `POST /api/payments` | Inspect installment schedule/history and process payments |
| Policy Search | `GET /api/policies/search` | Paginated search by `policyNumber`, `customerName`, `dateOfBirth` |
| Operations | `GET /actuator/health` | Service health check |

---

## Optional / Future-Scope Capability (`FE-1`)

### FE-1: AI-Assisted Claim Assessment and Approval *(Optional / Future-Scope Implementation)*
Per the capstone specification and submission template, `FE-1` belongs to the future-enhancement scope (`FR-1`–`FR-5` are core). It is implemented optionally behind `/api/claims/**` and `ClaimsPage.jsx` while preserving strict deterministic approval authority:
- **Claim Registration**: React claim submission form capturing Claim Identifier (`CLM-YYYY-XXXX`), Policy/Customer references, Claim Date, Claim Amount, Claim Description, and Supporting Document availability/verification status.
- **AI Tool-Calling Assessment**: Spring AI `@Tool` callbacks (`ClaimAssessmentTools`) read policy validity and premium payment history from the database to summarize claim readiness.
- **Deterministic Approval Gates**: `ClaimComplianceService` enforces policy validity on claim date, full payment of due premiums with zero overdue/outstanding balances, and verified supporting documents—ensuring AI summaries or AI outages never override rule failures or auto-approve a claim (`APPROVED`, `REJECTED`, `PENDING_DOCUMENTS`, `PENDING_REVIEW`).

---

## BMAD Deliverables & Architecture Documentation

- **Business (User Stories & Traceability)**: [docs/bmad/01-business-user-stories.md](docs/bmad/01-business-user-stories.md)
- **Model (ER Diagram, API & AI Schemas)**: [docs/bmad/02-domain-data-ai-model.md](docs/bmad/02-domain-data-ai-model.md)
- **Architecture (C4 Views, AWS Topology & ADRs)**: [docs/bmad/03-architecture-c4-adrs.md](docs/bmad/03-architecture-c4-adrs.md)
- **Delivery & Operational Runbook**: [docs/bmad/04-delivery-and-runbook.md](docs/bmad/04-delivery-and-runbook.md)
- **AWS Deployment Walkthrough**: [dev-notes/aws-deployment-walkthrough.pdf](dev-notes/aws-deployment-walkthrough.pdf)

---

## Getting Started

### Prerequisites
- **Java 21+** (Maven Wrapper `./mvnw` included)
- **Node.js 18+ & npm**
- **PostgreSQL 15+** *(optional — `dev` profile runs with embedded H2 in PostgreSQL compatibility mode by default)*

### 1. Backend (Spring Boot)
Configuration defaults are defined in `backend/src/main/resources/application.yml` and `.env.example`.

```bash
cd backend

# Zero-config local mode (embedded H2 in PostgreSQL mode + deterministic AI fallback):
SPRING_PROFILES_ACTIVE=dev,mock-ai ./mvnw spring-boot:run

# Live AWS Bedrock Spring AI mode (requires AWS credentials & Bedrock access in ap-south-1):
AWS_REGION=ap-south-1 SPRING_PROFILES_ACTIVE=dev ./mvnw spring-boot:run

# PostgreSQL production-style configuration (AWS Elastic Beanstalk uses prod profile + Secrets Manager):
DB_URL=jdbc:postgresql://localhost:5432/healthdekho \
DB_USERNAME=postgres \
DB_PASSWORD=postgres \
JWT_SECRET=your-256-bit-secret \
AWS_REGION=ap-south-1 \
./mvnw spring-boot:run
```

Backend API runs on `http://localhost:8080`.

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and connects to `http://localhost:8080/api` (configurable via `VITE_API_BASE_URL`).

### 3. Automated Tests, Coverage & Build
```bash
# Backend integration & AI guardrail tests + JaCoCo coverage report (target/site/jacoco/index.html)
cd backend && ./mvnw test

# Frontend Vitest suite and production bundle
cd frontend && npm test && npm run build
```

---

## Seeded Demo Accounts
Default password for all seeded accounts: `Password@123`

| Email | Role | Notes |
| --- | --- | --- |
| `aarav.sharma@example.com` | `CUSTOMER` | Owns `HDP-2026-0001` (`ACTIVE`, partial & pending installments) |
| `meera.iyer@example.com` | `CUSTOMER` | Owns `HDP-2026-0002` (`FULLY_PAID`) |
| `rohan.verma@example.com` | `CUSTOMER` | No pre-registered policies (ideal for onboarding & empty-state flows) |
| `ops.admin@healthdekho.com` | `ADMIN` | Cross-customer policy search and payment management access |
