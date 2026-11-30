package com.healthdekho.ims.dto;

import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record RecommendationRequestDto(
        @PastOrPresent(message = "Date of birth cannot be in the future")
        LocalDate dateOfBirth,

        @Size(max = 500, message = "Customer goal must not exceed 500 characters")
        String customerGoal,

        @Size(max = 50, message = "Preferred term must not exceed 50 characters")
        String preferredTerm,

        @Size(max = 50, message = "Preferred policy type must not exceed 50 characters")
        String preferredPolicyType
) {
}
