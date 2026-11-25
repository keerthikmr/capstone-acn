package com.healthdekho.ims.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;
import java.time.LocalDate;

public record ClaimRegistrationRequest(
        @NotBlank(message = "Policy identifier is required.")
        String policyNumber,

        @NotNull(message = "Claim date is required.")
        LocalDate claimDate,

        @NotNull(message = "Claim amount is required.")
        @DecimalMin(value = "0.01", message = "Claim amount must be greater than zero.")
        BigDecimal claimAmount,

        @NotBlank(message = "Claim description is required.")
        @Size(max = 2000, message = "Claim description cannot exceed 2000 characters.")
        String claimDescription,

        boolean supportingDocumentsAvailable
) {
}
