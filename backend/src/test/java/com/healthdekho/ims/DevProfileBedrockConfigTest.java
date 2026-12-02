package com.healthdekho.ims;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.ai.bedrock.converse.BedrockProxyChatModel;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import software.amazon.awssdk.auth.credentials.AwsCredentialsProvider;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.regions.providers.AwsRegionProvider;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(properties = {
        "spring.datasource.url=jdbc:h2:mem:healthdekho_dev_bedrock_test;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH;DB_CLOSE_DELAY=-1"
})
@ActiveProfiles("dev")
class DevProfileBedrockConfigTest {

    @Autowired
    private ObjectProvider<ChatClient.Builder> chatClientBuilderProvider;

    @Autowired
    private BedrockProxyChatModel bedrockProxyChatModel;

    @Autowired
    private AwsCredentialsProvider credentialsProvider;

    @Autowired
    private AwsRegionProvider regionProvider;

    @Value("${app.ai.mock-enabled}")
    private boolean mockEnabled;

    @Value("${app.ai.model-name}")
    private String configuredModelName;

    @Test
    @DisplayName("DEV profile enables Bedrock Converse with deployment model/region and DefaultCredentialsProvider")
    void devProfileUsesBedrockWithDeploymentSettingsAndDefaultCredentialsChain() {
        assertThat(mockEnabled).isFalse();
        assertThat(configuredModelName).isEqualTo("global.anthropic.claude-haiku-4-5-20251001-v1:0");
        assertThat(chatClientBuilderProvider.getIfAvailable()).isNotNull();
        assertThat(bedrockProxyChatModel.getDefaultOptions().getModel())
                .isEqualTo("global.anthropic.claude-haiku-4-5-20251001-v1:0");
        assertThat(bedrockProxyChatModel.getDefaultOptions().getTemperature()).isEqualTo(0.2d);
        assertThat(regionProvider.getRegion()).isEqualTo(Region.AP_SOUTH_1);
        assertThat(credentialsProvider).isInstanceOf(DefaultCredentialsProvider.class);
    }
}
