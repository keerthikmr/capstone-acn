package com.healthdekho.ims.dto;

import java.util.List;

public record PremiumPaymentResultDto(
        String policyNumber,
        List<PaymentTransactionDto> transactions,
        PolicyPaymentDetailsDto updatedPolicyDetails,
        String message
) {
}
