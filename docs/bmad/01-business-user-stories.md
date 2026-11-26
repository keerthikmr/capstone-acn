# BMAD — Business Deliverables: User Stories, Acceptance Criteria & Traceability

> **Scope Alignment**: Covers **US-01 through US-07** (`FR-1` through `FR-5`) as the mandatory assessment scope. **FE-01** (*AI-Assisted Claim Assessment and Approval*) is implemented as an optional future-scope extension and clearly separated per submission template Slides 11, 18, and 19.

---

## 1. User Story & Constraint Traceability (`US-01` – `US-07`)

| ID | User Story | Key Constraints | UI / API | Test IDs | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **US-01** | Authenticate | Stateless JWT, BCrypt password hashing, role isolation (`CUSTOMER`, `ADMIN`), explicit invalid-credential feedback | `LoginPage.jsx`, `POST /api/auth/login`, `GET /api/auth/me` | `AUTH-01`, `AUTH-02` | Implemented & Tested |
| **US-02** | Dashboard | Authenticated customer's registered policies only; tabular view + empty-state guidance + payment/maturity timeline | `DashboardPage.jsx`, `GET /api/dashboard/policies`, `GET /api/dashboard/timeline` | `DASH-01`, `DASH-02`, `DASH-03` | Implemented & Tested |
| **US-03** | Discover products | Active catalog products only (`active = true`); exclude products already registered by customer; pre-populate registration | `DashboardPage.jsx`, `GET /api/products/available`, `GET /api/products/{productId}` | `DISC-01`, `DISC-02` | Implemented & Tested |
| **US-04** | AI recommendations | Java Time age calculation; non-future DOB; DB-grounded product filtering (no hallucinated codes/prices); persisted audit trail; safe deterministic fallback | `RecommendationsPage.jsx`, `POST /api/recommendations`, `GET /api/recommendations` | `AI-01`, `AI-02`, `AI-03` | Implemented & Tested |
| **US-05** | Register policy | Pre-populated customer/product fields; entry-age eligibility (`minEntryAge`–`maxEntryAge`); `BigDecimal` total & `LocalDate` maturity; `UNIQUE(customer_id, product_id)`; full installment schedule (`+1 month` grace) | `PolicyRegistrationPage.jsx`, `POST /api/policies`, `POST /api/policies/{policyNumber}/deregister` | `REG-01`, `REG-02`, `REG-03` | Implemented & Tested |
| **US-06** | Pay premiums | Multi-installment & partial payments; sequential installment order; duplicate/overpayment protection; atomic updates; 10% post-grace penalty; `FULLY_PAID` transition | `PremiumPaymentPage.jsx`, `GET /api/payments/policies/{policyNumber}`, `POST /api/payments` | `PAY-01`, `PAY-02`, `PAY-03` | Implemented & Tested |
| **US-07** | Search policies | Validated search criteria (rejects empty / DOB-only / future DOB); `CUSTOMER` scoped to own policies, `ADMIN` cross-customer; paginated 11-column summary | `PolicySearchPage.jsx`, `GET /api/policies/search` | `SEA-01`, `SEA-02` | Implemented & Tested |

---

## 2. Detailed User Stories & Acceptance Criteria

### US-01: Customer Authentication & Role-Scoped Access (`FR-1.A`)
- **As a** registered HealthDekho customer or operations administrator,
- **I want to** sign in securely with my email and password,
- **So that** I can access my personalized workspace while preventing unauthorized access to other customers' data.

**Acceptance Criteria:**
- **Given** invalid email or password, **When** `POST /api/auth/login` is called, **Then** the API returns `401 Unauthorized` with a clear error message and the UI displays an inline alert.
- **Given** valid credentials, **When** `POST /api/auth/login` succeeds, **Then** a signed JWT is returned (`200 OK`), stored in session context, and the user is redirected to `/dashboard`.
- **Given** an unauthenticated request to any protected `/api/**` endpoint, **Then** Spring Security returns `401 Unauthorized`.
- **Given** a `CUSTOMER` attempting `ADMIN`-only operations or another customer's policy/claim, **Then** the backend returns `403 Forbidden`.

### US-02: Personalized Customer Dashboard (`FR-1.B`)
- **As an** authenticated customer,
- **I want to** view all my registered policies and upcoming payment/maturity reminders,
- **So that** I can monitor coverage and stay compliant on due dates.

**Acceptance Criteria:**
- **Given** a signed-in customer with registered policies, **When** `/dashboard` loads, **Then** only policies owned by that `customerId` are shown with Policy Identifier, Name, Type, Start Date, Maturity Date, Frequency, Premium Amount, Term, Sum Insured, and Status.
- **Given** a customer with zero policies (e.g., `rohan.verma@example.com`), **Then** an informative empty state guides the user toward Available Products or AI Recommendations.
- **Given** installments that are past grace, in grace, or due within 30 days (or policies maturing within 45 days), **Then** `GET /api/dashboard/timeline` surfaces categorized action stages (`PAST_GRACE`, `IN_GRACE`, `UPCOMING_DUE`, `MATURITY_SOON`).

### US-03: Discover Available Insurance Products (`FR-1.C`)
- **As an** authenticated customer,
- **I want to** browse active insurance products I have not already registered for,
- **So that** I can initiate registration without encountering duplicate-policy conflicts.

**Acceptance Criteria:**
- **Given** active products in `insurance_product`, **When** `GET /api/products/available` runs, **Then** inactive products and products already in `customer_policy` for that customer are excluded.
- **Given** a listed product, **When** the customer clicks **Register**, **Then** the app navigates to `/register-policy?productId=<id>` with product and customer details pre-populated.

### US-04: AI-Powered Policy Recommendations (`FR-2.D`)
- **As an** authenticated customer,
- **I want to** receive explainable insurance recommendations tailored to my age, goals, preferred term, and policy type,
- **So that** I can pick a suitable plan backed by real database products.

**Acceptance Criteria:**
- **Given** an optional DOB override, **When** DOB is in the future, **Then** `POST /api/recommendations` rejects the request with `400 Bad Request`.
- **Given** valid inputs, **When** recommendations are generated, **Then** age is computed via `Period.between`, registered products and out-of-age-range products are filtered out before AI invocation, and any hallucinated product code returned by the LLM is stripped (`SpringAiRecommendationAdvisor`).
- **Given** `mock-ai` mode or a Bedrock outage/timeout, **Then** deterministic scoring (`TERM`/`HEALTH`/`SAVINGS`, term proximity, goal keywords) returns ranked eligible products without failing the workflow.
- **Given** generated results, **Then** the request and ranked items are persisted in `ai_recommendation_request` and `ai_recommendation_item`, and `selected_for_registration` updates to `TRUE` when registered.

### US-05: Deterministic Policy Registration & Schedule Creation (`FR-3`)
- **As an** authenticated customer,
- **I want to** register an eligible insurance product and receive a generated installment schedule,
- **So that** my coverage and billing schedule are accurately recorded.

**Acceptance Criteria:**
- **Given** a customer outside `[minEntryAge, maxEntryAge]`, **When** `POST /api/policies` is called, **Then** registration fails with `400 Bad Request`.
- **Given** a customer already registered for `productId`, **When** `POST /api/policies` is called, **Then** registration fails with `409 Conflict` (`uq_customer_policy_customer_product`).
- **Given** valid registration, **Then** `maturityDate = startDate.plusMonths(termMonths).minusDays(1)`, `totalPremiumPayable = premiumAmount * installmentCount` using `BigDecimal`, a unique `HDP-YYYY-XXXX` identifier is generated, and `premium_installment` rows (`+1 month` grace period) are persisted atomically.

### US-06: Premium Payment Management & Compliance (`FR-4`)
- **As a** customer or operations admin,
- **I want to** inspect installment schedules and pay one or multiple due installments (full or partial),
- **So that** policy balances and late penalties are calculated accurately.

**Acceptance Criteria:**
- **Given** a payment date after `gracePeriodEndDate` with no prior penalty recorded, **When** payment is submitted, **Then** a `10%` late penalty (`0.10 * unpaidPrincipal`, `HALF_UP`) is assessed and recorded in `premium_payment.penalty_amount`.
- **Given** an attempt to pay a later installment before an earlier unpaid installment, **Then** `POST /api/payments` rejects the request (`400 Bad Request`).
- **Given** a payment exceeding `effectiveOutstanding` or targeting an already `PAID` installment or `CANCELLED` policy, **Then** `POST /api/payments` rejects with `400 Bad Request`.
- **Given** all installments reach `PAID` and total balance is `0.00`, **Then** `customer_policy.status` transitions atomically to `FULLY_PAID`.

### US-07: Multi-Criteria Policy Search (`FR-5`)
- **As a** customer or operations admin,
- **I want to** search policies by Policy Identifier, Customer Name, or Policy Identifier + Date of Birth,
- **So that** I can audit payment status and remaining balances with pagination.

**Acceptance Criteria:**
- **Given** empty criteria, DOB-only criteria, or a future DOB, **When** `GET /api/policies/search` is called, **Then** it fails with `400 Bad Request`.
- **Given** a `CUSTOMER` token, **Then** results are restricted to `user.customerId` regardless of name query; **Given** an `ADMIN` token, **Then** search spans all customers.

---

## 3. Optional / Future-Scope Capability (`FE-01`)

- **FE-01 — AI-Assisted Claim Assessment and Approval** *(Marked Future/Optional in Template Slides 11, 18, 19)*:
  - Implemented behind `/api/claims/**` and `ClaimsPage.jsx` with Spring AI `@Tool` callbacks (`ClaimAssessmentTools`), deterministic compliance gates (`ClaimComplianceService`), document verification, and `ADMIN`-only controlled approval (`APPROVED`, `REJECTED`, `PENDING_DOCUMENTS`, `PENDING_REVIEW`).
  - Covered by tests `FE1-01` through `FE1-04`.
