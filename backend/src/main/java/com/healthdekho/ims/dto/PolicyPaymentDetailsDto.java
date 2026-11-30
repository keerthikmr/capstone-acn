package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyStatus;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record PolicyPaymentDetailsDto(
        Long policyId,
        String policyNumber,
        String customerName,
        String policyName,
        String policyType,
        Integer policyTermYears,
        LocalDate policyStartDate,
        LocalDate policyMaturityDate,
        PolicyStatus policyStatus,
        boolean fullyPaid,
        BigDecimal totalPremiumPayable,
        BigDecimal totalPenaltyAmount,
        BigDecimal totalPremiumPaid,
        BigDecimal totalRemainingAmount,
        List<InstallmentDto> installments,
        List<PaymentTransactionDto> paymentHistory
) {
}
