package com.healthdekho.ims.service;

import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PremiumInstallment;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

class PremiumCalculationHelperTest {

    @Test
    @DisplayName("PAY-04: Verifies deterministic installment and policy payment status transitions and penalty guards")
    void verifiesInstallmentAndPolicyStatusAndPenaltyRules() {
        CustomerPolicy policy = new CustomerPolicy();
        policy.setPolicyStatus(PolicyStatus.ACTIVE);
        policy.setTotalPremiumPayable(new BigDecimal("2000.00"));

        LocalDate dueDate = LocalDate.of(2026, 11, 20);
        LocalDate graceEnd = LocalDate.of(2026, 12, 20);

        PremiumInstallment pending = installment(1L, dueDate, graceEnd, "1000.00", "0.00", PaymentStatus.PENDING);
        PremiumInstallment partial = installment(2L, dueDate, graceEnd, "1000.00", "400.00", PaymentStatus.PARTIALLY_PAID);
        PremiumInstallment paid = installment(3L, dueDate, graceEnd, "1000.00", "1000.00", PaymentStatus.PAID);

        assertThat(PremiumCalculationHelper.calculatePotentialPenalty(paid, BigDecimal.ZERO, graceEnd.plusDays(5)))
                .isEqualByComparingTo("0.00");
        assertThat(PremiumCalculationHelper.calculatePotentialPenalty(pending, BigDecimal.ZERO, graceEnd))
                .isEqualByComparingTo("0.00");
        assertThat(PremiumCalculationHelper.calculatePotentialPenalty(partial, new BigDecimal("60.00"), graceEnd.plusDays(5)))
                .isEqualByComparingTo("0.00");
        assertThat(PremiumCalculationHelper.calculatePotentialPenalty(partial, BigDecimal.ZERO, graceEnd.plusDays(1)))
                .isEqualByComparingTo("60.00");

        PremiumInstallment zeroBalancePending = installment(4L, dueDate, graceEnd, "1000.00", "1000.00", PaymentStatus.PARTIALLY_PAID);
        assertThat(PremiumCalculationHelper.resolveEffectiveStatus(paid, BigDecimal.ZERO, dueDate))
                .isEqualTo(PaymentStatus.PAID);
        assertThat(PremiumCalculationHelper.resolveEffectiveStatus(zeroBalancePending, BigDecimal.ZERO, dueDate))
                .isEqualTo(PaymentStatus.PAID);
        assertThat(PremiumCalculationHelper.resolveEffectiveStatus(pending, BigDecimal.ZERO, graceEnd.plusDays(1)))
                .isEqualTo(PaymentStatus.OVERDUE);
        assertThat(PremiumCalculationHelper.resolveEffectiveStatus(partial, BigDecimal.ZERO, graceEnd))
                .isEqualTo(PaymentStatus.PARTIALLY_PAID);
        assertThat(PremiumCalculationHelper.resolveEffectiveStatus(pending, BigDecimal.ZERO, dueDate))
                .isEqualTo(PaymentStatus.PENDING);

        assertThat(PremiumCalculationHelper.resolvePolicyPaymentStatus(policy, List.of(), Map.of(), dueDate))
                .isEqualTo(PaymentStatus.PENDING);
        assertThat(PremiumCalculationHelper.resolvePolicyPaymentStatus(policy, List.of(pending), Map.of(), dueDate))
                .isEqualTo(PaymentStatus.PENDING);
        assertThat(PremiumCalculationHelper.resolvePolicyPaymentStatus(policy, List.of(partial), Map.of(), dueDate))
                .isEqualTo(PaymentStatus.PARTIALLY_PAID);
        assertThat(PremiumCalculationHelper.resolvePolicyPaymentStatus(policy, List.of(pending), Map.of(), graceEnd.plusDays(1)))
                .isEqualTo(PaymentStatus.OVERDUE);
        assertThat(PremiumCalculationHelper.resolvePolicyPaymentStatus(policy, List.of(paid), Map.of(), dueDate))
                .isEqualTo(PaymentStatus.PARTIALLY_PAID);
        assertThat(PremiumCalculationHelper.resolvePolicyPaymentStatus(policy, List.of(paid, paid), Map.of(), dueDate))
                .isEqualTo(PaymentStatus.PAID);
        assertThat(PremiumCalculationHelper.isPolicyFullyPaid(policy, List.of(paid, paid), Map.of(), dueDate))
                .isTrue();
    }

    private PremiumInstallment installment(
            Long id, LocalDate due, LocalDate grace, String premium, String paid, PaymentStatus status
    ) {
        PremiumInstallment inst = new PremiumInstallment();
        inst.setInstallmentId(id);
        inst.setDueDate(due);
        inst.setGracePeriodEndDate(grace);
        inst.setPremiumAmount(new BigDecimal(premium));
        inst.setPenaltyAmount(BigDecimal.ZERO);
        inst.setAmountPaid(new BigDecimal(paid));
        inst.setPaymentStatus(status);
        return inst;
    }
}
