package com.healthdekho.ims.entity;

/**
 * Premium billing frequency options with Java 21 switch-expression interval mapping.
 */
public enum PremiumFrequency {
    MONTHLY,
    QUARTERLY,
    HALF_YEARLY,
    YEARLY;

    /**
     * Returns the number of months covered by each installment for this frequency.
     */
    public int monthsPerInstallment() {
        return switch (this) {
            case MONTHLY -> 1;
            case QUARTERLY -> 3;
            case HALF_YEARLY -> 6;
            case YEARLY -> 12;
        };
    }
}
