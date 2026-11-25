package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyType;
import com.healthdekho.ims.entity.PremiumFrequency;

import java.math.BigDecimal;

public record InsuranceProductDto(
        Long productId,
        String productCode,
        String policyName,
        PolicyType policyType,
        Integer termMonths,
        PremiumFrequency premiumFrequency,
        BigDecimal premiumAmount,
        BigDecimal sumInsured,
        Integer minEntryAge,
        Integer maxEntryAge,
        boolean active
) {
}
