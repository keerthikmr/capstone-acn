package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PaymentStatus;

import java.math.BigDecimal;
import java.time.LocalDate;

public record PolicySearchResultDto(
        Long policyId,
        String policyNumber,
        String customerName,
        LocalDate dateOfBirth,
        String policyName,
        String policyType,
        LocalDate policyStartDate,
        LocalDate policyMaturityDate,
        BigDecimal totalPremiumPayable,
        PaymentStatus premiumPaymentStatus,
        BigDecimal totalPremiumPaid,
        BigDecimal remainingPremium
) {
}
