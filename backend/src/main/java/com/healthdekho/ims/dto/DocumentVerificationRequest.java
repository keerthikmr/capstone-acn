package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.DocumentStatus;
import jakarta.validation.constraints.NotNull;

public record DocumentVerificationRequest(
        @NotNull(message = "Document status is required.")
        DocumentStatus documentStatus,

        boolean documentVerified
) {
}
