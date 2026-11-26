package com.healthdekho.ims;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.ai.AiRecommendationOutput;
import com.healthdekho.ims.ai.SpringAiRecommendationAdvisor;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PolicyType;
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
                        new AiRecommendationOutput.AiRecommendedProductItem("HD-HEALTH-001", "HIGH", "Great family cover")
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
        health.setProductId(2002L);
        health.setProductCode("HD-HEALTH-001");
        health.setPolicyName("HealthDekho Family Health");
        health.setPolicyType(PolicyType.HEALTH);
        health.setTermMonths(12);
        health.setPremiumFrequency(PremiumFrequency.YEARLY);
        health.setPremiumAmount(new BigDecimal("18000.00"));
        health.setSumInsured(new BigDecimal("1000000.00"));
        health.setMinEntryAge(18);
        health.setMaxEntryAge(65);
        health.setActive(true);

        SpringAiRecommendationAdvisor.AdvisorResult result = advisor.advise(
                34,
                "Family health protection",
                "1 year",
                PolicyType.HEALTH,
                List.of(health)
        );

        assertThat(result.choices()).hasSize(1);
        assertThat(result.choices().get(0).product().getProductCode()).isEqualTo("HD-HEALTH-001");
        assertThat(result.choices().get(0).suitability()).isEqualTo("HIGH");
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
                30, "Protection", "12 months", PolicyType.TERM, List.of()
        );
        assertThat(emptyResult.choices()).isEmpty();

        InsuranceProduct term = buildProduct(2001L, "HD-TERM-001", "Secure Term", PolicyType.TERM, 240, 18, 60);
        InsuranceProduct savings = buildProduct(2003L, "HD-SAV-001", "Smart Savings", PolicyType.SAVINGS, 120, 21, 55);
        InsuranceProduct health = buildProduct(2002L, "HD-HEALTH-001", "Family Health", PolicyType.HEALTH, 12, 18, 65);

        SpringAiRecommendationAdvisor.AdvisorResult fallback = advisor.advise(
                30,
                "Long term family income protection and retirement savings",
                "120 months",
                PolicyType.SAVINGS,
                List.of(term, savings, health)
        );

        assertThat(fallback.modelName()).contains("deterministic-fallback");
        assertThat(fallback.choices()).hasSize(3);
        assertThat(fallback.choices().get(0).product().getProductCode()).isEqualTo("HD-SAV-001");
        assertThat(fallback.choices().get(0).suitability()).isEqualTo("HIGH");
    }

    private InsuranceProduct buildProduct(
            Long id, String code, String name, PolicyType type, int termMonths, int minAge, int maxAge
    ) {
        InsuranceProduct product = new InsuranceProduct();
        product.setProductId(id);
        product.setProductCode(code);
        product.setPolicyName(name);
        product.setPolicyType(type);
        product.setTermMonths(termMonths);
        product.setPremiumFrequency(PremiumFrequency.YEARLY);
        product.setPremiumAmount(new BigDecimal("10000.00"));
        product.setSumInsured(new BigDecimal("1000000.00"));
        product.setMinEntryAge(minAge);
        product.setMaxEntryAge(maxAge);
        product.setActive(true);
        return product;
    }
}
