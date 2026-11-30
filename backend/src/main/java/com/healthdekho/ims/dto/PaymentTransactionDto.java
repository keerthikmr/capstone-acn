package com.healthdekho.ims.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

public record PaymentTransactionDto(
        Long paymentId,
        Long installmentId,
        Integer installmentNumber,
        String receiptNumber,
        String transactionReference,
        LocalDate paymentDate,
        BigDecimal premiumPaid,
        BigDecimal penaltyPaid,
        String paymentMethod,
        LocalDateTime createdAt
) {
}
