package com.healthdekho.ims;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.ai.AiRecommendationOutput;
import com.healthdekho.ims.ai.SpringAiRecommendationAdvisor;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PremiumFrequency;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SpringAiRecommendationAdvisorTest {

    @Test
    @DisplayName("AI-02: Filters out hallucinated products from live Spring AI response")
    @SuppressWarnings("unchecked")
    void filtersOutHallucinatedProductsFromLiveAiResponse() {
        ChatClient.Builder builder = mock(ChatClient.Builder.class);
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ChatClient.CallResponseSpec callResponseSpec = mock(ChatClient.CallResponseSpec.class);

        when(builder.build()).thenReturn(chatClient);
        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.call()).thenReturn(callResponseSpec);
        when(callResponseSpec.entity(AiRecommendationOutput.class)).thenReturn(
                new AiRecommendationOutput(List.of(
                        new AiRecommendationOutput.AiRecommendedProductItem("HALLUCINATED-999", "HIGH", "Fake plan"),
                        new AiRecommendationOutput.AiRecommendedProductItem("HEALTH001", "HIGH", "Great family cover")
                ))
        );

        ObjectProvider<ChatClient.Builder> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(builder);

        SpringAiRecommendationAdvisor advisor = new SpringAiRecommendationAdvisor(
                provider,
                new ObjectMapper(),
                false,
                "global.anthropic.claude-haiku-4-5-20251001-v1:0"
        );

        InsuranceProduct health = new InsuranceProduct();
        health.setProductId(2L);
        health.setProductCode("HEALTH001");
        health.setPolicyName("Health Plus Plan");
        health.setPolicyType("HEALTH");
        health.setPolicyTermYears(5);
        health.setPremiumFrequency(PremiumFrequency.MONTHLY);
        health.setPremiumAmount(new BigDecimal("1200.00"));
        health.setSumInsured(new BigDecimal("500000.00"));
        health.setMinEntryAge(18);
        health.setMaxEntryAge(65);
        health.setActive(true);

        SpringAiRecommendationAdvisor.AdvisorResult result = advisor.advise(
                34,
                "Family health protection",
                "5 years",
                "HEALTH",
                List.of(health)
        );

        assertThat(result.choices()).hasSize(1);
        assertThat(result.choices().get(0).product().getProductCode()).isEqualTo("HEALTH001");
        assertThat(result.choices().get(0).suitabilityDescription()).isEqualTo("HIGH");
    }

    @Test
    @DisplayName("AI-03: Falls back to deterministic scoring on AI exception and handles empty catalog")
    @SuppressWarnings("unchecked")
    void fallsBackToDeterministicScoringOnExceptionAndHandlesEmptyCatalog() {
        ChatClient.Builder builder = mock(ChatClient.Builder.class);
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);

        when(builder.build()).thenReturn(chatClient);
        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.call()).thenThrow(new RuntimeException("Bedrock timeout"));

        ObjectProvider<ChatClient.Builder> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(builder);

        SpringAiRecommendationAdvisor advisor = new SpringAiRecommendationAdvisor(
                provider,
                new ObjectMapper(),
                false,
                "global.anthropic.claude-haiku-4-5-20251001-v1:0"
        );

        SpringAiRecommendationAdvisor.AdvisorResult emptyResult = advisor.advise(
                30, "Protection", "1 year", "LIFE", List.of()
        );
        assertThat(emptyResult.choices()).isEmpty();

        InsuranceProduct life = buildProduct(1L, "LIFE001", "Secure Life Plan", "LIFE", 10, 18, 60);
        InsuranceProduct health = buildProduct(2L, "HEALTH001", "Health Plus Plan", "HEALTH", 5, 18, 65);
        InsuranceProduct motor = buildProduct(3L, "MOTOR001", "Motor Shield Plan", "MOTOR", 1, 18, 80);

        SpringAiRecommendationAdvisor.AdvisorResult fallback = advisor.advise(
                30,
                "Long term family protection",
                "10 years",
                "LIFE",
                List.of(health, motor, life)
        );

        assertThat(fallback.modelName()).contains("deterministic-fallback");
        assertThat(fallback.choices()).hasSize(3);
        assertThat(fallback.choices().get(0).product().getProductCode()).isEqualTo("LIFE001");
        assertThat(fallback.choices().get(0).suitabilityDescription()).startsWith("HIGH");
        assertThat(fallback.choices().get(1).suitabilityDescription()).startsWith("MEDIUM");
        assertThat(fallback.choices().get(2).suitabilityDescription()).startsWith("LOW");
    }

    @Test
    @DisplayName("AI-04: Supplements closer matches with HIGH/MEDIUM/LOW when live AI returns fewer than 3 plans")
    @SuppressWarnings("unchecked")
    void supplementsCloserMatchesWhenLiveAiReturnsSinglePlan() {
        ChatClient.Builder builder = mock(ChatClient.Builder.class);
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ChatClient.CallResponseSpec callResponseSpec = mock(ChatClient.CallResponseSpec.class);

        when(builder.build()).thenReturn(chatClient);
        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.call()).thenReturn(callResponseSpec);
        when(callResponseSpec.entity(AiRecommendationOutput.class)).thenReturn(
                new AiRecommendationOutput(List.of(
                        new AiRecommendationOutput.AiRecommendedProductItem("HEALTH002", "HIGH", "Direct health match")
                ))
        );

        ObjectProvider<ChatClient.Builder> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(builder);

        SpringAiRecommendationAdvisor advisor = new SpringAiRecommendationAdvisor(
                provider,
                new ObjectMapper(),
                false,
                "global.anthropic.claude-haiku-4-5-20251001-v1:0"
        );

        InsuranceProduct life = buildProduct(1L, "LIFE001", "Secure Life Plan", "LIFE", 10, 18, 60);
        InsuranceProduct motor = buildProduct(3L, "MOTOR001", "Motor Shield Plan", "MOTOR", 1, 18, 80);
        InsuranceProduct health2 = buildProduct(4L, "HEALTH002", "Family Health Plan", "HEALTH", 5, 18, 65);

        SpringAiRecommendationAdvisor.AdvisorResult result = advisor.advise(
                36,
                "Looking for additional family health coverage",
                "7 years",
                "HEALTH",
                List.of(life, motor, health2)
        );

        assertThat(result.modelName()).isEqualTo("global.anthropic.claude-haiku-4-5-20251001-v1:0");
        assertThat(result.choices()).hasSize(3);
        assertThat(result.choices().get(0).product().getProductCode()).isEqualTo("HEALTH002");
        assertThat(result.choices().get(0).suitabilityDescription()).isEqualTo("HIGH");
        assertThat(result.choices().get(1).product().getProductCode()).isEqualTo("LIFE001");
        assertThat(result.choices().get(1).suitabilityDescription()).startsWith("MEDIUM");
        assertThat(result.choices().get(2).product().getProductCode()).isEqualTo("MOTOR001");
        assertThat(result.choices().get(2).suitabilityDescription()).startsWith("LOW");
    }

    private InsuranceProduct buildProduct(
            Long id, String code, String name, String type, int policyTermYears, int minAge, int maxAge
    ) {
        InsuranceProduct product = new InsuranceProduct();
        product.setProductId(id);
        product.setProductCode(code);
        product.setPolicyName(name);
        product.setPolicyType(type);
        product.setPolicyTermYears(policyTermYears);
        product.setPremiumFrequency(PremiumFrequency.MONTHLY);
        product.setPremiumAmount(new BigDecimal("1000.00"));
        product.setSumInsured(new BigDecimal("1000000.00"));
        product.setMinEntryAge(minAge);
        product.setMaxEntryAge(maxAge);
        product.setActive(true);
        return product;
    }
}
