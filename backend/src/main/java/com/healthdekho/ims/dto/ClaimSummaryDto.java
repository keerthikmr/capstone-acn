package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.PremiumComplianceStatus;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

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
        boolean documentsAttached,
        DocumentStatus documentStatus,
        boolean documentVerified,
        PremiumComplianceStatus premiumComplianceStatus,
        ClaimStatus claimStatus,
        LocalDateTime createdAt
) {
}
