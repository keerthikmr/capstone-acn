package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.PremiumComplianceStatus;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

public record ClaimDetailDto(
        Long claimId,
        String claimNumber,
        Long policyId,
        String policyNumber,
        String policyName,
        String policyType,
        LocalDate policyStartDate,
        LocalDate policyMaturityDate,
        String policyStatus,
        BigDecimal sumInsured,
        Long customerId,
        String customerName,
        LocalDate claimDate,
        BigDecimal claimAmount,
        String claimDescription,
        boolean documentsAttached,
        DocumentStatus documentStatus,
        boolean documentVerified,
        PremiumComplianceStatus premiumComplianceStatus,
        String aiAssessmentSummary,
        ClaimStatus claimStatus,
        String decisionReason,
        String approverId,
        LocalDateTime decisionTimestamp,
        LocalDateTime createdAt,
        ClaimAssessmentDto latestAssessment
) {
}
