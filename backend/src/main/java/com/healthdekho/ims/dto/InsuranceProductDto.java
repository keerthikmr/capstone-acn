package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PremiumFrequency;

import java.math.BigDecimal;

public record InsuranceProductDto(
        Long productId,
        String productCode,
        String policyName,
        String policyType,
        Integer policyTermYears,
        PremiumFrequency premiumFrequency,
        BigDecimal premiumAmount,
        BigDecimal sumInsured,
        Integer minEntryAge,
        Integer maxEntryAge,
        boolean active
) {
}
