package com.healthdekho.ims.config;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.commons.logging.Log;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.env.EnvironmentPostProcessor;
import org.springframework.boot.logging.DeferredLogFactory;
import org.springframework.core.Ordered;
import org.springframework.core.env.ConfigurableEnvironment;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.Profiles;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.secretsmanager.SecretsManagerClient;
import software.amazon.awssdk.services.secretsmanager.model.GetSecretValueRequest;
import software.amazon.awssdk.services.secretsmanager.model.GetSecretValueResponse;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Function;

/**
 * Loads database and application secrets from AWS Secrets Manager when running with the {@code prod}
 * profile (or when {@code SECRET_NAME} / {@code app.aws.secret-name} is configured).
 * Supports AWS RDS-managed secret JSON keys ({@code host}, {@code port}, {@code dbname},
 * {@code username}, {@code password}), Spring/custom keys ({@code DB_URL}, {@code SPRING_DATASOURCE_URL},
 * {@code DB_USERNAME}, {@code SPRING_DATASOURCE_USERNAME}, {@code DB_PASSWORD},
 * {@code SPRING_DATASOURCE_PASSWORD}, {@code JWT_SECRET}, etc.), and Bedrock AWS keys
 * ({@code AWS_ACCESS_KEY_ID}, {@code AWS_SECRET_ACCESS_KEY}).
 */
public class SecretsManagerEnvironmentPostProcessor implements EnvironmentPostProcessor, Ordered {

    private static final String PROPERTY_SOURCE_NAME = "awsSecretsManagerConfig";
    private final Log log;

    public SecretsManagerEnvironmentPostProcessor(DeferredLogFactory logFactory) {
        this.log = logFactory.getLog(SecretsManagerEnvironmentPostProcessor.class);
    }

    @Override
    public int getOrder() {
        return Ordered.LOWEST_PRECEDENCE;
    }

    @Override
    public void postProcessEnvironment(ConfigurableEnvironment environment, SpringApplication application) {
        boolean enabled = Boolean.parseBoolean(environment.getProperty("app.aws.secrets-enabled", "true"));
        if (!enabled) {
            return;
        }

        String secretName = firstNonBlank(
                environment.getProperty("SECRET_NAME"),
                environment.getProperty("app.aws.secret-name")
        );
        boolean isProd = environment.acceptsProfiles(Profiles.of("prod"));
        if (!isProd && (secretName == null || secretName.isBlank())) {
            return;
        }
        if (secretName == null || secretName.isBlank()) {
            secretName = "prod/capstone";
        }

        // Allow explicit DB_URL override in non-secret environments if provided
        String explicitDbUrl = environment.getProperty("DB_URL");
        if (explicitDbUrl != null && !explicitDbUrl.isBlank() && !isProd) {
            return;
        }

        String region = firstNonBlank(
                environment.getProperty("AWS_REGION"),
                environment.getProperty("app.aws.region"),
                "ap-south-1"
        );

        Map<String, Object> secretMap = fetchSecretJson(secretName.trim(), region.trim());
        if (secretMap.isEmpty()) {
            return;
        }

        Map<String, Object> resolvedProperties = resolvePropertiesFromSecret(secretMap, environment::getProperty);

        if (!resolvedProperties.isEmpty()) {
            environment.getPropertySources().addFirst(new MapPropertySource(PROPERTY_SOURCE_NAME, resolvedProperties));
            log.info("Loaded " + resolvedProperties.size() + " configuration properties from AWS Secrets Manager secret '"
                    + secretName + "' in region " + region + " (keys: " + resolvedProperties.keySet() + ").");
        }
    }

    static Map<String, Object> resolvePropertiesFromSecret(
            Map<String, Object> secretMap,
            Function<String, String> existingPropertyLookup
    ) {
        Map<String, Object> resolvedProperties = new LinkedHashMap<>();

        String jdbcUrl = resolveJdbcUrl(secretMap);
        if (jdbcUrl != null) {
            resolvedProperties.put("spring.datasource.url", jdbcUrl);
        }

        String username = firstValue(
                secretMap,
                "DB_USERNAME",
                "db_username",
                "SPRING_DATASOURCE_USERNAME",
                "spring_datasource_username",
                "username",
                "user",
                "spring.datasource.username"
        );
        if (username != null) {
            resolvedProperties.put("spring.datasource.username", username);
        }

        String password = firstValue(
                secretMap,
                "DB_PASSWORD",
                "db_password",
                "SPRING_DATASOURCE_PASSWORD",
                "spring_datasource_password",
                "password",
                "spring.datasource.password"
        );
        if (password != null) {
            resolvedProperties.put("spring.datasource.password", password);
        }

        String bedrockAccessKey = firstValue(
                secretMap,
                "SPRING_AI_BEDROCK_AWS_ACCESS_KEY",
                "AWS_ACCESS_KEY_ID",
                "aws_access_key_id",
                "bedrock_aws_access_key",
                "spring.ai.bedrock.aws.access-key"
        );
        String bedrockSecretKey = firstValue(
                secretMap,
                "SPRING_AI_BEDROCK_AWS_SECRET_KEY",
                "AWS_SECRET_ACCESS_KEY",
                "aws_secret_access_key",
                "bedrock_aws_secret_key",
                "spring.ai.bedrock.aws.secret-key"
        );
        String bedrockSessionToken = firstValue(
                secretMap,
                "SPRING_AI_BEDROCK_AWS_SESSION_TOKEN",
                "AWS_SESSION_TOKEN",
                "aws_session_token",
                "bedrock_aws_session_token",
                "spring.ai.bedrock.aws.session-token"
        );
        boolean hasExplicitBedrockAuth = !isBlank(existingPropertyLookup.apply("SPRING_AI_BEDROCK_AWS_ACCESS_KEY"))
                || !isBlank(existingPropertyLookup.apply("SPRING_AI_BEDROCK_AWS_SECRET_KEY"))
                || !isBlank(existingPropertyLookup.apply("AWS_BEARER_TOKEN_BEDROCK"));
        if (!hasExplicitBedrockAuth && bedrockAccessKey != null && bedrockSecretKey != null) {
            resolvedProperties.put("spring.ai.bedrock.aws.access-key", bedrockAccessKey);
            resolvedProperties.put("spring.ai.bedrock.aws.secret-key", bedrockSecretKey);
            if (bedrockSessionToken != null) {
                resolvedProperties.put("spring.ai.bedrock.aws.session-token", bedrockSessionToken);
            }
        }

        String jwtSecret = firstValue(secretMap, "JWT_SECRET", "jwt_secret", "jwtSecret", "app.jwt.secret");
        if (jwtSecret != null) {
            resolvedProperties.put("app.jwt.secret", jwtSecret);
        }

        String adminPassword = firstValue(
                secretMap,
                "ADMIN_PASSWORD",
                "admin_password",
                "INSURANCE_ADMIN_PASSWORD",
                "insurance_admin_password",
                "adminPassword",
                "app.admin.password"
        );
        if (adminPassword != null && isBlank(existingPropertyLookup.apply("ADMIN_PASSWORD"))) {
            resolvedProperties.put("app.admin.password", adminPassword);
        }

        String bedrockModel = firstValue(
                secretMap,
                "BEDROCK_CONVERSE_MODEL",
                "bedrock_converse_model",
                "spring.ai.bedrock.converse.chat.options.model"
        );
        if (bedrockModel != null && isBlank(existingPropertyLookup.apply("BEDROCK_CONVERSE_MODEL"))) {
            resolvedProperties.put("spring.ai.bedrock.converse.chat.options.model", bedrockModel);
            resolvedProperties.put("app.ai.model-name", bedrockModel);
        }

        String corsOrigins = firstValue(secretMap, "CORS_ALLOWED_ORIGINS", "cors_allowed_origins", "app.cors.allowed-origins");
        if (corsOrigins != null && isBlank(existingPropertyLookup.apply("CORS_ALLOWED_ORIGINS"))) {
            resolvedProperties.put("app.cors.allowed-origins", corsOrigins);
        }

        return resolvedProperties;
    }

    private Map<String, Object> fetchSecretJson(String secretName, String region) {
        try (SecretsManagerClient client = SecretsManagerClient.builder()
                .region(Region.of(region))
                .build()) {
            GetSecretValueResponse response = client.getSecretValue(
                    GetSecretValueRequest.builder().secretId(secretName).build()
            );
            String secretString = response.secretString();
            if (secretString == null || secretString.isBlank()) {
                log.warn("AWS Secrets Manager secret '" + secretName + "' has an empty secretString.");
                return Map.of();
            }
            ObjectMapper mapper = new ObjectMapper();
            return mapper.readValue(secretString, new TypeReference<>() {});
        } catch (Exception ex) {
            throw new IllegalStateException(
                    "Failed to load AWS Secrets Manager secret '" + secretName + "' in region '" + region + "': "
                            + ex.getMessage(),
                    ex
            );
        }
    }

    private static String resolveJdbcUrl(Map<String, Object> secretMap) {
        String directUrl = firstValue(
                secretMap,
                "DB_URL",
                "db_url",
                "SPRING_DATASOURCE_URL",
                "spring_datasource_url",
                "url",
                "jdbcUrl",
                "jdbc_url",
                "spring.datasource.url"
        );
        if (directUrl != null) {
            return directUrl;
        }
        String host = firstValue(secretMap, "host", "DB_HOST", "db_host", "endpoint");
        if (host == null) {
            return null;
        }
        String port = firstValue(secretMap, "port", "DB_PORT", "db_port");
        String dbName = firstValue(secretMap, "dbname", "database", "dbName", "db_name", "DB_NAME");
        String resolvedDbName = dbName != null ? dbName : "postgres";
        String hostAndPort = host.contains(":") ? host : host + ":" + (port != null ? port : "5432");
        return "jdbc:postgresql://" + hostAndPort + "/" + resolvedDbName;
    }

    private static String firstValue(Map<String, Object> map, String... keys) {
        for (String key : keys) {
            Object val = map.get(key);
            if (val != null) {
                String text = String.valueOf(val).trim();
                if (!text.isEmpty()) {
                    return text;
                }
            }
        }
        return null;
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (!isBlank(value)) {
                return value;
            }
        }
        return null;
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
