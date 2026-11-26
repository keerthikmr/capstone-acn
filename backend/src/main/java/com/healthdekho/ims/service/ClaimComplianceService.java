package com.healthdekho.ims.service;

import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.InsuranceClaim;
import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PolicyValidityStatus;
import com.healthdekho.ims.entity.PremiumComplianceStatus;
import com.healthdekho.ims.entity.PremiumInstallment;
import com.healthdekho.ims.entity.PremiumPayment;
import com.healthdekho.ims.repository.PremiumInstallmentRepository;
import com.healthdekho.ims.repository.PremiumPaymentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Authoritative deterministic compliance evaluator for FE-1 mandatory claim approval gates.
 */
@Service
public class ClaimComplianceService {

    private final PremiumInstallmentRepository installmentRepository;
    private final PremiumPaymentRepository paymentRepository;

    public ClaimComplianceService(
            PremiumInstallmentRepository installmentRepository,
            PremiumPaymentRepository paymentRepository
    ) {
        this.installmentRepository = installmentRepository;
        this.paymentRepository = paymentRepository;
    }

    @Transactional(readOnly = true)
    public ComplianceEvaluation evaluate(InsuranceClaim claim) {
        return evaluate(
                claim.getPolicy(),
                claim.getClaimDate(),
                claim.getClaimAmount(),
                claim.getDocumentStatus(),
                claim.isDocumentVerified()
        );
    }

    @Transactional(readOnly = true)
    public ComplianceEvaluation evaluate(
            CustomerPolicy policy,
            LocalDate claimDate,
            BigDecimal claimAmount,
            DocumentStatus documentStatus,
            boolean documentVerifiedFlag
    ) {
        List<String> passedChecks = new ArrayList<>();
        List<String> failureReasons = new ArrayList<>();

        // 1. Policy Validity on Claim Date
        boolean activeStatus = policy.getStatus() == PolicyStatus.ACTIVE
                || policy.getStatus() == PolicyStatus.FULLY_PAID;
        boolean withinCoverageWindow = claimDate != null
                && !claimDate.isBefore(policy.getStartDate())
                && !claimDate.isAfter(policy.getMaturityDate());
        boolean policyValid = activeStatus && withinCoverageWindow;

        if (!activeStatus) {
            failureReasons.add("Policy %s has status %s and is not active for claims."
                    .formatted(policy.getPolicyNumber(), policy.getStatus()));
        } else if (!withinCoverageWindow) {
            failureReasons.add("Claim date %s falls outside policy coverage period (%s to %s)."
                    .formatted(claimDate, policy.getStartDate(), policy.getMaturityDate()));
        } else {
            passedChecks.add("Policy %s is valid (%s) on claim date %s."
                    .formatted(policy.getPolicyNumber(), policy.getStatus(), claimDate));
        }

        // 2. Claim Amount vs Sum Insured
        boolean amountWithinSumInsured = claimAmount != null
                && claimAmount.compareTo(BigDecimal.ZERO) > 0
                && claimAmount.compareTo(policy.getSumInsured()) <= 0;
        if (!amountWithinSumInsured) {
            failureReasons.add("Requested claim amount (%.2f) exceeds policy sum insured (%.2f)."
                    .formatted(claimAmount != null ? claimAmount : BigDecimal.ZERO, policy.getSumInsured()));
        } else {
            passedChecks.add("Requested claim amount (%.2f) is within sum insured (%.2f)."
                    .formatted(claimAmount, policy.getSumInsured()));
        }

        // 3. Premium Compliance & Payment Default as of Claim Date
        List<PremiumInstallment> installments = installmentRepository
                .findByPolicyPolicyIdOrderByInstallmentNumberAsc(policy.getPolicyId());
        List<PremiumPayment> payments = paymentRepository
                .findByInstallmentPolicyPolicyIdOrderByPaymentDateDescPaymentIdDesc(policy.getPolicyId());
        Map<Long, BigDecimal> recordedPenalties = PremiumCalculationHelper.aggregateRecordedPenalties(payments);

        List<Integer> unpaidDueInstallments = new ArrayList<>();
        List<Integer> overdueInstallments = new ArrayList<>();
        BigDecimal unpaidDueTotal = BigDecimal.ZERO;

        if (installments.isEmpty()) {
            failureReasons.add("No premium installment schedule exists for policy " + policy.getPolicyNumber() + ".");
        } else if (claimDate != null) {
            for (PremiumInstallment installment : installments) {
                BigDecimal recordedPenalty = PremiumCalculationHelper.getRecordedPenalty(installment, recordedPenalties);
                BigDecimal outstanding = PremiumCalculationHelper.calculateInstallmentOutstanding(installment, recordedPenalty);
                boolean hasOutstanding = installment.getPaymentStatus() != PaymentStatus.PAID
                        || outstanding.compareTo(BigDecimal.ZERO) > 0;
                boolean dueOnOrBeforeClaim = !installment.getDueDate().isAfter(claimDate);

                if (dueOnOrBeforeClaim && hasOutstanding) {
                    unpaidDueInstallments.add(installment.getInstallmentNumber());
                    unpaidDueTotal = unpaidDueTotal.add(outstanding);
                    if (claimDate.isAfter(installment.getGracePeriodEndDate())
                            || installment.getPaymentStatus() == PaymentStatus.OVERDUE) {
                        overdueInstallments.add(installment.getInstallmentNumber());
                    }
                } else if (installment.getPaymentStatus() == PaymentStatus.OVERDUE && hasOutstanding) {
                    overdueInstallments.add(installment.getInstallmentNumber());
                }
            }
        }

        boolean premiumCompliant = !installments.isEmpty() && unpaidDueInstallments.isEmpty() && overdueInstallments.isEmpty();
        boolean paymentDefault = installments.isEmpty() || !unpaidDueInstallments.isEmpty() || !overdueInstallments.isEmpty();

        if (!premiumCompliant && !installments.isEmpty()) {
            if (!overdueInstallments.isEmpty()) {
                failureReasons.add("Payment default detected: overdue installment(s) %s with %.2f outstanding as of %s."
                        .formatted(overdueInstallments, unpaidDueTotal, claimDate));
            } else {
                failureReasons.add("Premium non-compliance: installment(s) %s due on or before %s remain unpaid (%.2f outstanding)."
                        .formatted(unpaidDueInstallments, claimDate, unpaidDueTotal));
            }
        } else if (premiumCompliant) {
            passedChecks.add("All premiums due on or before %s are paid with zero overdue or outstanding balance."
                    .formatted(claimDate));
        }

        // 4. Document Availability & Verification
        boolean docsAvailable = documentStatus == DocumentStatus.AVAILABLE || documentStatus == DocumentStatus.VERIFIED;
        boolean docsVerified = documentStatus == DocumentStatus.VERIFIED || (docsAvailable && documentVerifiedFlag);
        if (!docsAvailable) {
            failureReasons.add("Mandatory supporting documents are marked as unavailable.");
        } else if (!docsVerified) {
            failureReasons.add("Supporting documents are available but awaiting operations verification.");
        } else {
            passedChecks.add("Mandatory supporting documents are available and verified.");
        }

        boolean deterministicEligible = policyValid
                && amountWithinSumInsured
                && premiumCompliant
                && !paymentDefault
                && docsVerified;

        List<String> combinedReasons = new ArrayList<>(failureReasons);
        combinedReasons.addAll(passedChecks);

        return new ComplianceEvaluation(
                premiumCompliant ? PremiumComplianceStatus.COMPLIANT : PremiumComplianceStatus.NON_COMPLIANT,
                paymentDefault,
                policyValid ? PolicyValidityStatus.VALID : PolicyValidityStatus.INVALID,
                docsVerified,
                amountWithinSumInsured,
                deterministicEligible,
                List.copyOf(failureReasons),
                List.copyOf(passedChecks),
                String.join(" ", combinedReasons)
        );
    }

    public record ComplianceEvaluation(
            PremiumComplianceStatus premiumCompliance,
            boolean paymentDefault,
            PolicyValidityStatus policyValidity,
            boolean documentVerified,
            boolean amountWithinSumInsured,
            boolean deterministicEligible,
            List<String> failureReasons,
            List<String> passedChecks,
            String summaryText
    ) {
    }
}
