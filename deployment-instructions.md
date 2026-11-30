# HealthDekho IMS — Scratch Build & AWS Deployment Instructions

This guide walks through setting up the project from scratch on a fresh machine, building both the backend and frontend bundles, deploying to **AWS Elastic Beanstalk** + **S3 / CloudFront**, and configuring **Amazon Bedrock** (both with an EC2 IAM Role and with either type of Bedrock key).

---

## 1. Prerequisites on the Deployment Machine

Ensure the following tools are installed:
* **Git**
* **Java 21 (JDK 21)** (`java -version`) — Maven Wrapper (`./mvnw`) is included in `backend/`
* **Node.js 18+ (20 recommended) & npm** (`node -v && npm -v`)
* **`zip` CLI** (for packaging the Elastic Beanstalk bundle)
* **AWS Console / IAM access** in region **`ap-south-1`** (Asia Pacific Mumbai)

---

## 2. Clone the Repository on the New Machine

```bash
git clone <YOUR_REPO_URL>
cd capstone-acn
git checkout deploy-version
```

---

## 3. Build & Bundle the Backend (Elastic Beanstalk)

> **Production Database Safety Rule**: When `SPRING_PROFILES_ACTIVE=prod` is active ([`application-prod.yml`](backend/src/main/resources/application-prod.yml)), Flyway is disabled (`spring.flyway.enabled=false`) and Hibernate uses `ddl-auto=validate`. Your shared RDS schema and existing data are never modified on boot.

### 3.1 Review `.ebextensions` Before Bundling (Optional)
[`backend/.ebextensions/01-healthdekho.config`](backend/.ebextensions/01-healthdekho.config) pre-populates these Elastic Beanstalk environment properties:
* `SPRING_PROFILES_ACTIVE`: `prod`
* `AWS_REGION`: `ap-south-1`
* `SECRET_NAME`: `prod/capstone`
* `BEDROCK_CONVERSE_MODEL`: `global.anthropic.claude-haiku-4-5-20251001-v1:0`
* `INSURANCE_ADMIN_PASSWORD`: `admin` *(override in EB Console or AWS Secrets Manager for production hardening)*
* `CORS_ALLOWED_ORIGINS`: `http://d3djeam6umo8kj.cloudfront.net/` *(update in EB Console if your CloudFront domain differs; `SecurityConfig` automatically allows both `http://` and `https://` for `*.cloudfront.net`)*

> **Important**: Never put AWS access keys, Bedrock API keys, database passwords, or JWT secrets into `.ebextensions` or commit them to Git. Set secret keys directly in the Elastic Beanstalk Console.

### 3.2 Run Tests, Build the JAR, and Create the EB ZIP Bundle
From the repository root:

```bash
cd backend
./mvnw clean test package
```

Verify the executable JAR was created at `backend/target/healthdekho-ims-1.0.0.jar`, then package the Elastic Beanstalk bundle containing the JAR, `Procfile`, and `.ebextensions/`:

```bash
rm -rf target/eb-staging && mkdir -p target/eb-staging
cp target/healthdekho-ims-1.0.0.jar Procfile target/eb-staging/
cp -r .ebextensions target/eb-staging/
(cd target/eb-staging && zip -r ../healthdekho-eb-bundle.zip .)
```

Your deployable Elastic Beanstalk artifact is:
* **`backend/target/healthdekho-eb-bundle.zip`**

Return to the repository root when done:
```bash
cd ..
```

---

## 4. Deploy & Configure Backend on AWS Elastic Beanstalk

1. Open **AWS Console → Elastic Beanstalk** and make sure the region in the top bar is **`ap-south-1`** (Mumbai).
2. Click **Create application** (or select your existing application → **Create new environment**).
3. Choose **Web server environment** and enter an environment name (e.g., `healthdekho-prod`).
4. **Platform**:
   * **Platform**: `Java`
   * **Platform branch**: `Corretto 21 running on 64bit Amazon Linux 2023`
5. **Application code**:
   * Select **Upload your code → Local file** and upload **`backend/target/healthdekho-eb-bundle.zip`**.
6. **Presets**:
   * Choose **Single instance (free tier eligible)** (or **High availability** if you need an Application Load Balancer).
7. **Service access & IAM Role**:
   * **Service role**: Select your Elastic Beanstalk service role (e.g., `aws-elasticbeanstalk-service-role`).
   * **EC2 instance profile**: Select the EC2 instance role that has:
     * `secretsmanager:GetSecretValue` on your `prod/capstone` secret (required at boot by `SecretsManagerEnvironmentPostProcessor`).
     * *(If using IAM Role auth for Bedrock — see Section 5)* `bedrock:InvokeModel` and `bedrock:InvokeModelWithResponseStream`.
8. **Networking & Existing RDS Database**:
   * **VPC**: Select the **same VPC** as your shared RDS PostgreSQL instance.
   * **Instance settings → Public IP address**: Check **Activated** (required for outbound access to AWS Secrets Manager and Amazon Bedrock unless your private subnets route through a NAT Gateway or VPC Interface Endpoints).
   * **Instance subnets**: Select public subnets in that VPC (if Public IP is activated).
   * **Database**: Leave **disabled / unchecked**. Do **not** create a new EB RDS database; the app automatically loads `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, and `JWT_SECRET` from AWS Secrets Manager (`prod/capstone`).
9. **Instance traffic and scaling**:
   * **EC2 security groups**: Select the Security Group permitted by your RDS instance's inbound rule on TCP port **`5432`**.
   * *(If using a Load Balancer)* Set the health check path to **`/actuator/health`**.
10. **Updates, monitoring, and logging → Environment properties**:
    Confirm the pre-populated properties from `.ebextensions/01-healthdekho.config`:

    | Property | Value | Purpose |
    | :--- | :--- | :--- |
    | `SPRING_PROFILES_ACTIVE` | `prod` | Enables `application-prod.yml` (Flyway off, `ddl-auto=validate`, live Bedrock) |
    | `AWS_REGION` | `ap-south-1` | Region for Secrets Manager and Bedrock |
    | `SECRET_NAME` | `prod/capstone` | AWS Secrets Manager secret holding RDS & JWT config |
    | `BEDROCK_CONVERSE_MODEL` | `global.anthropic.claude-haiku-4-5-20251001-v1:0` | Bedrock Converse model ID |
    | `CORS_ALLOWED_ORIGINS` | `https://<your-cloudfront-domain>` | Allowed frontend origin(s), comma-separated |
    | `INSURANCE_ADMIN_PASSWORD` | `<your-admin-password>` | Operations Admin login password (defaults to `admin` in `.ebextensions`) |

    *(Note: Elastic Beanstalk sets `PORT=5000` automatically, and `application-prod.yml` binds `server.port=${SERVER_PORT:${PORT:5000}}`.)*

11. Review and click **Submit**. Wait 3–5 minutes for the environment health to turn **OK (Green)**.

---

## 5. Configuring Amazon Bedrock Authentication (IAM Role vs. Bedrock Keys)

The AI Policy Advisor (`POST /api/recommendations`) and Claim Assessment Advisor use Spring AI's `spring-ai-starter-model-bedrock-converse`. **No Java code changes are needed** for any of the three authentication options below—only AWS / Elastic Beanstalk configuration.

### Option A: Use the EC2 Instance Profile IAM Role (Recommended when permitted)
If your Elastic Beanstalk EC2 instance profile already permits Bedrock:
1. Ensure the EC2 instance role includes `bedrock:InvokeModel` and `bedrock:InvokeModelWithResponseStream`. Because `global.anthropic.claude-haiku-4-5-20251001-v1:0` is a cross-region/global inference profile, grant access to **both** the inference profile ARN and the underlying foundation model ARN:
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
2. In the **AWS Bedrock Console** (`ap-south-1`), ensure **Anthropic Claude Haiku 4.5** model access is enabled for your account (submit the Anthropic use-case form if prompted on first use).
3. Do **not** set any Bedrock API keys—Spring AI uses `DefaultCredentialsProvider` automatically.

---

### Option B: Use a Single Amazon Bedrock API Key (Bearer Token, e.g., `ABSK...`)
Use this if your EC2 IAM role does **not** allow Bedrock and you were issued a single **Bedrock API key** (bearer token).

1. Open **Elastic Beanstalk → Your Environment → Configuration → Updates, monitoring, and logging → Environment properties**.
2. Add:
   * `AWS_BEARER_TOKEN_BEDROCK` = `<your-bedrock-api-key>`
3. Keep `AWS_REGION=ap-south-1` (or set it to the region where the Bedrock API key was issued) and keep `BEDROCK_CONVERSE_MODEL` set.
4. Click **Apply**.

> **How this works**: The backend uses AWS SDK `2.36.3` (`awssdk.version` in `backend/pom.xml`), where `BedrockRuntimeClient` natively detects `AWS_BEARER_TOKEN_BEDROCK` for Bedrock requests while leaving the EC2 instance profile untouched for Secrets Manager (`prod/capstone`).

---

### Option C: Use AWS IAM Access Key + Secret Access Key (`AKIA...` + Secret)
Use this if your EC2 IAM role does **not** allow Bedrock and you were given a two-part **IAM Access Key ID** and **Secret Access Key** for Bedrock.

1. Open **Elastic Beanstalk → Your Environment → Configuration → Updates, monitoring, and logging → Environment properties**.
2. Add Spring AI's Bedrock-scoped credential properties:
   * `SPRING_AI_BEDROCK_AWS_ACCESS_KEY` = `<your-access-key-id>`
   * `SPRING_AI_BEDROCK_AWS_SECRET_KEY` = `<your-secret-access-key>`
   * *(Only if using temporary STS credentials)* `SPRING_AI_BEDROCK_AWS_SESSION_TOKEN` = `<your-session-token>`
3. Click **Apply**.

> **Important**: Use `SPRING_AI_BEDROCK_AWS_ACCESS_KEY` and `SPRING_AI_BEDROCK_AWS_SECRET_KEY` instead of global `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY`. Global AWS env vars override the EC2 instance profile for **Secrets Manager** too—if your Bedrock IAM key lacks `secretsmanager:GetSecretValue` permission on `prod/capstone`, startup will fail. The `SPRING_AI_BEDROCK_AWS_*` properties scope the keys strictly to Bedrock.

---

### Special Case: EC2 Instance Profile Also Lacks Secrets Manager Access
If your EC2 instance profile cannot read `prod/capstone` from AWS Secrets Manager either, you can bypass Secrets Manager without code changes by adding these in Elastic Beanstalk **Environment properties**:
* `APP_AWS_SECRETS_ENABLED` = `false`
* `DB_URL` = `jdbc:postgresql://<rds-endpoint>:5432/<db-name>`
* `DB_USERNAME` = `<db-username>`
* `DB_PASSWORD` = `<db-password>`
* `JWT_SECRET` = `<your-256-bit-jwt-secret>`

---

## 6. Build & Deploy the Frontend (Amazon S3 + CloudFront)

Choose **Option A** if you can configure CloudFront behaviors (recommended so HTTPS works without mixed-content errors), or **Option B** if CloudFront only serves S3 over HTTP.

### Option A: CloudFront Proxies `/api/*` to Elastic Beanstalk (Recommended)
1. Install dependencies, run tests, and build with a relative `/api` base URL:
   ```bash
   cd frontend
   npm ci
   npm test
   VITE_API_BASE_URL=/api npm run build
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
6. In **Invalidations → Create invalidation**: enter `/*` and invalidate.

### Option B: CloudFront Calls Elastic Beanstalk Directly (HTTP)
1. Build pointing directly to your Elastic Beanstalk URL:
   ```bash
   cd frontend
   npm ci
   npm test
   VITE_API_BASE_URL=http://<your-eb-env>.ap-south-1.elasticbeanstalk.com/api npm run build
   ```
2. Upload the contents of `frontend/dist/` to your S3 bucket, set the `403`/`404` → `/index.html` (`200`) error responses, and invalidate `/*`.
3. Ensure `CORS_ALLOWED_ORIGINS` in Elastic Beanstalk includes your CloudFront origin.
4. Access the app over **`http://`** (browsers block an `https://` CloudFront page from making requests to an `http://` Elastic Beanstalk URL).

---

## 7. Post-Deployment Verification & Troubleshooting

### 7.1 Verify Backend Health
```bash
curl http://<your-eb-env>.ap-south-1.elasticbeanstalk.com/actuator/health
# Expected: {"status":"UP"}
```

### 7.2 Verify Live Bedrock Integration
1. Open the deployed frontend, log in, and run the **AI Policy Advisor** (`/recommendations`).
2. Confirm live Bedrock is active:
   * **Working live Bedrock**: The response / UI badge indicates **Live Spring AI** and `modelName` is `global.anthropic.claude-haiku-4-5-20251001-v1:0`.
   * **Fallback triggered**: If Bedrock auth or model access failed, `modelName` ends with `(deterministic-fallback)` and the app still stays functional using deterministic scoring.

### 7.3 Common Failure Modes (Check `web.stdout.log` in EB Logs)
| Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| EB Health is **Severe / Degraded** on boot | Secrets Manager error (`Failed to load AWS Secrets Manager secret 'prod/capstone'`) | Verify `AWS_REGION=ap-south-1`, `SECRET_NAME=prod/capstone`, and `secretsmanager:GetSecretValue` on the EC2 instance role (or set `APP_AWS_SECRETS_ENABLED=false` + explicit `DB_*` / `JWT_SECRET`). |
| DB connection timeout on boot | VPC / Security Group mismatch | Ensure EB is in the same VPC as RDS and uses a Security Group allowed in RDS inbound rules on port `5432`. |
| `SchemaManagementException` on boot | Entity mismatch vs. shared RDS schema | Align JPA entities with the existing RDS schema (never enable Flyway or `ddl-auto=update` in `prod`). |
| AI Advisor returns `(deterministic-fallback)` | Missing Bedrock IAM permission, wrong key, or Anthropic model not enabled | Check `web.stdout.log` for `Spring AI Bedrock model invocation failed`: verify `bedrock:InvokeModel` on the EC2 role **or** set `AWS_BEARER_TOKEN_BEDROCK` (single key) / `SPRING_AI_BEDROCK_AWS_ACCESS_KEY` + `SPRING_AI_BEDROCK_AWS_SECRET_KEY` (IAM keys), and confirm Claude Haiku 4.5 access is enabled in `ap-south-1`. |
| Browser blocks API calls (Mixed Content) | HTTPS CloudFront calling HTTP EB URL directly | Use Frontend **Option A** (`/api/*` CloudFront behavior + `VITE_API_BASE_URL=/api`). |
