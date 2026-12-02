package com.healthdekho.ims.config;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class SecretsManagerEnvironmentPostProcessorTest {

    @Test
    @DisplayName("Resolves prod/capstone Spring datasource and Bedrock AWS keys")
    void resolvesProdCapstoneDatasourceAndBedrockKeys() {
        Map<String, Object> secretMap = Map.of(
                "AWS_ACCESS_KEY_ID", "AKIATESTACCESSKEY123",
                "AWS_SECRET_ACCESS_KEY", "test-secret-access-key-456",
                "SPRING_DATASOURCE_URL", "jdbc:postgresql://rds-prod.example.com:5432/healthdekho",
                "SPRING_DATASOURCE_USERNAME", "hd_user",
                "SPRING_DATASOURCE_PASSWORD", "hd_pass"
        );

        Map<String, Object> resolved = SecretsManagerEnvironmentPostProcessor.resolvePropertiesFromSecret(
                secretMap,
                ignored -> null
        );

        assertThat(resolved)
                .containsEntry("spring.datasource.url", "jdbc:postgresql://rds-prod.example.com:5432/healthdekho")
                .containsEntry("spring.datasource.username", "hd_user")
                .containsEntry("spring.datasource.password", "hd_pass")
                .containsEntry("spring.ai.bedrock.aws.access-key", "AKIATESTACCESSKEY123")
                .containsEntry("spring.ai.bedrock.aws.secret-key", "test-secret-access-key-456")
                .doesNotContainKeys("app.jwt.secret", "app.admin.password", "spring.ai.bedrock.aws.session-token");
    }

    @Test
    @DisplayName("Respects explicit EB Bedrock auth overrides and supports RDS host/dbname keys")
    void respectsExplicitBedrockOverridesAndRdsHostKeys() {
        Map<String, Object> secretMap = Map.of(
                "AWS_ACCESS_KEY_ID", "AKIATESTACCESSKEY123",
                "AWS_SECRET_ACCESS_KEY", "test-secret-access-key-456",
                "host", "rds-prod.example.com",
                "port", 5432,
                "dbname", "capstone",
                "username", "postgres",
                "password", "rds-pass"
        );

        Map<String, Object> resolved = SecretsManagerEnvironmentPostProcessor.resolvePropertiesFromSecret(
                secretMap,
                key -> "AWS_BEARER_TOKEN_BEDROCK".equals(key) ? "ABSK-token" : null
        );

        assertThat(resolved)
                .containsEntry("spring.datasource.url", "jdbc:postgresql://rds-prod.example.com:5432/capstone")
                .containsEntry("spring.datasource.username", "postgres")
                .containsEntry("spring.datasource.password", "rds-pass")
                .doesNotContainKeys("spring.ai.bedrock.aws.access-key", "spring.ai.bedrock.aws.secret-key");
    }
}
