package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyType;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record RecommendationRequestDto(
        @PastOrPresent(message = "Date of birth cannot be in the future")
        LocalDate dateOfBirth,

        @Size(max = 1000, message = "Insurance goals must not exceed 1000 characters")
        String insuranceGoals,

        @Size(max = 50, message = "Preferred term must not exceed 50 characters")
        String preferredTerm,

        PolicyType preferredPolicyType,

        Long customerId
) {
    public RecommendationRequestDto(
            LocalDate dateOfBirth,
            String insuranceGoals,
            String preferredTerm,
            PolicyType preferredPolicyType
    ) {
        this(dateOfBirth, insuranceGoals, preferredTerm, preferredPolicyType, null);
    }
}
