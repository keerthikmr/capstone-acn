package com.healthdekho.ims.ai;

import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.InsuranceClaim;
import com.healthdekho.ims.entity.PremiumInstallment;
import com.healthdekho.ims.entity.PremiumPayment;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.InsuranceClaimRepository;
import com.healthdekho.ims.repository.PremiumInstallmentRepository;
import com.healthdekho.ims.repository.PremiumPaymentRepository;
import com.healthdekho.ims.service.ClaimComplianceService;
import com.healthdekho.ims.service.PremiumCalculationHelper;
import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * Read-only Spring AI tool callbacks allowing the claim advisor model to inspect
 * policy details, premium payment history, and supporting document verification state.
 */
@Component
public class ClaimAssessmentTools {

    private final CustomerPolicyRepository policyRepository;
    private final PremiumInstallmentRepository installmentRepository;
    private final PremiumPaymentRepository paymentRepository;
    private final InsuranceClaimRepository claimRepository;
    private final ClaimComplianceService complianceService;

    public ClaimAssessmentTools(
            CustomerPolicyRepository policyRepository,
            PremiumInstallmentRepository installmentRepository,
            PremiumPaymentRepository paymentRepository,
            InsuranceClaimRepository claimRepository,
            ClaimComplianceService complianceService
    ) {
        this.policyRepository = policyRepository;
        this.installmentRepository = installmentRepository;
        this.paymentRepository = paymentRepository;
        this.claimRepository = claimRepository;
        this.complianceService = complianceService;
    }

    @Tool(description = "Retrieve insurance policy details, coverage window, status, sum insured, and holder details by policy number.")
    @Transactional(readOnly = true)
    public PolicyToolSnapshot getPolicyDetails(
            @ToolParam(description = "Unique insurance policy number, e.g. HDK-2026-1001") String policyNumber
    ) {
        CustomerPolicy policy = policyRepository.findByPolicyNumberIgnoreCase(policyNumber)
                .orElseThrow(() -> new IllegalArgumentException("Policy not found: " + policyNumber));

        return new PolicyToolSnapshot(
                policy.getPolicyNumber(),
                policy.getProduct().getPolicyName(),
                policy.getProduct().getPolicyType(),
                policy.getCustomer().getCustomerId(),
                policy.getCustomer().getCustomerName(),
                policy.getPolicyStartDate().toString(),
                policy.getPolicyMaturityDate().toString(),
                policy.getPolicyStatus().name(),
                policy.getSumInsured(),
                policy.getTotalPremiumPayable(),
                "Standard plan"
        );
    }

    @Tool(description = "Retrieve premium installment schedule, payment transaction history, and deterministic due-date compliance as of the claim date.")
    @Transactional(readOnly = true)
    public PaymentComplianceToolSnapshot getPremiumPaymentHistory(
            @ToolParam(description = "Unique insurance policy number") String policyNumber,
            @ToolParam(description = "Claim date in YYYY-MM-DD format") String claimDateIso
    ) {
        CustomerPolicy policy = policyRepository.findByPolicyNumberIgnoreCase(policyNumber)
                .orElseThrow(() -> new IllegalArgumentException("Policy not found: " + policyNumber));
        LocalDate claimDate = LocalDate.parse(claimDateIso);

        List<PremiumInstallment> installments = installmentRepository
                .findByPolicyPolicyIdOrderByInstallmentNumberAsc(policy.getPolicyId());
        List<PremiumPayment> payments = paymentRepository
                .findByInstallmentPolicyPolicyIdOrderByPaymentDateDescPaymentIdDesc(policy.getPolicyId());
        Map<Long, BigDecimal> recordedPenalties = PremiumCalculationHelper.aggregateRecordedPenalties(payments);

        List<InstallmentSummary> dueUpToClaim = installments.stream()
                .filter(inst -> !inst.getDueDate().isAfter(claimDate))
                .map(inst -> new InstallmentSummary(
                        inst.getInstallmentNumber(),
                        inst.getDueDate().toString(),
                        inst.getGracePeriodEndDate().toString(),
                        inst.getPremiumAmount(),
                        PremiumCalculationHelper.getRecordedPenalty(inst, recordedPenalties),
                        inst.getAmountPaid(),
                        inst.getPaymentStatus().name()
                ))
                .toList();

        List<PaymentSummary> recentPayments = payments.stream()
                .limit(10)
                .map(p -> new PaymentSummary(
                        p.getReceiptNumber(),
                        p.getTransactionReference(),
                        p.getPaymentDate().toString(),
                        p.getPremiumPaid(),
                        p.getPenaltyPaid(),
                        p.getPaymentMethod()
                ))
                .toList();

        ClaimComplianceService.ComplianceEvaluation eval = complianceService.evaluate(
                policy, claimDate, policy.getSumInsured(),
                true, DocumentStatus.VERIFIED
        );

        return new PaymentComplianceToolSnapshot(
                policy.getPolicyNumber(),
                claimDate.toString(),
                eval.premiumCompliance().name(),
                eval.paymentDefault(),
                installments.size(),
                dueUpToClaim,
                recentPayments
        );
    }

    @Tool(description = "Retrieve supporting document availability and verification status for a claim number.")
    @Transactional(readOnly = true)
    public DocumentToolSnapshot getDocumentStatus(
            @ToolParam(description = "Unique claim number, e.g. CLM-1001") String claimNumber
    ) {
        InsuranceClaim claim = claimRepository.findByClaimNumberIgnoreCase(claimNumber)
                .orElseThrow(() -> new IllegalArgumentException("Claim not found: " + claimNumber));

        return new DocumentToolSnapshot(
                claim.getClaimNumber(),
                claim.isDocumentsAttached(),
                claim.getDocumentStatus().name(),
                claim.isDocumentVerified(),
                claim.getClaimStatus().name()
        );
    }

    public record PolicyToolSnapshot(
            String policyNumber,
            String policyName,
            String policyType,
            Long customerId,
            String customerName,
            String policyStartDate,
            String policyMaturityDate,
            String policyStatus,
            BigDecimal sumInsured,
            BigDecimal totalPremiumPayable,
            String coverageNotes
    ) {
    }

    public record InstallmentSummary(
            Integer installmentNumber,
            String dueDate,
            String gracePeriodEndDate,
            BigDecimal premiumAmount,
            BigDecimal penaltyAmount,
            BigDecimal amountPaid,
            String paymentStatus
    ) {
    }

    public record PaymentSummary(
            String receiptNumber,
            String transactionReference,
            String paymentDate,
            BigDecimal premiumPaid,
            BigDecimal penaltyPaid,
            String paymentMethod
    ) {
    }

    public record PaymentComplianceToolSnapshot(
            String policyNumber,
            String claimDate,
            String premiumCompliance,
            boolean paymentDefault,
            int totalScheduledInstallments,
            List<InstallmentSummary> installmentsDueOnOrBeforeClaimDate,
            List<PaymentSummary> recentPayments
    ) {
    }

    public record DocumentToolSnapshot(
            String claimNumber,
            boolean documentsAttached,
            String documentStatus,
            boolean documentVerified,
            String currentClaimStatus
    ) {
    }
}
