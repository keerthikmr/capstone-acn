# BMAD — Delivery Deliverables, Traceability, Backlog & Operational Runbook

---

## 1. Automated Verification & Coverage Baseline

- **CI Pipeline**: [.github/workflows/ci.yml](file:///home/headhit/Documents/repos/capstone-acn/.github/workflows/ci.yml) runs backend integration/unit tests + JaCoCo report (`./mvnw test`) and frontend Vitest suite + Vite production build (`npm test && npm run build`).
- **Backend Coverage Report**: Generated via `jacoco-maven-plugin` (`0.8.12`) at `backend/target/site/jacoco/index.html` and `backend/target/site/jacoco/jacoco.xml`.
- **Test Case IDs Traceability**:
  - `AUTH-01`, `AUTH-02` — Authentication, invalid credentials, unauthenticated `401`, customer vs. admin role scoping
  - `DASH-01`, `DASH-02`, `DASH-03` — Customer policy dashboard, timeline stages (`PAST_GRACE`, `IN_GRACE`, `UPCOMING_DUE`, `MATURITY_SOON`), empty admin scope
  - `DISC-01`, `DISC-02` — Active catalog filtering excluding registered products, product lookup & `404`
  - `AI-01`, `AI-02`, `AI-03` — DOB validation, persisted recommendations, hallucinated product filtering, Bedrock exception deterministic fallback
  - `REG-01`, `REG-02`, `REG-03` — Duplicate prevention (`409`), entry-age bounds, schedule generation, deregistration (`DELETED` vs `CANCELLED`, `403`/`404`/`400`)
  - `PAY-01`, `PAY-02`, `PAY-03` — Full/partial payment, duplicate paid guard, 10% post-grace penalty, overpayment guard, sequential installment enforcement, `FULLY_PAID` transition
  - `SEA-01`, `SEA-02` — Empty/DOB-only/future-DOB validation, name/policy/DOB search, customer isolation vs. admin cross-customer search
  - `FE1-01` – `FE1-04` *(Optional Future Scope)* — Claim compliance gates, Spring AI `@Tool` calling, outage fallback, document verification & admin decisioning

---

## 2. Release Artifacts & Configuration

| Artifact | Path | Purpose |
| :--- | :--- | :--- |
| Backend Fat JAR | `backend/target/healthdekho-ims-1.0.0.jar` | Java 21 Spring Boot executable JAR |
| Elastic Beanstalk Bundle | `backend/target/healthdekho-eb-bundle.zip` | Contains JAR, `Procfile`, and `.ebextensions/01-healthdekho.config` |
| Frontend Static Bundle | `frontend/dist/` | Vite production SPA bundle for Amazon S3 + CloudFront |
| Flyway Migrations | `backend/src/main/resources/db/migration/` | `V1__init_schema.sql`, `V2__seed_sample_data.sql` |

---

## 3. Known Limitations & Improvement Backlog (Slide 18 Alignment)

| Priority | Item | Impact | Planned Improvement | Target |
| :--- | :--- | :--- | :--- | :--- |
| **Future** | `FE-01` AI-assisted claim assessment & approval | Excluded from current core scoring (`FR-1`–`FR-5`); implemented optionally | Keep clearly marked optional in submission; integrate external document OCR/S3 upload if promoted to active scope | Backlog / Next Release |
| **P2** | Frontend Vitest line/branch coverage report & E2E Playwright suite | Backend has full JaCoCo + MockMvc integration coverage; frontend currently has 7 component/flow smoke tests | Add `@vitest/coverage-v8` + Playwright happy/negative UI suite in CI | Sprint +1 |
| **P2** | Secret & default-password hardening | `backend/.ebextensions/01-healthdekho.config` includes demo `INSURANCE_ADMIN_PASSWORD` property | Move `INSURANCE_ADMIN_PASSWORD` into AWS Secrets Manager (`prod/capstone`) and rotate demo credentials before production launch | Pre-Prod Hardening |
| **P3** | Local Docker Compose PostgreSQL profile | Local `dev` defaults to in-memory H2 PostgreSQL mode | Add `docker-compose.yml` for one-command local PostgreSQL 16 verification | Backlog |

---

## 4. Operational Runbook

### 4.1 Local Development & Verification
1. **Backend (Zero-Config Offline Mode)**:
   ```bash
   cd backend
   SPRING_PROFILES_ACTIVE=dev,mock-ai ./mvnw spring-boot:run
   ```
2. **Frontend**:
   ```bash
   cd frontend
   npm install && npm run dev
   ```
3. **Full Test & Coverage Verification**:
   ```bash
   cd backend && ./mvnw test        # Generates target/site/jacoco/index.html
   cd frontend && npm test && npm run build
   ```

### 4.2 AWS Production Deployment (`ap-south-1`, Profile `prod`)
> **Critical Safety Rule**: In `prod`, `spring.flyway.enabled=false` and `spring.jpa.hibernate.ddl-auto=validate`. The shared RDS schema and data are never modified on boot.

1. **Build EB Bundle**:
   ```bash
   cd backend && ./mvnw clean test package
   rm -rf target/eb-staging && mkdir -p target/eb-staging
   cp target/healthdekho-ims-1.0.0.jar Procfile target/eb-staging/
   cp -r .ebextensions target/eb-staging/
   (cd target/eb-staging && zip -r ../healthdekho-eb-bundle.zip .)
   ```
2. **Elastic Beanstalk Environment**:
   - Platform: Java Corretto 21 on Amazon Linux 2023; upload `healthdekho-eb-bundle.zip`.
   - Attach EC2 Instance Profile with `secretsmanager:GetSecretValue` (`prod/capstone`) and `bedrock:InvokeModel` (`global.anthropic.claude-haiku-4-5-20251001-v1:0`).
   - Attach the VPC, public/NAT subnets, and Security Group permitted on RDS TCP port `5432`.
   - Confirm environment properties (`SPRING_PROFILES_ACTIVE=prod`, `AWS_REGION=ap-south-1`, `SECRET_NAME=prod/capstone`, `CORS_ALLOWED_ORIGINS`).
3. **Frontend S3 + CloudFront**:
   - Build with `VITE_API_BASE_URL=/api npm run build` (when using CloudFront `/api/*` behavior with `CachingDisabled` + `AllViewer`) and upload `frontend/dist/` to S3.
   - Configure custom error responses `403` and `404` -> `/index.html` (`200`) and invalidate `/*`.

### 4.3 Health Checks & Incident Triage
- **Health Endpoint**: `GET /actuator/health` -> expects `{"status":"UP"}`.
- **CloudWatch Logs**: `StreamLogs: true`, 7-day retention (`web.stdout.log` in EB).
- **Common Failure Modes**:
  - *Startup failure on Secrets Manager*: Verify `AWS_REGION=ap-south-1` and IAM `secretsmanager:GetSecretValue` on `prod/capstone`.
  - *DB timeout*: Verify EB Security Group is authorized in RDS inbound rules on port `5432`.
  - *AI fallback triggered*: Check Bedrock model access in `ap-south-1` and `bedrock:InvokeModel` permission; deterministic fallback keeps recommendations/assessments operational.
- **Secret Hygiene Checklist (Slide 19)**:
  - Never commit `.env` (`.gitignore` excludes it), API keys, JDBC passwords, or bearer tokens.
  - Mask `JWT_SECRET`, RDS credentials, AWS account IDs, and bearer tokens in all submission screenshots.
