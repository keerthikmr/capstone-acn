package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PolicyType;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record PolicyPaymentDetailsDto(
        Long policyId,
        String policyNumber,
        String customerName,
        String policyName,
        PolicyType policyType,
        Integer termMonths,
        LocalDate startDate,
        LocalDate maturityDate,
        PolicyStatus policyStatus,
        BigDecimal totalPremiumPayable,
        BigDecimal totalPenaltyAmount,
        BigDecimal totalPremiumPaid,
        BigDecimal totalRemainingAmount,
        boolean customized,
        String customizationSummary,
        List<InstallmentDto> installments,
        List<PaymentTransactionDto> paymentHistory
) {
}
