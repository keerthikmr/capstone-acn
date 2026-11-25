package com.healthdekho.ims.dto;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;

public record PaymentTransactionDto(
        Long paymentId,
        Long installmentId,
        Integer installmentNumber,
        String transactionReference,
        LocalDate paymentDate,
        BigDecimal amountPaid,
        BigDecimal penaltyAmount,
        String paymentMethod,
        Instant createdAt
) {
}
