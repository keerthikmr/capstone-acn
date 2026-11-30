package com.healthdekho.ims;

import com.healthdekho.ims.ai.AiClaimAssessmentOutput;
import com.healthdekho.ims.ai.ClaimAssessmentTools;
import com.healthdekho.ims.ai.SpringAiClaimAssessmentAdvisor;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.InsuranceClaim;
import com.healthdekho.ims.entity.PolicyValidityStatus;
import com.healthdekho.ims.entity.PremiumComplianceStatus;
import com.healthdekho.ims.service.ClaimComplianceService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

class SpringAiClaimAssessmentAdvisorTest {

    @Test
    @DisplayName("FE1-02: Invokes Spring AI tool-calling model and formats advisory summary")
    @SuppressWarnings("unchecked")
    void invokesToolCallingModelAndFormatsAdvisorySummary() {
        ChatClient.Builder builder = mock(ChatClient.Builder.class);
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ChatClient.CallResponseSpec callResponseSpec = mock(ChatClient.CallResponseSpec.class);
        ClaimAssessmentTools tools = mock(ClaimAssessmentTools.class);

        when(builder.build()).thenReturn(chatClient);
        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.tools(any(Object[].class))).thenReturn(requestSpec);
        when(requestSpec.call()).thenReturn(callResponseSpec);
        when(callResponseSpec.entity(AiClaimAssessmentOutput.class)).thenReturn(
                new AiClaimAssessmentOutput(
                        "Policy is valid and all due installments are settled.",
                        "LOW",
                        List.of("Installment #1 paid on time", "Documents verified")
                )
        );

        ObjectProvider<ChatClient.Builder> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(builder);

        SpringAiClaimAssessmentAdvisor advisor = new SpringAiClaimAssessmentAdvisor(
                provider,
                tools,
                false,
                "global.anthropic.claude-haiku-4-5-20251001-v1:0"
        );

        InsuranceClaim claim = sampleClaim();
        ClaimComplianceService.ComplianceEvaluation compliance = new ClaimComplianceService.ComplianceEvaluation(
                PremiumComplianceStatus.COMPLIANT,
                false,
                PolicyValidityStatus.VALID,
                true,
                true,
                true,
                List.of(),
                List.of("All checks passed."),
                "All checks passed."
        );

        SpringAiClaimAssessmentAdvisor.ClaimAssessmentAdvice advice = advisor.assess(claim, compliance);

        verify(requestSpec).tools(tools);
        assertThat(advice.fallbackUsed()).isFalse();
        assertThat(advice.modelName()).isEqualTo("global.anthropic.claude-haiku-4-5-20251001-v1:0");
        assertThat(advice.summary()).contains("Policy is valid and all due installments are settled.");
        assertThat(advice.summary()).contains("[Risk: LOW]");
    }

    @Test
    @DisplayName("FE1-03: AI failure falls back safely without overriding failures")
    @SuppressWarnings("unchecked")
    void aiFailureFallsBackSafelyWithoutApprovingOrOverridingFailures() {
        ChatClient.Builder builder = mock(ChatClient.Builder.class);
        ChatClient chatClient = mock(ChatClient.class);
        ChatClient.ChatClientRequestSpec requestSpec = mock(ChatClient.ChatClientRequestSpec.class);
        ClaimAssessmentTools tools = mock(ClaimAssessmentTools.class);

        when(builder.build()).thenReturn(chatClient);
        when(chatClient.prompt()).thenReturn(requestSpec);
        when(requestSpec.system(anyString())).thenReturn(requestSpec);
        when(requestSpec.user(anyString())).thenReturn(requestSpec);
        when(requestSpec.tools(any(Object[].class))).thenReturn(requestSpec);
        when(requestSpec.call()).thenThrow(new RuntimeException("Simulated LLM outage"));

        ObjectProvider<ChatClient.Builder> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(builder);

        SpringAiClaimAssessmentAdvisor advisor = new SpringAiClaimAssessmentAdvisor(
                provider,
                tools,
                false,
                "global.anthropic.claude-haiku-4-5-20251001-v1:0"
        );

        InsuranceClaim claim = sampleClaim();
        ClaimComplianceService.ComplianceEvaluation compliance = new ClaimComplianceService.ComplianceEvaluation(
                PremiumComplianceStatus.NON_COMPLIANT,
                true,
                PolicyValidityStatus.VALID,
                true,
                true,
                false,
                List.of("Installment #2 due 2026-02-01 is unpaid."),
                List.of(),
                "Installment #2 due 2026-02-01 is unpaid."
        );

        SpringAiClaimAssessmentAdvisor.ClaimAssessmentAdvice advice = advisor.assess(claim, compliance);

        assertThat(advice.fallbackUsed()).isTrue();
        assertThat(advice.modelName()).contains("fallback-on-error");
        assertThat(advice.summary()).contains("AI assessment service unavailable");
        assertThat(advice.summary()).contains("requires review");
        assertThat(advice.summary()).contains("Installment #2 due 2026-02-01 is unpaid.");
    }

    private InsuranceClaim sampleClaim() {
        Customer customer = new Customer();
        customer.setCustomerId(1L);
        customer.setCustomerName("Rahul Sharma");

        CustomerPolicy policy = new CustomerPolicy();
        policy.setPolicyId(1L);
        policy.setPolicyNumber("HDK-2026-1001");
        policy.setCustomer(customer);

        InsuranceClaim claim = new InsuranceClaim();
        claim.setClaimId(1L);
        claim.setClaimNumber("CLM-1001");
        claim.setPolicy(policy);
        claim.setCustomer(customer);
        claim.setClaimDate(LocalDate.of(2026, 2, 15));
        claim.setClaimAmount(new BigDecimal("25000.00"));
        claim.setClaimDescription("Hospitalization treatment claim.");
        claim.setDocumentsAttached(true);
        claim.setDocumentStatus(DocumentStatus.VERIFIED);
        return claim;
    }
}
