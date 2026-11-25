package com.healthdekho.ims.ai;

import java.util.List;

/**
 * Structured output schema requested from Spring AI ChatClient.
 */
public record AiRecommendationOutput(
        List<AiRecommendedProductItem> recommendations
) {
    public record AiRecommendedProductItem(
            String productCode,
            String suitability,
            String reason
    ) {
    }
}
