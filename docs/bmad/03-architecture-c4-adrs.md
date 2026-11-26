# BMAD — Architecture Deliverables: C4 Views, AWS Topology & ADRs

---

## 1. C4 Model — Level 1: System Context

```mermaid
flowchart LR
    Customer["Customer<br/>(Policyholder)"] -->|HTTPS / Browser| System["HealthDekho IMS<br/>(Insurance Management System)"]
    Admin["Operations Admin<br/>(Staff)"] -->|HTTPS / Browser| System
    System -->|Bedrock Converse API<br/>(IAM Role)| Bedrock["Amazon Bedrock<br/>(Claude Haiku 4.5)"]
    System -->|JDBC / TLS| RDS["PostgreSQL Database<br/>(Shared AWS RDS / H2 in dev)"]
    System -->|GetSecretValue<br/>(Startup Boot)| Secrets["AWS Secrets Manager<br/>(prod/capstone)"]
```

---

## 2. C4 Model — Level 2: Container View

```mermaid
flowchart TB
    User["User Browser<br/>(Customer / Admin)"]

    subgraph AWS["AWS Cloud (ap-south-1)"]
        CF["Amazon CloudFront<br/>(d3djeam6umo8kj.cloudfront.net)<br/>SPA Routing + /api/* Proxy"]
        S3["Amazon S3 Bucket<br/>Static React 18 SPA (dist/)"]

        subgraph EB["AWS Elastic Beanstalk (Corretto 21 / AL2023)"]
            Spring["Spring Boot 3.5.7 Backend<br/>Port 5000 (Procfile + .ebextensions)<br/>Stateless JWT + Spring Data JPA + Spring AI"]
        end

        RDS[("Shared Amazon RDS<br/>PostgreSQL")]
        SM["AWS Secrets Manager<br/>Secret: prod/capstone"]
        BR["Amazon Bedrock<br/>Claude Haiku 4.5"]
        CW["Amazon CloudWatch<br/>Logs (7-day retention)"]
    end

    User -->|HTTPS| CF
    CF -->|Static Assets| S3
    CF -->|/api/* HTTP| Spring
    Spring -->|Startup Env Load| SM
    Spring -->|Validate Schema & SQL| RDS
    Spring -->|Converse Chat / Tool Calls| BR
    Spring -->|StreamLogs| CW
```

---

## 3. C4 Model — Level 3: Backend Component View

```mermaid
flowchart LR
    subgraph Web["Controller & Security Layer"]
        JWT["JwtAuthenticationFilter<br/>+ SecurityConfig (Stateless RBAC)"]
        Controllers["REST Controllers<br/>Auth · Dashboard · Product<br/>Recommendation · Policy · Payment · Claim"]
        ExHandler["GlobalExceptionHandler<br/>(ApiErrorResponse)"]
    end

    subgraph Domain["Service & AI Layer"]
        Services["Business Services<br/>Auth · Product · Recommendation<br/>Policy · Payment · PolicySearch<br/>Claim · ClaimCompliance · CalcHelper"]
        AI["Spring AI Advisors<br/>SpringAiRecommendationAdvisor<br/>SpringAiClaimAssessmentAdvisor<br/>ClaimAssessmentTools (@Tool)"]
    end

    subgraph Data["Persistence & Config Layer"]
        Repos["Spring Data JPA Repositories<br/>+ Specifications"]
        Flyway["Flyway Migrations (dev/test)<br/>V1__init_schema · V2__seed_sample_data"]
        Secrets["SecretsManagerEnvironmentPostProcessor<br/>(prod profile boot)"]
    end

    JWT --> Controllers --> Services
    Controllers -.-> ExHandler
    Services --> AI
    Services --> Repos
    Repos --> Flyway
    Secrets -.-> Services
```

---

## 4. Architecture Decision Records (ADRs)

### ADR-001: Stateless JWT Authentication & Role-Based Access Control
- **Status**: Accepted
- **Context**: React SPA requires clean API authentication across Elastic Beanstalk and CloudFront without sticky server sessions.
- **Decision**: Use stateless JWT bearer tokens (`io.jsonwebtoken:jjwt` `0.12.6`) signed with HMAC-SHA (`JWT_SECRET`) and BCrypt password hashing (`SecurityConfig`), scoping customer queries to `AuthenticatedUser.customerId` and restricting privileged verification/decision endpoints with `@PreAuthorize("hasRole('ADMIN')")`.
- **Consequences**: Horizontally scalable, zero server session state; requires `AllViewer` origin request policy on CloudFront so `Authorization` headers reach the backend.

### ADR-002: Deterministic Financial & Temporal Engine (`BigDecimal` + `java.time`)
- **Status**: Accepted
- **Context**: Insurance pricing, installment schedules, 10% late penalties, entry-age bounds, and claim eligibility cannot tolerate floating-point rounding drift or LLM hallucination.
- **Decision**: Perform all monetary math with `BigDecimal` (`RoundingMode.HALF_UP`, `NUMERIC(19,2)`) and all date/age calculations with `java.time.LocalDate` and `Period.between`. Encapsulate rules in `PolicyService`, `PaymentService`, `PremiumCalculationHelper`, and `ClaimComplianceService`.
- **Consequences**: 100% deterministic, auditable, and unit-testable calculations; AI never mutates balances or overrides failed rules.

### ADR-003: Spring AI Bedrock Converse with Grounded Guardrails & Offline Fallback
- **Status**: Accepted
- **Context**: Both `FR-2` (Recommendations) and `FE-01` (Claim Assessment) require LLM capabilities that must remain reliable offline, in CI tests, and during external AI outages.
- **Decision**: Integrate `spring-ai-starter-model-bedrock-converse` (`global.anthropic.claude-haiku-4-5-20251001-v1:0`) with structured `.entity(...)` output. Filter recommendations strictly against database `productCode`s, expose read-only `@Tool` callbacks for claims, and fall back to deterministic scoring/summaries whenever `app.ai.mock-enabled=true` or an exception occurs.
- **Consequences**: Zero-key local/CI execution via `mock-ai` / `test` profiles and graceful degradation in production.

### ADR-004: Environment-Separated Schema Management (`dev`/`test` Flyway vs. `prod` Validate-Only)
- **Status**: Accepted
- **Context**: Production uses a shared AWS RDS PostgreSQL instance whose schema and seed data must never be modified by an application deployment.
- **Decision**: Enable Flyway (`V1__init_schema.sql`, `V2__seed_sample_data.sql`) in `dev` and `test` profiles (H2 PostgreSQL compatibility mode), and set `spring.flyway.enabled=false` + `spring.jpa.hibernate.ddl-auto=validate` in `application-prod.yml`, loading DB/JWT credentials at boot via `SecretsManagerEnvironmentPostProcessor` from `prod/capstone`.
- **Consequences**: Fast, reproducible integration tests locally and strict non-destructive schema validation in production.

### ADR-005: Immutable Record DTO Boundaries & Auditable AI Persistence
- **Status**: Accepted
- **Context**: Exposing JPA entities on REST controllers risks lazy-loading issues and accidental schema leakage.
- **Decision**: Use Java 21 `record` DTOs across all request/response contracts and persist AI inputs, model/prompt versions, and outputs in `ai_recommendation_request` / `ai_recommendation_item` (and `claim_assessment` for FE-01).
- **Consequences**: Clean API contracts, compile-time immutability, and full auditability of AI recommendations.
