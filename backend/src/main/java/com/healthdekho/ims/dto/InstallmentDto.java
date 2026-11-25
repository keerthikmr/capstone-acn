package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PaymentStatus;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;

public record InstallmentDto(
        Long installmentId,
        Integer installmentNumber,
        YearMonth billingPeriod,
        LocalDate dueDate,
        LocalDate gracePeriodEndDate,
        BigDecimal scheduledAmount,
        BigDecimal penaltyAmount,
        BigDecimal paidAmount,
        BigDecimal outstandingAmount,
        PaymentStatus paymentStatus,
        boolean overdue,
        boolean eligibleForPayment
) {
}
