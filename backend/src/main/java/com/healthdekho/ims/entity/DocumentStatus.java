package com.healthdekho.ims.entity;

/**
 * Verification status of supporting claim documents (strictly aligned with DB check constraint).
 */
public enum DocumentStatus {
    PENDING,
    VERIFIED,
    REJECTED
}
