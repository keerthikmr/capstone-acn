package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PolicyType;

import java.math.BigDecimal;
import java.time.LocalDate;

public record PolicySearchResultDto(
        Long policyId,
        String policyNumber,
        String customerName,
        LocalDate dateOfBirth,
        String policyName,
        PolicyType policyType,
        LocalDate startDate,
        LocalDate maturityDate,
        BigDecimal totalPremiumPayable,
        PaymentStatus premiumPaymentStatus,
        BigDecimal totalPremiumPaid,
        BigDecimal remainingPremium,
        boolean customized,
        String customizationSummary
) {
}
