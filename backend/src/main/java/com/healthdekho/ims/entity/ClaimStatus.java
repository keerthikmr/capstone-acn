package com.healthdekho.ims.entity;

/**
 * Lifecycle status of an insurance claim (strictly aligned with DB check constraint).
 */
public enum ClaimStatus {
    SUBMITTED,
    PENDING_DOCUMENTS,
    PENDING_REVIEW,
    PENDING_APPROVAL,
    APPROVED,
    REJECTED
}
