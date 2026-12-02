# HealthDekho IMS — Scratch Build & AWS Deployment Instructions

This guide walks through cloning the repository on a **brand-new machine**, verifying local builds/tests, packaging both the backend (**AWS Elastic Beanstalk**) and frontend (**Amazon S3 + CloudFront**) bundles from scratch, and configuring **AWS Secrets Manager (`prod/capstone`)**, **RDS PostgreSQL**, and **Amazon Bedrock**.

---

## 1. Prerequisites on the New Machine

Install the following tools before starting:

* **Git** (`git --version`)
* **Java 21 (JDK 21)** (`java -version`) — Maven Wrapper (`./mvnw` on macOS/Linux, `.\mvnw.cmd` on Windows) is included in `backend/`
* **Node.js 20 LTS (18+) & npm** (`node -v && npm -v`)
* **ZIP utility**:
  * macOS / Linux: `zip` CLI (`zip -v`)
  * Windows: PowerShell `Compress-Archive` (built-in) or `zip` via Git Bash
* **AWS Console / IAM access** in region **`ap-south-1`** (Asia Pacific Mumbai)
* *(Optional, only if running live Bedrock locally before deploying)* AWS credentials in `~/.aws/credentials` (macOS/Linux) or `%USERPROFILE%\.aws\credentials` (Windows) with Bedrock access in `ap-south-1`

---

## 2. Clone & Verify Locally (Optional Pre-Deploy Check)

```bash
git clone <YOUR_REPO_URL>
cd capstone-acn
git checkout deploy-version
```

If you want to smoke-test the app locally before building the AWS bundle:

* **Backend (`dev` profile — H2 + live Bedrock via `~/.aws/credentials` / `%USERPROFILE%\.aws\credentials`)**:
  ```bash
  cd backend
  ./mvnw spring-boot:run          # Windows PowerShell: .\mvnw.cmd spring-boot:run
  ```
* **Backend offline mode (H2 + deterministic AI fallback without AWS credentials)**:
  ```bash
  # macOS / Linux
  SPRING_PROFILES_ACTIVE=dev,mock-ai ./mvnw spring-boot:run
  ```
  ```powershell
  # Windows PowerShell
  $env:SPRING_PROFILES_ACTIVE="dev,mock-ai"; .\mvnw.cmd spring-boot:run
  ```
* **Frontend dev server**:
  ```bash
  cd frontend
  npm ci
  npm run dev
  ```

---

## 3. Build & Bundle the Backend (Elastic Beanstalk)

> **Production Database Safety Rule**: When `SPRING_PROFILES_ACTIVE=prod` is active ([`application-prod.yml`](backend/src/main/resources/application-prod.yml)), Flyway is disabled (`spring.flyway.enabled=false`) and Hibernate uses `ddl-auto=validate`. Your shared RDS schema and existing data are never modified on boot.

### 3.1 Review `.ebextensions` & `Procfile` Before Bundling
[`backend/.ebextensions/01-healthdekho.config`](backend/.ebextensions/01-healthdekho.config) pre-populates these Elastic Beanstalk environment properties:
* `SPRING_PROFILES_ACTIVE`: `prod`
* `AWS_REGION`: `ap-south-1`
* `SECRET_NAME`: `prod/capstone`
* `BEDROCK_CONVERSE_MODEL`: `global.anthropic.claude-haiku-4-5-20251001-v1:0`
* `INSURANCE_ADMIN_PASSWORD`: `admin` *(override in EB Console or AWS Secrets Manager for production hardening)*
* `CORS_ALLOWED_ORIGINS`: `http://d3djeam6umo8kj.cloudfront.net/` *(update in EB Console if your CloudFront or custom domain differs; `SecurityConfig` automatically expands `http://*.cloudfront.net` to allow `https://` too)*

[`backend/Procfile`](backend/Procfile) starts the JAR:
```text
web: java -jar healthdekho-ims-1.0.0.jar
```
*(Do **not** set `SERVER_PORT` to `8080` in EB; Elastic Beanstalk sets `PORT=5000` for Nginx, and `application-prod.yml` binds `server.port=${SERVER_PORT:${PORT:5000}}`.)*

> **Important**: Never hardcode AWS keys, Bedrock API keys, database passwords, or JWT secrets into `.ebextensions` or commit them to Git. Keep them in AWS Secrets Manager (`prod/capstone`) or Elastic Beanstalk Environment properties.

### 3.2 Run Tests, Build the JAR, and Create the EB ZIP Bundle

**macOS / Linux (bash):**
```bash
cd backend
./mvnw clean test package

rm -rf target/eb-staging && mkdir -p target/eb-staging
cp target/healthdekho-ims-1.0.0.jar Procfile target/eb-staging/
cp -r .ebextensions target/eb-staging/
(cd target/eb-staging && zip -r ../healthdekho-eb-bundle.zip .)
cd ..
```

**Windows (PowerShell):**
```powershell
cd backend
.\mvnw.cmd clean test package

if (Test-Path target\eb-staging) { Remove-Item -Recurse -Force target\eb-staging }
if (Test-Path target\healthdekho-eb-bundle.zip) { Remove-Item -Force target\healthdekho-eb-bundle.zip }
New-Item -ItemType Directory -Path target\eb-staging | Out-Null
Copy-Item target\healthdekho-ims-1.0.0.jar, Procfile target\eb-staging\
Copy-Item -Recurse .ebextensions target\eb-staging\
Compress-Archive -Path target\eb-staging\* -DestinationPath target\healthdekho-eb-bundle.zip
cd ..
```

Verify **`backend/target/healthdekho-eb-bundle.zip`** has `healthdekho-ims-1.0.0.jar`, `Procfile`, and `.ebextensions/` directly at the **root** of the ZIP (not nested inside `backend/` or `eb-staging/`).

---

## 4. AWS Prerequisites (Secrets Manager, RDS, IAM)

Before creating/updating the Elastic Beanstalk environment, verify the following in **AWS Console (`ap-south-1`)**:

1. **AWS Secrets Manager (`prod/capstone`)**:
   [`SecretsManagerEnvironmentPostProcessor`](backend/src/main/java/com/healthdekho/ims/config/SecretsManagerEnvironmentPostProcessor.java) loads `prod/capstone` at boot when `prod` is active. Your secret JSON is supported out of the box with either naming style:
   * **Datasource**:
     * `SPRING_DATASOURCE_URL` *(or `DB_URL`, or RDS `host` + `port` + `dbname`)* — must start with `jdbc:postgresql://<rds-endpoint>:5432/<db-name>` (append `?sslmode=require` if RDS enforces SSL)
     * `SPRING_DATASOURCE_USERNAME` *(or `DB_USERNAME` / `username`)*
     * `SPRING_DATASOURCE_PASSWORD` *(or `DB_PASSWORD` / `password`)*
   * **Bedrock IAM credentials (optional — if not using EC2 IAM Role for Bedrock)**:
     * `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` *(or `SPRING_AI_BEDROCK_AWS_ACCESS_KEY` / `SPRING_AI_BEDROCK_AWS_SECRET_KEY`)* — automatically scoped strictly to `spring.ai.bedrock.aws.*` so Secrets Manager still uses the EC2 IAM Role
   * **Optional security overrides**:
     * `JWT_SECRET` *(recommended 32+ char secret; otherwise uses the fallback in `application.yml`)*
     * `ADMIN_PASSWORD` *(overrides `INSURANCE_ADMIN_PASSWORD: admin` from `.ebextensions`)*
2. **RDS PostgreSQL Schema**:
   * All 7 tables (`customers`, `insurance_products`, `customer_policies`, `premium_installments`, `premium_payments`, `policy_recommendations`, `insurance_claims`) must already match [`V1__init_schema.sql`](backend/src/main/resources/db/migration/V1__init_schema.sql).
   * Ensure `insurance_products` has active rows and `customers` contains the customer emails used to sign in.
3. **Amazon Bedrock Model Access (`ap-south-1`)**:
   * Enable **Anthropic Claude Haiku 4.5** in the Bedrock Console (`ap-south-1`) and complete any first-time Anthropic use-case form if prompted.

---

## 5. Deploy & Configure Backend on AWS Elastic Beanstalk

1. Open **AWS Console → Elastic Beanstalk** and confirm the region is **`ap-south-1`** (Mumbai).
2. Click **Create application** (or select your existing application → **Create new environment**).
3. Choose **Web server environment** and enter an environment name (e.g., `healthdekho-prod`).
4. **Platform**:
   * **Platform**: `Java`
   * **Platform branch**: `Corretto 21 running on 64bit Amazon Linux 2023`
5. **Application code**:
   * Select **Upload your code → Local file** and upload **`backend/target/healthdekho-eb-bundle.zip`**.
6. **Presets**:
   * Choose **Single instance (free tier eligible)** *(recommended; policy/claim/payment number generation assumes a single JVM unless backed by DB sequences)*.
7. **Service access & IAM Role**:
   * **Service role**: Select your Elastic Beanstalk service role (e.g., `aws-elasticbeanstalk-service-role`).
   * **EC2 instance profile**: Select an EC2 instance role that has:
     * `secretsmanager:GetSecretValue` on your `prod/capstone` secret ARN in `ap-south-1` (**required at boot**).
     * *(If using IAM Role auth for Bedrock — see Section 6)* `bedrock:InvokeModel` and `bedrock:InvokeModelWithResponseStream`.
8. **Networking & Existing RDS Database**:
   * **VPC**: Select the **same VPC** as your shared RDS PostgreSQL instance.
   * **Instance settings → Public IP address**: Check **Activated** (required for outbound access to Secrets Manager and Bedrock unless private subnets route through a NAT Gateway or VPC Interface Endpoints).
   * **Instance subnets**: Select public subnets in that VPC (if Public IP is activated).
   * **Database**: Leave **disabled / unchecked**. Do **not** create a new EB RDS database.
9. **Instance traffic and scaling**:
   * **EC2 security groups**: Select the Security Group permitted by your RDS instance's inbound rule on TCP port **`5432`**.
   * *(If using a Load Balancer)* Set the health check path to **`/actuator/health`** (root `/` returns `401 Unauthorized`).
10. **Updates, monitoring, and logging → Environment properties**:
    Confirm the properties pre-populated from `.ebextensions/01-healthdekho.config`:

    | Property | Value | Purpose |
    | :--- | :--- | :--- |
    | `SPRING_PROFILES_ACTIVE` | `prod` | Enables `application-prod.yml` (Flyway off, `ddl-auto=validate`, live Bedrock) |
    | `AWS_REGION` | `ap-south-1` | Region for Secrets Manager and Bedrock |
    | `SECRET_NAME` | `prod/capstone` | AWS Secrets Manager secret holding RDS & optional Bedrock/JWT config |
    | `BEDROCK_CONVERSE_MODEL` | `global.anthropic.claude-haiku-4-5-20251001-v1:0` | Bedrock Converse model ID |
    | `CORS_ALLOWED_ORIGINS` | `https://<your-cloudfront-domain>` | Allowed frontend origin(s), comma-separated |
    | `INSURANCE_ADMIN_PASSWORD` | `<your-admin-password>` | Login verification password (defaults to `admin` in `.ebextensions`) |

11. Review and click **Submit**. Wait 3–5 minutes for environment health to turn **OK (Green)**.

---

## 6. Amazon Bedrock Authentication Options on Elastic Beanstalk

The AI Policy Advisor (`POST /api/recommendations`) and Claim Assessment Advisor use Spring AI's `spring-ai-starter-model-bedrock-converse` (`global.anthropic.claude-haiku-4-5-20251001-v1:0`, `temperature: 0.2`, `max-tokens: 1024`). **No code changes are needed** for any of these authentication options:

### Option A: Keys Already Stored Inside `prod/capstone` Secrets Manager
If `prod/capstone` already contains `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`:
* `SecretsManagerEnvironmentPostProcessor` automatically maps them to `spring.ai.bedrock.aws.access-key` and `spring.ai.bedrock.aws.secret-key`.
* Ensure that IAM identity has `bedrock:InvokeModel` and `bedrock:InvokeModelWithResponseStream` on **both** the global inference profile and foundation model ARNs (see policy in Option B below), and is not blocked by cross-region SCPs.
* The EC2 instance profile still handles `secretsmanager:GetSecretValue` to read `prod/capstone`.

### Option B: EC2 Instance Profile IAM Role (No Keys in Secret or EB)
If `prod/capstone` does **not** contain AWS keys and your EC2 instance role permits Bedrock:
```json
{
  "Effect": "Allow",
  "Action": [
    "bedrock:InvokeModel",
    "bedrock:InvokeModelWithResponseStream"
  ],
  "Resource": [
    "arn:aws:bedrock:*:<YOUR_ACCOUNT_ID>:inference-profile/global.anthropic.claude-haiku-4-5-20251001-v1:0",
    "arn:aws:bedrock:*::foundation-model/anthropic.claude-haiku-4-5-20251001-v1:0"
  ]
}
```

### Option C: Bedrock API Key (`AWS_BEARER_TOKEN_BEDROCK`) or EB-Scoped Keys
In **Elastic Beanstalk → Configuration → Updates, monitoring, and logging → Environment properties**, set either:
* **Single Bedrock API key**: `AWS_BEARER_TOKEN_BEDROCK` = `<your-bedrock-api-key>`
* **Or Bedrock-scoped IAM keys**: `SPRING_AI_BEDROCK_AWS_ACCESS_KEY` + `SPRING_AI_BEDROCK_AWS_SECRET_KEY` *(+ `SPRING_AI_BEDROCK_AWS_SESSION_TOKEN` if STS)*

*(Avoid setting global `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` directly in EB Environment properties unless that key also has `secretsmanager:GetSecretValue` on `prod/capstone`.)*

### Special Case: EC2 Instance Profile Also Lacks Secrets Manager Access
Bypass Secrets Manager completely via EB **Environment properties**:
* `APP_AWS_SECRETS_ENABLED` = `false`
* `DB_URL` = `jdbc:postgresql://<rds-endpoint>:5432/<db-name>`
* `DB_USERNAME` = `<db-username>`
* `DB_PASSWORD` = `<db-password>`
* `JWT_SECRET` = `<your-256-bit-jwt-secret>`

---

## 7. Build & Deploy the Frontend (Amazon S3 + CloudFront)

Choose **Option A** if you can configure CloudFront behaviors (recommended so HTTPS works without mixed-content errors), or **Option B** if CloudFront only serves S3 over HTTP.

### Option A: CloudFront Proxies `/api/*` to Elastic Beanstalk (Recommended)
1. Install dependencies, run tests, and build with a relative `/api` base URL:
   ```bash
   # macOS / Linux
   cd frontend
   npm ci
   npm test
   VITE_API_BASE_URL=/api npm run build
   ```
   ```powershell
   # Windows PowerShell
   cd frontend
   npm ci
   npm test
   $env:VITE_API_BASE_URL="/api"; npm run build
   ```
2. Upload the **contents** of `frontend/dist/` (`index.html` and `assets/`) to the root of your S3 bucket linked to CloudFront.
3. In **CloudFront → Your Distribution → Origins → Create origin**:
   * **Origin domain**: `<your-eb-env>.ap-south-1.elasticbeanstalk.com`
   * **Protocol**: `HTTP only` (Port `80`)
4. In **Behaviors → Create behavior**:
   * **Path pattern**: `/api/*`
   * **Origin**: Your Elastic Beanstalk origin
   * **Allowed HTTP methods**: `GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE`
   * **Cache policy**: `CachingDisabled`
   * **Origin request policy**: `AllViewer` *(forwards the `Authorization` JWT header)*
5. In **Error pages → Create custom error response** (for SPA client-side routing):
   * HTTP error code `403` → Response page path `/index.html`, HTTP Response code `200`
   * HTTP error code `404` → Response page path `/index.html`, HTTP Response code `200`
6. In **Invalidations → Create invalidation**: enter `/*` and invalidate (important after every deploy so `index.html` doesn't reference stale hashed JS/CSS chunks).

### Option B: CloudFront Calls Elastic Beanstalk Directly (HTTP)
1. Build pointing directly to your Elastic Beanstalk URL:
   ```bash
   # macOS / Linux
   cd frontend
   npm ci
   npm test
   VITE_API_BASE_URL=http://<your-eb-env>.ap-south-1.elasticbeanstalk.com/api npm run build
   ```
   ```powershell
   # Windows PowerShell
   cd frontend
   npm ci
   npm test
   $env:VITE_API_BASE_URL="http://<your-eb-env>.ap-south-1.elasticbeanstalk.com/api"; npm run build
   ```
2. Upload the contents of `frontend/dist/` to your S3 bucket, set the `403`/`404` → `/index.html` (`200`) error responses, and invalidate `/*`.
3. Ensure `CORS_ALLOWED_ORIGINS` in Elastic Beanstalk includes your CloudFront origin.
4. Access the app over **`http://`** (browsers block an `https://` CloudFront page from making requests to an `http://` Elastic Beanstalk URL).

---

## 8. Post-Deployment Verification & Troubleshooting

### 8.1 Verify Backend Health
```bash
curl http://<your-eb-env>.ap-south-1.elasticbeanstalk.com/actuator/health
# Expected: {"status":"UP"}
```

### 8.2 Verify Live Bedrock Integration & Advisor Rules
1. Open the deployed frontend, log in with a valid customer email from RDS `customers` and your configured `ADMIN_PASSWORD` / `INSURANCE_ADMIN_PASSWORD`, and open **AI Policy Advisor** (`/recommendations`).
2. Submit a recommendation request and confirm:
   * **Live Bedrock**: UI badge shows **Live Spring AI**, `aiModel` is `global.anthropic.claude-haiku-4-5-20251001-v1:0`, and up to 3 ranked recommendations appear with `HIGH` / `MEDIUM` / `LOW` badges.
   * **DOB Validation**: Editing Date of Birth changes the evaluated age and eligible plans; selecting an age with no eligible plans shows an error alert; future dates are rejected.
   * **Fallback mode**: If Bedrock auth or model access fails, `aiModel` ends with `(deterministic-fallback)` and the app remains functional.

### 8.3 Common Failure Modes (Check `web.stdout.log` in EB Logs)
| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `Unable to access jarfile healthdekho-ims-1.0.0.jar` | ZIP packed with nested `target/` or `backend/` folder | Zip the *contents* of `target/eb-staging/` so JAR, `Procfile`, and `.ebextensions/` are at ZIP root. |
| EB Health is **Severe / Degraded** on boot | Secrets Manager error (`Failed to load AWS Secrets Manager secret 'prod/capstone'`) | Verify `AWS_REGION=ap-south-1`, `SECRET_NAME=prod/capstone`, outbound network (Public IP/NAT), and `secretsmanager:GetSecretValue` on the EC2 instance role (or set `APP_AWS_SECRETS_ENABLED=false` + explicit `DB_*`). |
| DB connection timeout / auth error on boot | VPC / SG mismatch or invalid `SPRING_DATASOURCE_URL` | Ensure EB is in RDS's VPC with SG allowed on TCP `5432`, and `SPRING_DATASOURCE_URL` starts with `jdbc:postgresql://`. |
| `502 Bad Gateway` from EB Nginx | `SERVER_PORT` overridden to `8080` | Remove `SERVER_PORT` from EB env vars so `application-prod.yml` binds EB's `PORT=5000`. |
| `SchemaManagementException` on boot | Entity mismatch vs. shared RDS schema | Align JPA entities with the existing RDS schema (never enable Flyway or `ddl-auto=update` in `prod`). |
| Every login returns `401 Unauthorized` | `INSURANCE_ADMIN_PASSWORD` & `ADMIN_PASSWORD` both blank, or email not in `customers` | Ensure `INSURANCE_ADMIN_PASSWORD` (or `ADMIN_PASSWORD` in secret/EB) is non-empty and email exists in RDS `customers`. |
| AI Advisor returns `(deterministic-fallback)` | Missing Bedrock IAM permission, wrong key, or Claude Haiku 4.5 not enabled | Check `web.stdout.log` for `Spring AI Bedrock model invocation failed`: verify wildcard-region `bedrock:InvokeModel` permissions on the inference profile + foundation model ARNs and enable Claude Haiku 4.5 in `ap-south-1`. |
| Browser blocks API calls (Mixed Content / CORS) | HTTPS CloudFront calling HTTP EB directly, or `CORS_ALLOWED_ORIGINS` mismatch | Use Frontend **Option A** (`/api/*` CloudFront behavior + `VITE_API_BASE_URL=/api`) and ensure `CORS_ALLOWED_ORIGINS` matches your frontend URL. |
