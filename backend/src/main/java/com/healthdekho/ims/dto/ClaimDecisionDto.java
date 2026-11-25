package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.ClaimStatus;

import java.time.Instant;

public record ClaimDecisionDto(
        Long decisionId,
        ClaimStatus finalStatus,
        String decisionReasons,
        String processingUserId,
        Instant decisionTimestamp
) {
}
