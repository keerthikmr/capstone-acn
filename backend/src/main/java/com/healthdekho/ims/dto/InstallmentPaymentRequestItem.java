package com.healthdekho.ims.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

public record InstallmentPaymentRequestItem(
        @NotNull(message = "Installment ID is required")
        Long installmentId,

        @DecimalMin(value = "0.01", message = "Payment amount must be positive")
        BigDecimal amount
) {
}
