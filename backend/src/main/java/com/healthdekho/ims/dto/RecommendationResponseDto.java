package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyType;

import java.time.Instant;
import java.util.List;

public record RecommendationResponseDto(
        Long recommendationRequestId,
        Long customerId,
        String customerName,
        Integer calculatedAge,
        String insuranceGoals,
        String preferredTerm,
        PolicyType preferredPolicyType,
        String modelName,
        String modelVersion,
        String promptVersion,
        Instant requestedAt,
        List<RecommendationItemDto> recommendations
) {
}
