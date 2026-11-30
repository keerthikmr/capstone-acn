package com.healthdekho.ims.entity;

/**
 * Lifecycle status of a customer's registered insurance policy (strictly aligned with DB check constraint).
 */
public enum PolicyStatus {
    ACTIVE,
    LAPSED,
    MATURED
}
