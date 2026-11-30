package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.InstallmentDto;
import com.healthdekho.ims.dto.InstallmentPaymentRequestItem;
import com.healthdekho.ims.dto.PaymentTransactionDto;
import com.healthdekho.ims.dto.PolicyPaymentDetailsDto;
import com.healthdekho.ims.dto.PremiumPaymentRequest;
import com.healthdekho.ims.dto.PremiumPaymentResultDto;
import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PremiumInstallment;
import com.healthdekho.ims.entity.PremiumPayment;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.PremiumInstallmentRepository;
import com.healthdekho.ims.repository.PremiumPaymentRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Manages premium installment schedules, late-grace penalties, and payment transactions.
 */
@Service
public class PaymentService {

    private static final Set<String> SUPPORTED_PAYMENT_METHODS = Set.of("UPI", "CARD", "NET_BANKING", "BANK_TRANSFER");

    private final CustomerPolicyRepository customerPolicyRepository;
    private final PremiumInstallmentRepository installmentRepository;
    private final PremiumPaymentRepository paymentRepository;

    public PaymentService(
            CustomerPolicyRepository customerPolicyRepository,
            PremiumInstallmentRepository installmentRepository,
            PremiumPaymentRepository paymentRepository
    ) {
        this.customerPolicyRepository = customerPolicyRepository;
        this.installmentRepository = installmentRepository;
        this.paymentRepository = paymentRepository;
    }

    @Transactional(readOnly = true)
    public PolicyPaymentDetailsDto getPolicyPaymentDetails(String policyNumber, AuthenticatedUser user) {
        CustomerPolicy policy = loadAuthorizedPolicy(policyNumber, user);
        return buildPolicyPaymentDetails(policy, LocalDate.now());
    }

    @Transactional
    public PremiumPaymentResultDto processPayments(PremiumPaymentRequest request, AuthenticatedUser user) {
        CustomerPolicy policy = loadAuthorizedPolicy(request.policyNumber(), user);
        if (policy.getPolicyStatus() == PolicyStatus.LAPSED) {
            throw new BusinessValidationException(
                    "Cannot process premium payments for lapsed policy " + policy.getPolicyNumber() + "."
            );
        }

        String normalizedMethod = request.paymentMethod().trim().toUpperCase();
        if (!SUPPORTED_PAYMENT_METHODS.contains(normalizedMethod)) {
            throw new BusinessValidationException(
                    "Unsupported payment method '%s'. Supported methods: UPI, CARD, NET_BANKING, BANK_TRANSFER."
                            .formatted(request.paymentMethod())
            );
        }

        LocalDate paymentDate = request.paymentDate() != null ? request.paymentDate() : LocalDate.now();
        List<PremiumInstallment> allInstallments = installmentRepository
                .findByPolicyPolicyIdOrderByInstallmentNumberAsc(policy.getPolicyId());
        List<PremiumPayment> existingPayments = paymentRepository
                .findByInstallmentPolicyPolicyIdOrderByPaymentDateDescPaymentIdDesc(policy.getPolicyId());
        Map<Long, BigDecimal> recordedPenalties = new HashMap<>(
                PremiumCalculationHelper.aggregateRecordedPenalties(existingPayments)
        );

        Map<Long, PremiumInstallment> installmentMap = allInstallments.stream()
                .collect(Collectors.toMap(PremiumInstallment::getInstallmentId, Function.identity()));

        Set<Long> seenInstallmentIds = new HashSet<>();
        Map<Long, InstallmentPaymentRequestItem> requestedById = new java.util.LinkedHashMap<>();
        for (InstallmentPaymentRequestItem item : request.installments()) {
            if (!seenInstallmentIds.add(item.installmentId())) {
                throw new BusinessValidationException(
                        "Duplicate installment selection detected for installment ID: " + item.installmentId());
            }
            if (!installmentMap.containsKey(item.installmentId())) {
                throw new ResourceNotFoundException(
                        "Installment ID %d does not belong to policy %s."
                                .formatted(item.installmentId(), policy.getPolicyNumber())
                );
            }
            requestedById.put(item.installmentId(), item);
        }

        validateSequentialInstallmentOrder(allInstallments, recordedPenalties, requestedById, paymentDate);

        List<PaymentTransactionDto> createdTransactions = new ArrayList<>();
        for (PremiumInstallment installment : allInstallments) {
            InstallmentPaymentRequestItem item = requestedById.get(installment.getInstallmentId());
            if (item == null) {
                continue;
            }
            PaymentTransactionDto txDto = applyInstallmentPayment(
                    installment,
                    recordedPenalties,
                    item.amount(),
                    paymentDate,
                    normalizedMethod
            );
            createdTransactions.add(txDto);
        }

        PolicyPaymentDetailsDto updatedDetails = buildPolicyPaymentDetails(policy, paymentDate);
        return new PremiumPaymentResultDto(
                policy.getPolicyNumber(),
                createdTransactions,
                updatedDetails,
                "Recorded %d premium payment transaction(s) for policy %s."
                        .formatted(createdTransactions.size(), policy.getPolicyNumber())
        );
    }

    private void validateSequentialInstallmentOrder(
            List<PremiumInstallment> allInstallments,
            Map<Long, BigDecimal> recordedPenalties,
            Map<Long, InstallmentPaymentRequestItem> requestedById,
            LocalDate paymentDate
    ) {
        Integer blockingInstallmentNumber = null;
        boolean blockingIsPartial = false;

        for (PremiumInstallment installment : allInstallments) {
            if (installment.getPaymentStatus() == PaymentStatus.PAID) {
                continue;
            }

            BigDecimal recordedPenalty = PremiumCalculationHelper.getRecordedPenalty(installment, recordedPenalties);
            BigDecimal newlyAssessedPenalty = PremiumCalculationHelper.calculatePotentialPenalty(
                    installment, recordedPenalty, paymentDate
            );
            BigDecimal effectivePenalty = recordedPenalty.add(newlyAssessedPenalty);
            BigDecimal outstandingBeforePayment = installment.getPremiumAmount()
                    .add(effectivePenalty)
                    .subtract(installment.getAmountPaid())
                    .max(BigDecimal.ZERO);

            if (outstandingBeforePayment.compareTo(BigDecimal.ZERO) == 0) {
                continue;
            }

            InstallmentPaymentRequestItem selectedItem = requestedById.get(installment.getInstallmentId());
            if (selectedItem == null) {
                if (blockingInstallmentNumber == null) {
                    blockingInstallmentNumber = installment.getInstallmentNumber();
                    blockingIsPartial = false;
                }
                continue;
            }

            if (blockingInstallmentNumber != null) {
                String message = blockingIsPartial
                        ? "Installment #%d must be paid in full before paying future installment #%d."
                        : "Upcoming installment #%d must be paid before paying future installment #%d.";
                throw new BusinessValidationException(
                        message.formatted(blockingInstallmentNumber, installment.getInstallmentNumber())
                );
            }

            BigDecimal amountToPay = selectedItem.amount() != null ? selectedItem.amount() : outstandingBeforePayment;
            if (amountToPay.compareTo(outstandingBeforePayment) < 0) {
                blockingInstallmentNumber = installment.getInstallmentNumber();
                blockingIsPartial = true;
            }
        }
    }

    private PaymentTransactionDto applyInstallmentPayment(
            PremiumInstallment installment,
            Map<Long, BigDecimal> recordedPenalties,
            BigDecimal requestedAmount,
            LocalDate paymentDate,
            String paymentMethod
    ) {
        if (installment.getPaymentStatus() == PaymentStatus.PAID) {
            throw new BusinessValidationException(
                    "Installment #%d is already fully paid; duplicate payment is not permitted."
                            .formatted(installment.getInstallmentNumber())
            );
        }

        BigDecimal recordedPenalty = PremiumCalculationHelper.getRecordedPenalty(installment, recordedPenalties);
        BigDecimal newlyAssessedPenalty = PremiumCalculationHelper.calculatePotentialPenalty(
                installment, recordedPenalty, paymentDate
        );
        BigDecimal effectivePenalty = recordedPenalty.add(newlyAssessedPenalty);
        BigDecimal totalDueWithPenalty = installment.getPremiumAmount().add(effectivePenalty);
        BigDecimal outstandingBeforePayment = totalDueWithPenalty
                .subtract(installment.getAmountPaid())
                .max(BigDecimal.ZERO);

        if (outstandingBeforePayment.compareTo(BigDecimal.ZERO) == 0) {
            throw new BusinessValidationException(
                    "Installment #%d has no remaining balance."
                            .formatted(installment.getInstallmentNumber())
            );
        }

        BigDecimal amountToPay = requestedAmount != null ? requestedAmount : outstandingBeforePayment;
        if (amountToPay.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException("Payment amount must be greater than zero.");
        }
        if (amountToPay.compareTo(outstandingBeforePayment) > 0) {
            throw new BusinessValidationException(
                    "Payment amount (%.2f) exceeds outstanding balance (%.2f) for installment #%d."
                            .formatted(amountToPay, outstandingBeforePayment, installment.getInstallmentNumber())
            );
        }

        BigDecimal penaltyPaid = newlyAssessedPenalty;
        BigDecimal premiumPaid = amountToPay.subtract(penaltyPaid);
        if (premiumPaid.compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException(
                    "Payment amount (%.2f) must exceed the late penalty (%.2f) for installment #%d."
                            .formatted(amountToPay, penaltyPaid, installment.getInstallmentNumber())
            );
        }

        if (newlyAssessedPenalty.compareTo(BigDecimal.ZERO) > 0) {
            recordedPenalties.put(installment.getInstallmentId(), effectivePenalty);
        }

        BigDecimal updatedPaid = installment.getAmountPaid().add(amountToPay);
        installment.setPenaltyAmount(effectivePenalty);
        installment.setAmountPaid(updatedPaid);
        installment.setPaymentStatus(determinePostPaymentStatus(installment, totalDueWithPenalty, paymentDate));
        installmentRepository.save(installment);

        PremiumPayment payment = new PremiumPayment();
        payment.setInstallment(installment);
        payment.setReceiptNumber(generateReceiptNumber());
        payment.setTransactionReference(generateTransactionReference());
        payment.setPaymentDate(paymentDate);
        payment.setPremiumPaid(premiumPaid);
        payment.setPenaltyPaid(penaltyPaid);
        payment.setPaymentMethod(paymentMethod);
        PremiumPayment savedPayment = paymentRepository.save(payment);

        return toTransactionDto(savedPayment);
    }

    private PaymentStatus determinePostPaymentStatus(
            PremiumInstallment installment,
            BigDecimal totalDueWithPenalty,
            LocalDate paymentDate
    ) {
        if (installment.getAmountPaid().compareTo(totalDueWithPenalty) >= 0) {
            return PaymentStatus.PAID;
        }
        return switch (installment.getPaymentStatus()) {
            case PAID -> PaymentStatus.PAID;
            case PENDING, PARTIALLY_PAID, OVERDUE -> paymentDate.isAfter(installment.getGracePeriodEndDate())
                    ? PaymentStatus.OVERDUE
                    : PaymentStatus.PARTIALLY_PAID;
        };
    }

    private CustomerPolicy loadAuthorizedPolicy(String policyNumber, AuthenticatedUser user) {
        if (policyNumber == null || policyNumber.isBlank()) {
            throw new BusinessValidationException("Policy identifier is required.");
        }
        CustomerPolicy policy = customerPolicyRepository.findByPolicyNumberIgnoreCase(policyNumber.trim())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Policy not found for identifier: " + policyNumber.trim()));

        if (!user.isAdmin() && !policy.getCustomer().getCustomerId().equals(user.getCustomerId())) {
            throw new AccessDeniedException("You are not authorized to access policy " + policy.getPolicyNumber());
        }
        return policy;
    }

    private PolicyPaymentDetailsDto buildPolicyPaymentDetails(CustomerPolicy policy, LocalDate referenceDate) {
        List<PremiumInstallment> installments = installmentRepository
                .findByPolicyPolicyIdOrderByInstallmentNumberAsc(policy.getPolicyId());
        List<PremiumPayment> payments = paymentRepository
                .findByInstallmentPolicyPolicyIdOrderByPaymentDateDescPaymentIdDesc(policy.getPolicyId());
        Map<Long, BigDecimal> recordedPenalties = PremiumCalculationHelper.aggregateRecordedPenalties(payments);

        List<InstallmentDto> installmentDtos = installments.stream()
                .map(inst -> toInstallmentDto(inst, recordedPenalties, referenceDate))
                .toList();

        List<PaymentTransactionDto> paymentDtos = payments.stream()
                .map(this::toTransactionDto)
                .toList();

        BigDecimal totalPenalty = PremiumCalculationHelper.sumPenaltyAmount(installments, recordedPenalties);
        BigDecimal totalPaid = PremiumCalculationHelper.sumPaidAmount(installments);
        BigDecimal totalRemaining = PremiumCalculationHelper.calculateRemainingPolicyBalance(
                policy, installments, recordedPenalties
        );
        boolean fullyPaid = PremiumCalculationHelper.isPolicyFullyPaid(
                policy, installments, recordedPenalties, referenceDate
        );

        return new PolicyPaymentDetailsDto(
                policy.getPolicyId(),
                policy.getPolicyNumber(),
                policy.getCustomer().getCustomerName(),
                policy.getProduct().getPolicyName(),
                policy.getProduct().getPolicyType(),
                policy.getPolicyTermYears(),
                policy.getPolicyStartDate(),
                policy.getPolicyMaturityDate(),
                policy.getPolicyStatus(),
                fullyPaid,
                policy.getTotalPremiumPayable(),
                totalPenalty,
                totalPaid,
                totalRemaining,
                installmentDtos,
                paymentDtos
        );
    }

    private InstallmentDto toInstallmentDto(
            PremiumInstallment installment,
            Map<Long, BigDecimal> recordedPenalties,
            LocalDate referenceDate
    ) {
        BigDecimal recordedPenalty = PremiumCalculationHelper.getRecordedPenalty(installment, recordedPenalties);
        PaymentStatus effectiveStatus = PremiumCalculationHelper.resolveEffectiveStatus(
                installment, recordedPenalty, referenceDate
        );
        BigDecimal previewPenalty = PremiumCalculationHelper.calculatePotentialPenalty(
                installment, recordedPenalty, referenceDate
        );
        BigDecimal effectivePenalty = recordedPenalty.add(previewPenalty);
        BigDecimal outstanding = installment.getPremiumAmount()
                .add(effectivePenalty)
                .subtract(installment.getAmountPaid())
                .max(BigDecimal.ZERO);
        boolean overdue = effectiveStatus == PaymentStatus.OVERDUE;
        boolean eligible = effectiveStatus != PaymentStatus.PAID && outstanding.compareTo(BigDecimal.ZERO) > 0;

        return new InstallmentDto(
                installment.getInstallmentId(),
                installment.getInstallmentNumber(),
                YearMonth.from(installment.getDueDate()),
                installment.getDueDate(),
                installment.getGracePeriodEndDate(),
                installment.getPremiumAmount(),
                effectivePenalty,
                installment.getAmountPaid(),
                outstanding,
                effectiveStatus,
                overdue,
                eligible
        );
    }

    private PaymentTransactionDto toTransactionDto(PremiumPayment payment) {
        return new PaymentTransactionDto(
                payment.getPaymentId(),
                payment.getInstallment().getInstallmentId(),
                payment.getInstallment().getInstallmentNumber(),
                payment.getReceiptNumber(),
                payment.getTransactionReference(),
                payment.getPaymentDate(),
                payment.getPremiumPaid(),
                payment.getPenaltyPaid(),
                payment.getPaymentMethod(),
                payment.getCreatedAt()
        );
    }

    private synchronized String generateReceiptNumber() {
        long candidate = paymentRepository.findMaxPaymentId() + 1001;
        String receipt = "REC-%04d".formatted(candidate);
        while (paymentRepository.existsByReceiptNumberIgnoreCase(receipt)) {
            candidate++;
            receipt = "REC-%04d".formatted(candidate);
        }
        return receipt;
    }

    private synchronized String generateTransactionReference() {
        long candidate = paymentRepository.findMaxPaymentId() + 1001;
        String ref = "TXN-%04d".formatted(candidate);
        while (paymentRepository.existsByTransactionReferenceIgnoreCase(ref)) {
            candidate++;
            ref = "TXN-%04d".formatted(candidate);
        }
        return ref;
    }
}
