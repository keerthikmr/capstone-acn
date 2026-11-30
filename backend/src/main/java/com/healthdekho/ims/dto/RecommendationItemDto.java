package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PremiumFrequency;

import java.math.BigDecimal;

public record RecommendationItemDto(
        Long recommendationId,
        Long productId,
        String productCode,
        String policyName,
        String policyType,
        Integer policyTermYears,
        BigDecimal sumInsured,
        PremiumFrequency premiumFrequency,
        BigDecimal premiumAmount,
        String recommendationReason,
        String suitabilityDescription,
        boolean selectedForRegistration
) {
}
