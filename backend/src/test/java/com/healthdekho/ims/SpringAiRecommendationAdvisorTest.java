package com.healthdekho.ims;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.ai.AiRecommendationOutput;
import com.healthdekho.ims.ai.SpringAiRecommendationAdvisor;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PolicyType;
import com.healthdekho.ims.entity.PremiumFrequency;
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
}
