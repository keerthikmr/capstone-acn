package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.DocumentStatus;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public record ClaimSummaryDto(
        Long claimId,
        String claimNumber,
        String policyNumber,
        String policyName,
        Long customerId,
        String customerName,
        LocalDate claimDate,
        BigDecimal claimAmount,
        BigDecimal sumInsured,
        DocumentStatus documentStatus,
        boolean documentVerified,
        ClaimStatus claimStatus,
        Instant submittedAt
) {
}
