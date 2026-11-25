package com.healthdekho.ims.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;

import java.time.LocalDate;
import java.util.List;

public record PremiumPaymentRequest(
        @NotBlank(message = "Policy number is required")
        String policyNumber,

        @NotBlank(message = "Payment method is required")
        String paymentMethod,

        LocalDate paymentDate,

        @NotEmpty(message = "At least one installment must be selected")
        @Valid
        List<InstallmentPaymentRequestItem> installments
) {
}
