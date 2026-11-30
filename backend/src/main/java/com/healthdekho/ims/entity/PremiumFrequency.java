package com.healthdekho.ims.entity;

/**
 * Premium billing frequency options with interval mapping.
 */
public enum PremiumFrequency {
    MONTHLY,
    QUARTERLY,
    HALF_YEARLY,
    YEARLY;

    public int monthsPerInstallment() {
        return switch (this) {
            case MONTHLY -> 1;
            case QUARTERLY -> 3;
            case HALF_YEARLY -> 6;
            case YEARLY -> 12;
        };
    }

    public int installmentsPerYear() {
        return switch (this) {
            case MONTHLY -> 12;
            case QUARTERLY -> 4;
            case HALF_YEARLY -> 2;
            case YEARLY -> 1;
        };
    }
}
