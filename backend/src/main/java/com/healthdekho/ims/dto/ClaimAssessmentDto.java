package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyValidityStatus;
import com.healthdekho.ims.entity.PremiumComplianceStatus;

import java.time.LocalDateTime;

public record ClaimAssessmentDto(
        PremiumComplianceStatus premiumComplianceStatus,
        boolean paymentDefault,
        PolicyValidityStatus policyValidity,
        boolean documentVerified,
        boolean deterministicEligible,
        String validationReasons,
        String aiAssessmentSummary,
        LocalDateTime assessedAt
) {
}
