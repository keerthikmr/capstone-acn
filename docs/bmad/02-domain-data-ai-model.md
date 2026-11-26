# BMAD — Model Deliverables: Domain, ER Diagram, API & AI Schemas

---

## 1. Entity-Relationship (ER) Diagram

> **Scope Note (Slide 11 Alignment)**: The **7 core current-scope tables** (`customer`, `insurance_product`, `customer_policy`, `premium_installment`, `premium_payment`, `ai_recommendation_request`, `ai_recommendation_item`) implement `FR-1` through `FR-5`. The **3 claim tables** (`insurance_claim`, `claim_assessment`, `claim_decision`) belong to optional future-scope `FE-01`.

```mermaid
erDiagram
    CUSTOMER {
        BIGINT customer_id PK
        VARCHAR email UK "NOT NULL"
        VARCHAR password_hash "NOT NULL (BCrypt)"
        VARCHAR full_name "NOT NULL"
        DATE date_of_birth "CHECK <= CURRENT_DATE"
        VARCHAR phone "NOT NULL"
        VARCHAR status "DEFAULT ACTIVE"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    INSURANCE_PRODUCT {
        BIGINT product_id PK
        VARCHAR product_code UK "NOT NULL"
        VARCHAR policy_name "NOT NULL"
        VARCHAR policy_type "TERM | HEALTH | SAVINGS"
        INTEGER term_months "CHECK > 0"
        VARCHAR premium_frequency "MONTHLY | QUARTERLY | HALF_YEARLY | YEARLY"
        NUMERIC premium_amount "NUMERIC(19,2) > 0"
        NUMERIC sum_insured "NUMERIC(19,2) > 0"
        INTEGER min_entry_age "CHECK >= 0"
        INTEGER max_entry_age "CHECK >= min_entry_age"
        BOOLEAN active "DEFAULT TRUE"
    }

    CUSTOMER_POLICY {
        BIGINT policy_id PK
        VARCHAR policy_number UK "HDP-YYYY-XXXX"
        BIGINT customer_id FK
        BIGINT product_id FK
        DATE start_date
        DATE maturity_date "CHECK >= start_date"
        VARCHAR premium_frequency
        NUMERIC premium_amount "NUMERIC(19,2) > 0"
        NUMERIC sum_insured "NUMERIC(19,2) > 0"
        NUMERIC total_premium_payable "NUMERIC(19,2) > 0"
        VARCHAR status "ACTIVE | FULLY_PAID | LAPSED | CANCELLED"
        TIMESTAMPTZ created_at
    }

    PREMIUM_INSTALLMENT {
        BIGINT installment_id PK
        BIGINT policy_id FK
        INTEGER installment_number "CHECK > 0"
        DATE due_date
        DATE grace_period_end_date "CHECK >= due_date"
        NUMERIC scheduled_amount "NUMERIC(19,2) > 0"
        NUMERIC paid_amount "NUMERIC(19,2) DEFAULT 0.00"
        VARCHAR payment_status "PENDING | PARTIALLY_PAID | PAID | OVERDUE"
    }

    PREMIUM_PAYMENT {
        BIGINT payment_id PK
        BIGINT installment_id FK
        VARCHAR transaction_reference UK "TXN-HD-XXXXXX"
        DATE payment_date
        NUMERIC amount_paid "NUMERIC(19,2) > 0"
        NUMERIC penalty_amount "NUMERIC(19,2) DEFAULT 0.00"
        VARCHAR payment_method "UPI | CARD | NET_BANKING"
        TIMESTAMPTZ created_at
    }

    AI_RECOMMENDATION_REQUEST {
        BIGINT recommendation_request_id PK
        BIGINT customer_id FK
        TEXT insurance_goals
        VARCHAR preferred_term
        VARCHAR preferred_policy_type
        INTEGER calculated_age "CHECK >= 0"
        VARCHAR model_name
        VARCHAR model_version
        VARCHAR prompt_version
        TIMESTAMPTZ requested_at
    }

    AI_RECOMMENDATION_ITEM {
        BIGINT recommendation_item_id PK
        BIGINT recommendation_request_id FK
        BIGINT product_id FK
        INTEGER rank_order "CHECK > 0"
        TEXT recommendation_reason
        VARCHAR suitability "HIGH | MEDIUM | LOW"
        BOOLEAN selected_for_registration "DEFAULT FALSE"
    }

    CUSTOMER ||--o{ CUSTOMER_POLICY : "registers (UQ customer+product)"
    INSURANCE_PRODUCT ||--o{ CUSTOMER_POLICY : "instantiates"
    CUSTOMER_POLICY ||--o{ PREMIUM_INSTALLMENT : "schedules (CASCADE)"
    PREMIUM_INSTALLMENT ||--o{ PREMIUM_PAYMENT : "settles"
    CUSTOMER ||--o{ AI_RECOMMENDATION_REQUEST : "requests"
    AI_RECOMMENDATION_REQUEST ||--o{ AI_RECOMMENDATION_ITEM : "contains (CASCADE)"
    INSURANCE_PRODUCT ||--o{ AI_RECOMMENDATION_ITEM : "grounded in"
```

### Optional Future-Scope ER Extension (`FE-01`)

```mermaid
erDiagram
    CUSTOMER_POLICY ||--o{ INSURANCE_CLAIM : "covers"
    CUSTOMER ||--o{ INSURANCE_CLAIM : "files"
    INSURANCE_CLAIM ||--o{ CLAIM_ASSESSMENT : "evaluated by (CASCADE)"
    INSURANCE_CLAIM ||--o{ CLAIM_DECISION : "adjudicated by (CASCADE)"

    INSURANCE_CLAIM {
        BIGINT claim_id PK
        VARCHAR claim_number UK "CLM-YYYY-XXXX"
        BIGINT policy_id FK
        BIGINT customer_id FK
        DATE claim_date
        NUMERIC claim_amount "NUMERIC(19,2) > 0"
        TEXT description
        VARCHAR document_status "AVAILABLE | NOT_AVAILABLE | VERIFIED"
        VARCHAR claim_status "PENDING_REVIEW | PENDING_DOCUMENTS | APPROVED | REJECTED"
        TIMESTAMPTZ submitted_at
    }

    CLAIM_ASSESSMENT {
        BIGINT assessment_id PK
        BIGINT claim_id FK
        VARCHAR premium_compliance "COMPLIANT | NON_COMPLIANT"
        BOOLEAN payment_default
        VARCHAR policy_validity "VALID | INVALID"
        BOOLEAN document_verified
        TEXT ai_summary
        VARCHAR model_name
        VARCHAR model_version
        TIMESTAMPTZ assessed_at
    }

    CLAIM_DECISION {
        BIGINT decision_id PK
        BIGINT claim_id FK
        VARCHAR final_status "APPROVED | REJECTED | PENDING_DOCUMENTS | PENDING_REVIEW"
        TEXT decision_reasons
        VARCHAR processing_user_id "OPS-USER-*"
        TIMESTAMPTZ decision_timestamp
    }
```

### Schema Constraints & Indexes Summary (`V1__init_schema.sql`)
- **Primary / Foreign Keys**: `BIGINT GENERATED BY DEFAULT AS IDENTITY` across all tables; FK cascades on child schedules/items/assessments/decisions.
- **Unique Constraints**: `customer.email`, `insurance_product.product_code`, `customer_policy.policy_number`, `uq_customer_policy_customer_product (customer_id, product_id)`, `uq_policy_installment_number (policy_id, installment_number)`, `premium_payment.transaction_reference`, `uq_ai_rec_item_req_product (recommendation_request_id, product_id)`, `insurance_claim.claim_number`.
- **Check Constraints**: `chk_customer_dob`, `chk_policy_dates`, `chk_installment_grace`, `chk_installment_paid_range (paid_amount <= ROUND(scheduled_amount * 1.10, 2))`, positive currency/term checks.
- **Indexes**: `idx_customer_status`, `idx_insurance_product_active`, `idx_customer_policy_customer_id`, `idx_customer_policy_status`, `idx_premium_installment_policy_id`, `idx_premium_payment_inst_date`, `idx_ai_rec_req_customer_date`, plus FE-1 claim indexes.

---

## 2. REST API & DTO Contract Summary (Java 21 `record`s)

All REST endpoints communicate strictly through immutable Java `record` DTOs (no JPA entities exposed):

| Domain | Endpoint | Request DTO | Response DTO | Auth / Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Auth** | `POST /api/auth/login` | `LoginRequest(email, password)` | `LoginResponse(token, tokenType, expiresInMs, user)` | Public; BCrypt verified |
| **Auth** | `GET /api/auth/me` | — | `CustomerProfileDto` | Authenticated JWT |
| **Dashboard** | `GET /api/dashboard/policies` | — | `List<CustomerPolicySummaryDto>` | Customer-scoped |
| **Dashboard** | `GET /api/dashboard/timeline` | — | `DashboardTimelineDto` | Stages: `PAST_GRACE`, `IN_GRACE`, `UPCOMING_DUE`, `MATURITY_SOON` |
| **Catalog** | `GET /api/products/available` | — | `List<InsuranceProductDto>` | Active & unregistered only |
| **Catalog** | `GET /api/products/{productId}` | — | `InsuranceProductDto` | `404` if missing/inactive |
| **AI Advisor** | `POST /api/recommendations` | `RecommendationRequestDto(dateOfBirth, insuranceGoals, preferredTerm, preferredPolicyType)` | `RecommendationResponseDto` | `201 Created`; persisted audit |
| **AI Advisor** | `GET /api/recommendations` | — | `List<RecommendationResponseDto>` | Customer history |
| **Policies** | `POST /api/policies` | `PolicyRegistrationRequest(productId, startDate, recommendationItemId)` | `PolicyRegistrationResponse` | `201 Created` / `409` duplicate |
| **Policies** | `POST /api/policies/{policyNumber}/deregister` | — | `PolicyDeregistrationResponse` | Deletes unpaid; cancels paid |
| **Payments** | `GET /api/payments/policies/{policyNumber}` | — | `PolicyPaymentDetailsDto` | Owner or `ADMIN` |
| **Payments** | `POST /api/payments` | `PremiumPaymentRequest(policyNumber, paymentMethod, paymentDate, payments[])` | `PremiumPaymentResultDto` | Atomic TX + 10% late penalty |
| **Search** | `GET /api/policies/search` | Query: `customerName`, `policyNumber`, `dateOfBirth`, `page`, `size` | `PagedResponse<PolicySearchResultDto>` | Role-scoped JPA Specification |
| **Claims (FE-1)** | `POST /api/claims`, `GET /api/claims`, `GET /api/claims/{claimNumber}`, `POST /api/claims/{claimNumber}/assess`, `PATCH /api/claims/{claimNumber}/documents`, `POST /api/claims/{claimNumber}/decision` | `ClaimRegistrationRequest`, `DocumentVerificationRequest`, `ClaimDecisionRequest` | `ClaimDetailDto` / `PagedResponse<ClaimSummaryDto>` | Verify & Decide restricted to `@PreAuthorize("hasRole('ADMIN')")` |

---

## 3. AI Structured Output & Tool-Calling Schemas

1. **Recommendation Output Schema** ([AiRecommendationOutput.java](file:///home/headhit/Documents/repos/capstone-acn/backend/src/main/java/com/healthdekho/ims/ai/AiRecommendationOutput.java)):
   ```json
   {
     "recommendations": [
       {
         "productCode": "HD-HEALTH-001",
         "suitability": "HIGH | MEDIUM | LOW",
         "reason": "Concise rationale grounded in customer age, goals, and product terms"
       }
     ]
   }
   ```
   - **Guardrail**: `SpringAiRecommendationAdvisor` maps returned `productCode` values against the pre-filtered database catalog (`byCode`) and discards any hallucinated or duplicate codes; on failure or `mock-ai`, deterministic scoring runs.

2. **Claim Assessment Output Schema (FE-1)** ([AiClaimAssessmentOutput.java](file:///home/headhit/Documents/repos/capstone-acn/backend/src/main/java/com/healthdekho/ims/ai/AiClaimAssessmentOutput.java)):
   ```json
   {
     "summary": "Operational risk summary grounded in tool outputs",
     "riskLevel": "LOW | MEDIUM | HIGH",
     "keyObservations": ["Fact 1", "Fact 2"]
   }
   ```
   - **Read-Only Spring AI `@Tool` Callbacks** ([ClaimAssessmentTools.java](file:///home/headhit/Documents/repos/capstone-acn/backend/src/main/java/com/healthdekho/ims/ai/ClaimAssessmentTools.java)):
     - `getPolicyDetails(policyNumber)` -> `PolicyToolSnapshot`
     - `getPremiumPaymentHistory(policyNumber, claimDateIso)` -> `PaymentComplianceToolSnapshot`
     - `getDocumentStatus(claimNumber)` -> `DocumentToolSnapshot`
   - **Guardrail**: `ClaimComplianceService` computes binding eligibility independently; AI outages fall back safely and never auto-approve.
