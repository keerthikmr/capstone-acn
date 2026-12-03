package com.healthdekho.ims.dto;

import jakarta.validation.constraints.NotNull;

import java.time.LocalDate;

public record PolicyRegistrationRequest(
        @NotNull(message = "Insurance product selection is required")
        Long productId,

        LocalDate startDate,

        Long recommendationItemId,

        Long customerId
) {
    public PolicyRegistrationRequest(Long productId, LocalDate startDate, Long recommendationItemId) {
        this(productId, startDate, recommendationItemId, null);
    }
}
