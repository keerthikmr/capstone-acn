package com.healthdekho.ims.ai;

import com.healthdekho.ims.entity.InsuranceClaim;
import com.healthdekho.ims.service.ClaimComplianceService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Optional;

/**
 * Spring AI claim assessment advisor using tool calling to inspect policy, payment, and document records.
 * Strictly advisory: AI output or AI service failures never override deterministic rules or approve claims.
 */
@Component
public class SpringAiClaimAssessmentAdvisor {

    private static final Logger log = LoggerFactory.getLogger(SpringAiClaimAssessmentAdvisor.class);

    private final ObjectProvider<ChatClient.Builder> chatClientBuilderProvider;
    private final ClaimAssessmentTools claimAssessmentTools;
    private final boolean mockEnabled;
    private final String openAiApiKey;
    private final String configuredModelName;

    public SpringAiClaimAssessmentAdvisor(
            ObjectProvider<ChatClient.Builder> chatClientBuilderProvider,
            ClaimAssessmentTools claimAssessmentTools,
            @Value("${app.ai.mock-enabled:false}") boolean mockEnabled,
            @Value("${spring.ai.openai.api-key:}") String openAiApiKey,
            @Value("${app.ai.model-name:gpt-4o-mini}") String configuredModelName
    ) {
        this.chatClientBuilderProvider = chatClientBuilderProvider;
        this.claimAssessmentTools = claimAssessmentTools;
        this.mockEnabled = mockEnabled;
        this.openAiApiKey = openAiApiKey;
        this.configuredModelName = configuredModelName;
    }

    public ClaimAssessmentAdvice assess(
            InsuranceClaim claim,
            ClaimComplianceService.ComplianceEvaluation compliance
    ) {
        if (canUseLiveModel()) {
            Optional<String> liveSummary = invokeLiveToolCallingModel(claim, compliance);
            if (liveSummary.isPresent()) {
                return new ClaimAssessmentAdvice(configuredModelName, false, liveSummary.get());
            }
            String outageSummary = buildDeterministicSummary(claim, compliance, true);
            return new ClaimAssessmentAdvice(
                    configuredModelName + " (fallback-on-error)",
                    true,
                    outageSummary
            );
        }

        String fallbackSummary = buildDeterministicSummary(claim, compliance, false);
        String effectiveModel = mockEnabled
                ? configuredModelName
                : configuredModelName + " (deterministic-fallback)";
        return new ClaimAssessmentAdvice(effectiveModel, true, fallbackSummary);
    }

    private boolean canUseLiveModel() {
        if (mockEnabled) {
            return false;
        }
        if (chatClientBuilderProvider.getIfAvailable() == null) {
            return false;
        }
        if (openAiApiKey == null || openAiApiKey.isBlank()) {
            return false;
        }
        return !openAiApiKey.equals("sk-placeholder-set-via-env")
                && !openAiApiKey.equals("your-api-key-here");
    }

    private Optional<String> invokeLiveToolCallingModel(
            InsuranceClaim claim,
            ClaimComplianceService.ComplianceEvaluation compliance
    ) {
        try {
            ChatClient.Builder builder = chatClientBuilderProvider.getIfAvailable();
            if (builder == null) {
                return Optional.empty();
            }

            String userPrompt = """
                    Assess the following insurance claim for operations review.
                    Use the available tools to verify policy details, premium payment history as of the claim date,
                    and supporting document status before writing your summary.

                    Claim Details:
                    - Claim Number: %s
                    - Policy Number: %s
                    - Customer ID: %d (%s)
                    - Claim Date: %s
                    - Claim Amount: %.2f
                    - Claim Description: %s

                    Deterministic Compliance Snapshot:
                    - Policy Validity: %s
                    - Premium Compliance: %s
                    - Payment Default: %s
                    - Document Verified: %s
                    - Mandatory Checks Passed: %s

                    Provide a concise, objective claim assessment summary and highlight any compliance blockers or review notes.
                    Do NOT approve the claim or override any failed mandatory rule.
                    """.formatted(
                    claim.getClaimNumber(),
                    claim.getPolicy().getPolicyNumber(),
                    claim.getCustomer().getCustomerId(),
                    claim.getCustomer().getFullName(),
                    claim.getClaimDate(),
                    claim.getClaimAmount(),
                    claim.getDescription(),
                    compliance.policyValidity(),
                    compliance.premiumCompliance(),
                    compliance.paymentDefault(),
                    compliance.documentVerified(),
                    compliance.deterministicEligible()
            );

            AiClaimAssessmentOutput output = builder.build()
                    .prompt()
                    .system("You are a HealthDekho claims assessment assistant. "
                            + "Always inspect policy, payment, and document records via tools. "
                            + "You must never override deterministic compliance failures or authorize claim payouts.")
                    .user(userPrompt)
                    .tools(claimAssessmentTools)
                    .call()
                    .entity(AiClaimAssessmentOutput.class);

            if (output == null || output.summary() == null || output.summary().isBlank()) {
                return Optional.empty();
            }

            StringBuilder formatted = new StringBuilder(output.summary().trim());
            if (output.riskLevel() != null && !output.riskLevel().isBlank()) {
                formatted.append(" [Risk: ").append(output.riskLevel().trim().toUpperCase()).append("]");
            }
            if (output.keyObservations() != null && !output.keyObservations().isEmpty()) {
                formatted.append(" Key observations: ")
                        .append(String.join("; ", output.keyObservations().stream()
                                .filter(obs -> obs != null && !obs.isBlank())
                                .map(String::trim)
                                .toList()));
            }
            return Optional.of(formatted.toString());
        } catch (Exception ex) {
            log.warn("Spring AI claim assessment tool-calling failed for {}: {}",
                    claim.getClaimNumber(), ex.getMessage());
            return Optional.empty();
        }
    }

    private String buildDeterministicSummary(
            InsuranceClaim claim,
            ClaimComplianceService.ComplianceEvaluation compliance,
            boolean serviceFailure
    ) {
        String prefix = serviceFailure
                ? "AI assessment service unavailable; deterministic fallback summary generated. "
                : "";

        if (compliance.deterministicEligible()) {
            return prefix + "Policy (%s) and premium checks passed as of %s with verified documents; ready for controlled operations approval."
                    .formatted(claim.getPolicy().getPolicyNumber(), claim.getClaimDate());
        }

        String blockers = compliance.failureReasons().isEmpty()
                ? "One or more mandatory conditions failed."
                : String.join(" ", compliance.failureReasons());
        return prefix + "Claim cannot be approved because mandatory compliance gates failed: " + blockers;
    }

    public record ClaimAssessmentAdvice(
            String modelName,
            boolean fallbackUsed,
            String summary
    ) {
    }
}
