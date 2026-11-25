package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.DocumentStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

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
        DocumentStatus documentStatus,
        boolean documentVerified,
        ClaimStatus claimStatus,
        Instant submittedAt,
        ClaimAssessmentDto latestAssessment,
        List<ClaimAssessmentDto> assessments,
        List<ClaimDecisionDto> decisions
) {
}
