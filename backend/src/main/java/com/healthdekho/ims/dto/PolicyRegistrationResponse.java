package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PremiumFrequency;

import java.math.BigDecimal;
import java.time.LocalDate;

public record PolicyRegistrationResponse(
        Long policyId,
        String policyNumber,
        String customerName,
        String policyName,
        String policyType,
        Integer policyTermYears,
        LocalDate policyStartDate,
        LocalDate policyMaturityDate,
        PremiumFrequency premiumFrequency,
        BigDecimal premiumAmount,
        BigDecimal sumInsured,
        BigDecimal totalPremiumPayable,
        PolicyStatus policyStatus,
        int installmentCount,
        String message
) {
}
