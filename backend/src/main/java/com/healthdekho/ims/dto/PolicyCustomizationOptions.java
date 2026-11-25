package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PremiumFrequency;

import java.math.BigDecimal;
import java.util.List;

public record PolicyCustomizationOptions(
        Integer termMonths,
        PremiumFrequency premiumFrequency,
        BigDecimal sumInsured,
        String planOption,
        String deductibleOption,
        List<String> riders,
        String customPolicyName
) {
}
