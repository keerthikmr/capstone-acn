package com.healthdekho.ims.entity;

/**
 * Premium compliance status evaluated for an insurance claim (strictly aligned with DB check constraint).
 */
public enum PremiumComplianceStatus {
    PENDING,
    COMPLIANT,
    NON_COMPLIANT
}
