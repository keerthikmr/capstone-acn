package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.PolicyStatus;

public record PolicyDeregistrationResponse(
        Long policyId,
        String policyNumber,
        Long customerId,
        String customerName,
        String action,
        PolicyStatus policyStatus,
        String message
) {
}
