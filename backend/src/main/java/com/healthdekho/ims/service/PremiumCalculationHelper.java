package com.healthdekho.ims.service;

import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PremiumInstallment;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;

/**
 * Deterministic financial and status calculation helpers for policies and premium installments.
 */
final class PremiumCalculationHelper {

    static final BigDecimal LATE_PENALTY_RATE = new BigDecimal("0.10");

    private PremiumCalculationHelper() {
    }

    static BigDecimal calculateInstallmentOutstanding(PremiumInstallment installment) {
        return installment.getScheduledAmount()
                .add(installment.getPenaltyAmount())
                .subtract(installment.getPaidAmount())
                .max(BigDecimal.ZERO);
    }

    static BigDecimal calculatePotentialPenalty(PremiumInstallment installment, LocalDate paymentDate) {
        if (installment.getPaymentStatus() == PaymentStatus.PAID) {
            return BigDecimal.ZERO;
        }
        if (!paymentDate.isAfter(installment.getGracePeriodEndDate())) {
            return BigDecimal.ZERO;
        }
        if (installment.getPenaltyAmount().compareTo(BigDecimal.ZERO) > 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal unpaidPrincipal = installment.getScheduledAmount()
                .subtract(installment.getPaidAmount())
                .max(BigDecimal.ZERO);
        return unpaidPrincipal.multiply(LATE_PENALTY_RATE).setScale(2, RoundingMode.HALF_UP);
    }

    static PaymentStatus resolveEffectiveStatus(PremiumInstallment installment, LocalDate referenceDate) {
        BigDecimal outstanding = calculateInstallmentOutstanding(installment);
        if (installment.getPaymentStatus() == PaymentStatus.PAID || outstanding.compareTo(BigDecimal.ZERO) == 0) {
            return PaymentStatus.PAID;
        }
        if (referenceDate.isAfter(installment.getGracePeriodEndDate())) {
            return PaymentStatus.OVERDUE;
        }
        if (installment.getPaidAmount().compareTo(BigDecimal.ZERO) > 0) {
            return PaymentStatus.PARTIALLY_PAID;
        }
        return PaymentStatus.PENDING;
    }

    static PaymentStatus resolvePolicyPaymentStatus(
            CustomerPolicy policy,
            List<PremiumInstallment> installments,
            LocalDate referenceDate
    ) {
        if (policy.getStatus() == PolicyStatus.FULLY_PAID) {
            return PaymentStatus.PAID;
        }
        if (installments.isEmpty()) {
            return PaymentStatus.PENDING;
        }

        List<PaymentStatus> statuses = installments.stream()
                .map(inst -> resolveEffectiveStatus(inst, referenceDate))
                .toList();

        boolean allPaid = statuses.stream().allMatch(status -> status == PaymentStatus.PAID);
        BigDecimal totalPaid = sumPaidAmount(installments);
        if (allPaid && totalPaid.compareTo(policy.getTotalPremiumPayable()) >= 0) {
            return PaymentStatus.PAID;
        }
        if (statuses.stream().anyMatch(status -> status == PaymentStatus.OVERDUE)) {
            return PaymentStatus.OVERDUE;
        }
        if (totalPaid.compareTo(BigDecimal.ZERO) > 0) {
            return PaymentStatus.PARTIALLY_PAID;
        }
        return PaymentStatus.PENDING;
    }

    static BigDecimal sumPaidAmount(List<PremiumInstallment> installments) {
        return installments.stream()
                .map(PremiumInstallment::getPaidAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    static BigDecimal sumPenaltyAmount(List<PremiumInstallment> installments) {
        return installments.stream()
                .map(PremiumInstallment::getPenaltyAmount)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    static BigDecimal calculateRemainingPolicyBalance(
            CustomerPolicy policy,
            List<PremiumInstallment> installments
    ) {
        BigDecimal totalPenalty = sumPenaltyAmount(installments);
        BigDecimal totalPaid = sumPaidAmount(installments);
        return policy.getTotalPremiumPayable()
                .add(totalPenalty)
                .subtract(totalPaid)
                .max(BigDecimal.ZERO);
    }
}
