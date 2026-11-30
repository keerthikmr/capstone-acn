package com.healthdekho.ims.dto;

import java.time.LocalDateTime;
import java.util.List;

public record RecommendationResponseDto(
        Long recommendationId,
        Long customerId,
        String customerName,
        Integer customerAge,
        String customerGoal,
        String aiModel,
        LocalDateTime createdAt,
        List<RecommendationItemDto> recommendations
) {
}
