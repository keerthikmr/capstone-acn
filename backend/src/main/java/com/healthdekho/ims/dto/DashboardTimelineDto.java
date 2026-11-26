package com.healthdekho.ims.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

public record DashboardTimelineDto(
        LocalDate asOfDate,
        int pastGraceCount,
        int inGraceCount,
        int upcomingDueCount,
        int maturitySoonCount,
        BigDecimal totalUrgentOutstanding,
        List<DashboardTimelineItemDto> items
) {
    public record DashboardTimelineItemDto(
            String id,
            String category,
            String stage,
            String severity,
            Long policyId,
            String policyNumber,
            String policyName,
            Long customerId,
            String customerName,
            Integer installmentNumber,
            LocalDate targetDate,
            LocalDate gracePeriodEndDate,
            BigDecimal amountDue,
            BigDecimal penaltyAmount,
            long daysDelta,
            String title,
            String detail
    ) {
    }
}
