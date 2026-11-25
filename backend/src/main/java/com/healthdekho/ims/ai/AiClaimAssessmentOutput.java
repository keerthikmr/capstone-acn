package com.healthdekho.ims.ai;

import java.util.List;

/**
 * Structured output schema returned by Spring AI when generating a claim assessment summary.
 */
public record AiClaimAssessmentOutput(
        String summary,
        String riskLevel,
        List<String> keyObservations
) {
}
