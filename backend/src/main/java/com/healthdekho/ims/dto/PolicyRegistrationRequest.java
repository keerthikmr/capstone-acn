package com.healthdekho.ims.dto;

import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;

public record PolicyRegistrationRequest(
        @NotNull(message = "Insurance product selection is required")
        Long productId,

        LocalDate startDate,

        Long recommendationItemId,

        Long customerId,

        Boolean customized,

        PolicyCustomizationOptions customization
) {
    public PolicyRegistrationRequest(Long productId, LocalDate startDate, Long recommendationItemId) {
        this(productId, startDate, recommendationItemId, null, false, null);
    }

    public PolicyRegistrationRequest(Long productId, LocalDate startDate, Long recommendationItemId, Long customerId) {
        this(productId, startDate, recommendationItemId, customerId, false, null);
    }
}
