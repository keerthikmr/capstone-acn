package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PolicyType;
import com.healthdekho.ims.entity.PremiumFrequency;

import java.math.BigDecimal;
import java.time.LocalDate;

public record CustomerPolicySummaryDto(
        Long policyId,
        String policyNumber,
        Long customerId,
        String customerName,
        String policyName,
        PolicyType policyType,
        Integer termMonths,
        LocalDate startDate,
        LocalDate maturityDate,
        PremiumFrequency premiumFrequency,
        BigDecimal premiumAmount,
        BigDecimal sumInsured,
        BigDecimal totalPremiumPayable,
        PolicyStatus status,
        boolean customized,
        String customizationSummary
) {
}
