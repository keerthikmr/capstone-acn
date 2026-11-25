# HealthDekho - Insurance Management System (IMS)

Enterprise full-stack Insurance Management System built with **Java 21**, **Spring Boot 3.5.7**, **Spring Security (JWT)**, **Spring Data JPA**, **PostgreSQL + Flyway**, **Spring AI**, and **React (Vite + Axios)**.

## Implemented Scope (FR-1 through FR-5)
- **FR-1**: Customer authentication (`/api/auth/login`, `/api/auth/me`), personalized customer policy dashboard (`/api/dashboard/policies`), and available insurance product discovery excluding already-registered policies (`/api/products/available`).
- **FR-2**: Spring AI policy recommendations (`/api/recommendations`) with Java Time age calculation, database-only product enforcement, audit persistence (`ai_recommendation_request`, `ai_recommendation_item`), and deterministic fallback profile (`mock-ai`).
- **FR-3**: Policy registration (`/api/policies`) with entry-age validation, duplicate registration prevention, maturity date & `BigDecimal` total premium calculation, and automatic installment schedule creation.
- **FR-4**: Premium payment management (`/api/payments/policies/{policyNumber}`, `/api/payments`) supporting multi-installment and partial payments, `YearMonth` billing periods, 10% post-grace-period late penalty, duplicate/overpayment guards, and automatic `FULLY_PAID` status transition.
- **FR-5**: Paginated customer insurance policy search (`/api/policies/search`) by policy identifier, customer name, or policy identifier + date of birth.

*(Future enhancement `FE-1: AI-Assisted Claim Assessment and Approval` is intentionally excluded per specification.)*

## Seeded Demo Accounts
Default password for all seeded accounts: `Password@123`

- `aarav.sharma@example.com` (`CUSTOMER`)
- `meera.iyer@example.com` (`CUSTOMER`)
- `rohan.verma@example.com` (`CUSTOMER`)
- `ops.admin@healthdekho.com` (`ADMIN` — can search and manage payments across all customers)

## Running Locally

### 1. Backend (Spring Boot)
By default, the `dev` profile runs with an embedded H2 database in PostgreSQL compatibility mode (seeded via Flyway), so no external database setup is required. To use PostgreSQL instead, export `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` from `.env.example`.

```bash
cd backend
# Offline / mock AI mode (no OpenAI API key required):
SPRING_PROFILES_ACTIVE=dev,mock-ai ./mvnw spring-boot:run

# Live OpenAI-compatible Spring AI mode:
OPENAI_API_KEY=your-key SPRING_PROFILES_ACTIVE=dev ./mvnw spring-boot:run
```

Run automated tests (uses Flyway + H2 in PostgreSQL compatibility mode):

```bash
cd backend
./mvnw test
```

### 2. Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` and connects to `http://localhost:8080/api` (configurable via `VITE_API_BASE_URL`).
