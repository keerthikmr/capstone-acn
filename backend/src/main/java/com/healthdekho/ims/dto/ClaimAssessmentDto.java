package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyValidityStatus;
import com.healthdekho.ims.entity.PremiumComplianceStatus;

import java.time.Instant;

public record ClaimAssessmentDto(
        Long assessmentId,
        PremiumComplianceStatus premiumCompliance,
        boolean paymentDefault,
        PolicyValidityStatus policyValidity,
        boolean documentVerified,
        boolean deterministicEligible,
        String validationReasons,
        String aiSummary,
        String modelName,
        String modelVersion,
        String promptVersion,
        boolean aiFallbackUsed,
        Instant assessedAt
) {
}
