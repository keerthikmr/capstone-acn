package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.ClaimStatus;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record ClaimDecisionRequest(
        @NotNull(message = "Final claim status is required.")
        ClaimStatus finalStatus,

        @Size(max = 2000, message = "Decision reasons cannot exceed 2000 characters.")
        String decisionReasons
) {
}
