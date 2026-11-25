package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyType;
import com.healthdekho.ims.entity.PremiumFrequency;

import java.math.BigDecimal;

public record RecommendationItemDto(
        Long recommendationItemId,
        Long productId,
        String productCode,
        String policyName,
        PolicyType policyType,
        Integer termMonths,
        BigDecimal sumInsured,
        PremiumFrequency premiumFrequency,
        BigDecimal premiumAmount,
        Integer rankOrder,
        String recommendationReason,
        String suitability,
        boolean selectedForRegistration
) {
}
