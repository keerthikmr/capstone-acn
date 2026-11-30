package com.healthdekho.ims.service;

import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PremiumInstallment;
import com.healthdekho.ims.entity.PremiumPayment;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Deterministic financial and status calculation helpers for policies and premium installments.
 */
public final class PremiumCalculationHelper {

    static final BigDecimal LATE_PENALTY_RATE = new BigDecimal("0.10");

    private PremiumCalculationHelper() {
    }

    public static Map<Long, BigDecimal> aggregateRecordedPenalties(List<PremiumPayment> payments) {
        return payments.stream()
                .collect(Collectors.groupingBy(
                        p -> p.getInstallment().getInstallmentId(),
                        Collectors.reducing(BigDecimal.ZERO, PremiumPayment::getPenaltyPaid, BigDecimal::add)
                ));
    }

    public static BigDecimal getRecordedPenalty(PremiumInstallment installment, Map<Long, BigDecimal> recordedPenalties) {
        BigDecimal fromPayments = recordedPenalties.getOrDefault(installment.getInstallmentId(), BigDecimal.ZERO);
        return installment.getPenaltyAmount().max(fromPayments);
    }

    public static BigDecimal calculateInstallmentOutstanding(PremiumInstallment installment, BigDecimal recordedPenalty) {
        return installment.getPremiumAmount()
                .add(recordedPenalty)
                .subtract(installment.getAmountPaid())
                .max(BigDecimal.ZERO);
    }

    static BigDecimal calculatePotentialPenalty(
            PremiumInstallment installment,
            BigDecimal recordedPenalty,
            LocalDate paymentDate
    ) {
        if (installment.getPaymentStatus() == PaymentStatus.PAID) {
            return BigDecimal.ZERO;
        }
        if (!paymentDate.isAfter(installment.getGracePeriodEndDate())) {
            return BigDecimal.ZERO;
        }
        if (recordedPenalty.compareTo(BigDecimal.ZERO) > 0) {
            return BigDecimal.ZERO;
        }
        BigDecimal unpaidPrincipal = installment.getPremiumAmount()
                .subtract(installment.getAmountPaid())
                .max(BigDecimal.ZERO);
        return unpaidPrincipal.multiply(LATE_PENALTY_RATE).setScale(2, RoundingMode.HALF_UP);
    }

    static PaymentStatus resolveEffectiveStatus(
            PremiumInstallment installment,
            BigDecimal recordedPenalty,
            LocalDate referenceDate
    ) {
        BigDecimal outstanding = calculateInstallmentOutstanding(installment, recordedPenalty);
        if (installment.getPaymentStatus() == PaymentStatus.PAID || outstanding.compareTo(BigDecimal.ZERO) == 0) {
            return PaymentStatus.PAID;
        }
        if (referenceDate.isAfter(installment.getGracePeriodEndDate())) {
            return PaymentStatus.OVERDUE;
        }
        if (installment.getAmountPaid().compareTo(BigDecimal.ZERO) > 0) {
            return PaymentStatus.PARTIALLY_PAID;
        }
        return PaymentStatus.PENDING;
    }

    static boolean isPolicyFullyPaid(
            CustomerPolicy policy,
            List<PremiumInstallment> installments,
            Map<Long, BigDecimal> recordedPenalties,
            LocalDate referenceDate
    ) {
        if (installments.isEmpty()) {
            return false;
        }
        boolean allPaid = installments.stream()
                .map(inst -> resolveEffectiveStatus(inst, getRecordedPenalty(inst, recordedPenalties), referenceDate))
                .allMatch(status -> status == PaymentStatus.PAID);
        BigDecimal totalPaid = sumPaidAmount(installments);
        return allPaid && totalPaid.compareTo(policy.getTotalPremiumPayable()) >= 0;
    }

    static PaymentStatus resolvePolicyPaymentStatus(
            CustomerPolicy policy,
            List<PremiumInstallment> installments,
            Map<Long, BigDecimal> recordedPenalties,
            LocalDate referenceDate
    ) {
        if (installments.isEmpty()) {
            return PaymentStatus.PENDING;
        }

        List<PaymentStatus> statuses = installments.stream()
                .map(inst -> resolveEffectiveStatus(inst, getRecordedPenalty(inst, recordedPenalties), referenceDate))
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
                .map(PremiumInstallment::getAmountPaid)
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    static BigDecimal sumPenaltyAmount(
            List<PremiumInstallment> installments,
            Map<Long, BigDecimal> recordedPenalties
    ) {
        return installments.stream()
                .map(inst -> getRecordedPenalty(inst, recordedPenalties))
                .reduce(BigDecimal.ZERO, BigDecimal::add);
    }

    static BigDecimal calculateRemainingPolicyBalance(
            CustomerPolicy policy,
            List<PremiumInstallment> installments,
            Map<Long, BigDecimal> recordedPenalties
    ) {
        BigDecimal totalPenalty = sumPenaltyAmount(installments, recordedPenalties);
        BigDecimal totalPaid = sumPaidAmount(installments);
        return policy.getTotalPremiumPayable()
                .add(totalPenalty)
                .subtract(totalPaid)
                .max(BigDecimal.ZERO);
    }
}
