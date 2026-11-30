package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.CustomerPolicySummaryDto;
import com.healthdekho.ims.dto.DashboardTimelineDto;
import com.healthdekho.ims.dto.PolicyDeregistrationResponse;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.dto.PolicyRegistrationResponse;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PremiumInstallment;
import com.healthdekho.ims.entity.PremiumPayment;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.DuplicatePolicyException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.CustomerRepository;
import com.healthdekho.ims.repository.InsuranceClaimRepository;
import com.healthdekho.ims.repository.InsuranceProductRepository;
import com.healthdekho.ims.repository.PremiumInstallmentRepository;
import com.healthdekho.ims.repository.PremiumPaymentRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.Period;
import java.time.Year;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Handles customer policy dashboard retrieval, timeline calculation, and deterministic policy registration.
 */
@Service
public class PolicyService {

    private final CustomerPolicyRepository customerPolicyRepository;
    private final CustomerRepository customerRepository;
    private final InsuranceProductRepository productRepository;
    private final PremiumInstallmentRepository installmentRepository;
    private final PremiumPaymentRepository paymentRepository;
    private final InsuranceClaimRepository claimRepository;

    public PolicyService(
            CustomerPolicyRepository customerPolicyRepository,
            CustomerRepository customerRepository,
            InsuranceProductRepository productRepository,
            PremiumInstallmentRepository installmentRepository,
            PremiumPaymentRepository paymentRepository,
            InsuranceClaimRepository claimRepository
    ) {
        this.customerPolicyRepository = customerPolicyRepository;
        this.customerRepository = customerRepository;
        this.productRepository = productRepository;
        this.installmentRepository = installmentRepository;
        this.paymentRepository = paymentRepository;
        this.claimRepository = claimRepository;
    }

    @Transactional(readOnly = true)
    public List<CustomerPolicySummaryDto> getCustomerDashboardPolicies(Long customerId) {
        if (customerId == null || customerId <= 0L) {
            return List.of();
        }
        List<CustomerPolicy> policies = customerPolicyRepository.findByCustomerCustomerIdOrderByCreatedAtDesc(customerId);
        List<Long> policyIds = policies.stream().map(CustomerPolicy::getPolicyId).toList();
        Map<Long, List<PremiumInstallment>> installmentsByPolicy = policyIds.isEmpty()
                ? Map.of()
                : installmentRepository.findByPolicyPolicyIdIn(policyIds).stream()
                        .collect(Collectors.groupingBy(inst -> inst.getPolicy().getPolicyId()));
        List<PremiumPayment> payments = policyIds.isEmpty()
                ? List.of()
                : paymentRepository.findByInstallmentPolicyPolicyIdIn(policyIds);
        Map<Long, BigDecimal> recordedPenalties = PremiumCalculationHelper.aggregateRecordedPenalties(payments);
        LocalDate today = LocalDate.now();

        return policies.stream()
                .map(policy -> {
                    List<PremiumInstallment> insts = installmentsByPolicy.getOrDefault(policy.getPolicyId(), List.of());
                    boolean fullyPaid = PremiumCalculationHelper.isPolicyFullyPaid(policy, insts, recordedPenalties, today);
                    return toSummaryDto(policy, fullyPaid);
                })
                .toList();
    }

    @Transactional(readOnly = true)
    public DashboardTimelineDto getDashboardTimeline(Long customerId) {
        LocalDate today = LocalDate.now();
        if (customerId == null || customerId <= 0L) {
            return new DashboardTimelineDto(today, 0, 0, 0, 0, BigDecimal.ZERO, List.of());
        }

        List<CustomerPolicy> policies = customerPolicyRepository
                .findByCustomerCustomerIdOrderByCreatedAtDesc(customerId)
                .stream()
                .filter(p -> p.getPolicyStatus() == PolicyStatus.ACTIVE)
                .toList();

        List<Long> policyIds = policies.stream().map(CustomerPolicy::getPolicyId).toList();
        Map<Long, List<PremiumInstallment>> installmentsByPolicy = policyIds.isEmpty()
                ? Map.of()
                : installmentRepository.findByPolicyPolicyIdIn(policyIds).stream()
                        .collect(Collectors.groupingBy(inst -> inst.getPolicy().getPolicyId()));

        List<PremiumPayment> payments = policyIds.isEmpty()
                ? List.of()
                : paymentRepository.findByInstallmentPolicyPolicyIdIn(policyIds);
        Map<Long, BigDecimal> recordedPenalties = PremiumCalculationHelper.aggregateRecordedPenalties(payments);

        List<DashboardTimelineDto.DashboardTimelineItemDto> items = new ArrayList<>();
        int pastGraceCount = 0;
        int inGraceCount = 0;
        int upcomingDueCount = 0;
        int maturitySoonCount = 0;
        BigDecimal totalUrgentOutstanding = BigDecimal.ZERO;

        for (CustomerPolicy policy : policies) {
            List<PremiumInstallment> installments = installmentsByPolicy
                    .getOrDefault(policy.getPolicyId(), List.of())
                    .stream()
                    .sorted(Comparator.comparing(PremiumInstallment::getInstallmentNumber))
                    .toList();

            for (PremiumInstallment inst : installments) {
                BigDecimal recordedPenalty = PremiumCalculationHelper.getRecordedPenalty(inst, recordedPenalties);
                PaymentStatus effectiveStatus = PremiumCalculationHelper.resolveEffectiveStatus(inst, recordedPenalty, today);
                BigDecimal previewPenalty = PremiumCalculationHelper.calculatePotentialPenalty(inst, recordedPenalty, today);
                BigDecimal effectivePenalty = recordedPenalty.add(previewPenalty);
                BigDecimal outstanding = inst.getPremiumAmount()
                        .add(effectivePenalty)
                        .subtract(inst.getAmountPaid())
                        .max(BigDecimal.ZERO);

                if (effectiveStatus == PaymentStatus.PAID || outstanding.compareTo(BigDecimal.ZERO) == 0) {
                    continue;
                }

                if (today.isAfter(inst.getGracePeriodEndDate())) {
                    pastGraceCount++;
                    totalUrgentOutstanding = totalUrgentOutstanding.add(outstanding);
                    long daysPastGrace = ChronoUnit.DAYS.between(inst.getGracePeriodEndDate(), today);
                    items.add(new DashboardTimelineDto.DashboardTimelineItemDto(
                            "inst-" + inst.getInstallmentId(),
                            "PAYMENT",
                            "PAST_GRACE",
                            "DANGER",
                            policy.getPolicyId(),
                            policy.getPolicyNumber(),
                            policy.getProduct().getPolicyName(),
                            policy.getCustomer().getCustomerId(),
                            policy.getCustomer().getCustomerName(),
                            inst.getInstallmentNumber(),
                            inst.getDueDate(),
                            inst.getGracePeriodEndDate(),
                            outstanding,
                            effectivePenalty,
                            daysPastGrace,
                            "Installment #%d Past Grace Period (10%% Penalty)".formatted(inst.getInstallmentNumber()),
                            "Grace period ended %s (%d day(s) ago). Includes ₹%s late penalty."
                                    .formatted(inst.getGracePeriodEndDate(), daysPastGrace, effectivePenalty)
                    ));
                } else if (today.isAfter(inst.getDueDate())) {
                    inGraceCount++;
                    totalUrgentOutstanding = totalUrgentOutstanding.add(outstanding);
                    long daysLeft = ChronoUnit.DAYS.between(today, inst.getGracePeriodEndDate());
                    items.add(new DashboardTimelineDto.DashboardTimelineItemDto(
                            "inst-" + inst.getInstallmentId(),
                            "PAYMENT",
                            "IN_GRACE",
                            "WARNING",
                            policy.getPolicyId(),
                            policy.getPolicyNumber(),
                            policy.getProduct().getPolicyName(),
                            policy.getCustomer().getCustomerId(),
                            policy.getCustomer().getCustomerName(),
                            inst.getInstallmentNumber(),
                            inst.getDueDate(),
                            inst.getGracePeriodEndDate(),
                            outstanding,
                            BigDecimal.ZERO,
                            daysLeft,
                            "Installment #%d Past Due (Grace Period Active)".formatted(inst.getInstallmentNumber()),
                            "Due %s. Pay by %s (%d day(s) left) to avoid a 10%% late penalty."
                                    .formatted(inst.getDueDate(), inst.getGracePeriodEndDate(), daysLeft)
                    ));
                } else if (!inst.getDueDate().isAfter(today.plusDays(30))) {
                    upcomingDueCount++;
                    long daysUntilDue = ChronoUnit.DAYS.between(today, inst.getDueDate());
                    items.add(new DashboardTimelineDto.DashboardTimelineItemDto(
                            "inst-" + inst.getInstallmentId(),
                            "PAYMENT",
                            "UPCOMING_DUE",
                            "INFO",
                            policy.getPolicyId(),
                            policy.getPolicyNumber(),
                            policy.getProduct().getPolicyName(),
                            policy.getCustomer().getCustomerId(),
                            policy.getCustomer().getCustomerName(),
                            inst.getInstallmentNumber(),
                            inst.getDueDate(),
                            inst.getGracePeriodEndDate(),
                            outstanding,
                            BigDecimal.ZERO,
                            daysUntilDue,
                            daysUntilDue == 0
                                    ? "Installment #%d Due Today".formatted(inst.getInstallmentNumber())
                                    : "Installment #%d Due in %d Day(s)".formatted(inst.getInstallmentNumber(), daysUntilDue),
                            "Scheduled for %s (grace period until %s)."
                                    .formatted(inst.getDueDate(), inst.getGracePeriodEndDate())
                    ));
                }
            }

            if (!policy.getPolicyMaturityDate().isBefore(today) && !policy.getPolicyMaturityDate().isAfter(today.plusDays(45))) {
                maturitySoonCount++;
                long daysToMaturity = ChronoUnit.DAYS.between(today, policy.getPolicyMaturityDate());
                items.add(new DashboardTimelineDto.DashboardTimelineItemDto(
                        "pol-mat-" + policy.getPolicyId(),
                        "POLICY",
                        "MATURITY_SOON",
                        "INFO",
                        policy.getPolicyId(),
                        policy.getPolicyNumber(),
                        policy.getProduct().getPolicyName(),
                        policy.getCustomer().getCustomerId(),
                        policy.getCustomer().getCustomerName(),
                        null,
                        policy.getPolicyMaturityDate(),
                        null,
                        policy.getSumInsured(),
                        BigDecimal.ZERO,
                        daysToMaturity,
                        "Policy Maturing in %d Day(s)".formatted(daysToMaturity),
                        "Policy %s matures on %s."
                                .formatted(policy.getPolicyNumber(), policy.getPolicyMaturityDate())
                ));
            }
        }

        items.sort(Comparator
                .comparingInt((DashboardTimelineDto.DashboardTimelineItemDto item) -> stageRank(item.stage()))
                .thenComparing(DashboardTimelineDto.DashboardTimelineItemDto::targetDate));

        return new DashboardTimelineDto(
                today,
                pastGraceCount,
                inGraceCount,
                upcomingDueCount,
                maturitySoonCount,
                totalUrgentOutstanding,
                items
        );
    }

    @Transactional
    public PolicyDeregistrationResponse deregisterPolicy(String policyNumber, AuthenticatedUser user) {
        if (policyNumber == null || policyNumber.isBlank()) {
            throw new BusinessValidationException("Policy identifier is required.");
        }
        CustomerPolicy policy = customerPolicyRepository.findByPolicyNumberIgnoreCase(policyNumber.trim())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Policy not found with identifier: " + policyNumber.trim()));

        if (!user.isAdmin() && !policy.getCustomer().getCustomerId().equals(user.getCustomerId())) {
            throw new AccessDeniedException(
                    "You are not authorized to de-register policy " + policy.getPolicyNumber());
        }
        if (policy.getPolicyStatus() == PolicyStatus.LAPSED) {
            throw new BusinessValidationException(
                    "Policy %s is already lapsed / de-registered.".formatted(policy.getPolicyNumber()));
        }

        boolean hasPayments = paymentRepository.existsByInstallmentPolicyPolicyId(policy.getPolicyId());
        boolean hasClaims = claimRepository.existsByPolicyPolicyId(policy.getPolicyId());

        Long policyId = policy.getPolicyId();
        String resolvedNumber = policy.getPolicyNumber();
        Long customerId = policy.getCustomer().getCustomerId();
        String customerName = policy.getCustomer().getCustomerName();
        String policyName = policy.getProduct().getPolicyName();

        if (!hasPayments && !hasClaims) {
            customerPolicyRepository.delete(policy);
            return new PolicyDeregistrationResponse(
                    policyId,
                    resolvedNumber,
                    customerId,
                    customerName,
                    "DELETED",
                    PolicyStatus.LAPSED,
                    "De-registered and removed unpaid policy %s (%s) from %s."
                            .formatted(resolvedNumber, policyName, customerName)
            );
        }

        policy.setPolicyStatus(PolicyStatus.LAPSED);
        customerPolicyRepository.save(policy);
        return new PolicyDeregistrationResponse(
                policyId,
                resolvedNumber,
                customerId,
                customerName,
                "LAPSED",
                PolicyStatus.LAPSED,
                "De-registered policy %s (%s). Marked LAPSED to preserve payment/claim history."
                        .formatted(resolvedNumber, policyName)
        );
    }

    private int stageRank(String stage) {
        return switch (stage) {
            case "PAST_GRACE" -> 0;
            case "IN_GRACE" -> 1;
            case "UPCOMING_DUE" -> 2;
            case "MATURITY_SOON" -> 3;
            default -> 4;
        };
    }

    @Transactional
    public PolicyRegistrationResponse registerPolicy(Long customerId, PolicyRegistrationRequest request) {
        if (customerId == null || customerId <= 0L) {
            throw new BusinessValidationException("Sign in with a customer account to register a policy.");
        }
        Customer customer = customerRepository.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer not found for ID: " + customerId));

        InsuranceProduct product = productRepository.findByProductIdAndActiveTrue(request.productId())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Active insurance product not found for ID: " + request.productId()));

        validateProductTerms(product);

        LocalDate today = LocalDate.now();
        if (customer.getDateOfBirth().isAfter(today)) {
            throw new BusinessValidationException("Customer date of birth cannot be in the future.");
        }

        LocalDate startDate = request.startDate() != null ? request.startDate() : today;
        int entryAge = Period.between(customer.getDateOfBirth(), startDate).getYears();
        if (entryAge < product.getMinEntryAge() || entryAge > product.getMaxEntryAge()) {
            throw new BusinessValidationException(
                    "Customer age (%d) is outside the eligible entry age range (%d-%d years) for %s."
                            .formatted(entryAge, product.getMinEntryAge(), product.getMaxEntryAge(), product.getPolicyName())
            );
        }

        if (customerPolicyRepository.existsByCustomerCustomerIdAndProductProductId(
                customer.getCustomerId(), product.getProductId())) {
            throw new DuplicatePolicyException(
                    "%s has already registered for product %s (%s)."
                            .formatted(customer.getCustomerName(), product.getPolicyName(), product.getProductCode())
            );
        }

        LocalDate maturityDate = calculateMaturityDate(startDate, product.getPolicyTermYears());
        if (!maturityDate.isAfter(startDate)) {
            throw new BusinessValidationException("Policy maturity date must be after the start date.");
        }

        int monthsPerInstallment = product.getPremiumFrequency().monthsPerInstallment();
        int installmentCount = Math.max(1, product.getPolicyTermYears() * product.getPremiumFrequency().installmentsPerYear());
        BigDecimal totalPremiumPayable = product.getPremiumAmount()
                .multiply(BigDecimal.valueOf(installmentCount));

        String policyNumber = generatePolicyNumber(startDate);

        CustomerPolicy policy = new CustomerPolicy();
        policy.setPolicyNumber(policyNumber);
        policy.setCustomer(customer);
        policy.setProduct(product);
        policy.setPolicyStartDate(startDate);
        policy.setPolicyMaturityDate(maturityDate);
        policy.setPolicyTermYears(product.getPolicyTermYears());
        policy.setPremiumFrequency(product.getPremiumFrequency());
        policy.setPremiumAmount(product.getPremiumAmount());
        policy.setSumInsured(product.getSumInsured());
        policy.setTotalPremiumPayable(totalPremiumPayable);
        policy.setPolicyStatus(PolicyStatus.ACTIVE);

        for (int index = 1; index <= installmentCount; index++) {
            LocalDate dueDate = startDate.plusMonths((long) (index - 1) * monthsPerInstallment);
            LocalDate gracePeriodEndDate = dueDate.plusMonths(1);

            PremiumInstallment installment = new PremiumInstallment();
            installment.setInstallmentNumber(index);
            installment.setDueDate(dueDate);
            installment.setGracePeriodEndDate(gracePeriodEndDate);
            installment.setPremiumAmount(product.getPremiumAmount());
            installment.setPenaltyAmount(BigDecimal.ZERO);
            installment.setAmountPaid(BigDecimal.ZERO);
            installment.setPaymentStatus(PaymentStatus.PENDING);
            policy.addInstallment(installment);
        }

        CustomerPolicy savedPolicy = customerPolicyRepository.save(policy);

        return new PolicyRegistrationResponse(
                savedPolicy.getPolicyId(),
                savedPolicy.getPolicyNumber(),
                customer.getCustomerName(),
                product.getPolicyName(),
                product.getPolicyType(),
                savedPolicy.getPolicyTermYears(),
                savedPolicy.getPolicyStartDate(),
                savedPolicy.getPolicyMaturityDate(),
                savedPolicy.getPremiumFrequency(),
                savedPolicy.getPremiumAmount(),
                savedPolicy.getSumInsured(),
                savedPolicy.getTotalPremiumPayable(),
                savedPolicy.getPolicyStatus(),
                installmentCount,
                "Policy %s (%s) registered successfully with %d scheduled installments."
                        .formatted(savedPolicy.getPolicyNumber(), product.getPolicyName(), installmentCount)
        );
    }

    public LocalDate calculateMaturityDate(LocalDate startDate, int policyTermYears) {
        return startDate.plusYears(policyTermYears);
    }

    private void validateProductTerms(InsuranceProduct product) {
        if (product.getPolicyTermYears() == null || product.getPolicyTermYears() <= 0) {
            throw new BusinessValidationException("Policy term must be positive.");
        }
        if (product.getPremiumAmount() == null || product.getPremiumAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException("Premium amount must be positive.");
        }
        if (product.getSumInsured() == null || product.getSumInsured().compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException("Sum insured must be positive.");
        }
    }

    private synchronized String generatePolicyNumber(LocalDate startDate) {
        int year = startDate != null ? startDate.getYear() : Year.now().getValue();
        long candidate = customerPolicyRepository.findMaxPolicyId() + 1001;
        String policyNumber = "HDK-%d-%04d".formatted(year, candidate);
        while (customerPolicyRepository.existsByPolicyNumberIgnoreCase(policyNumber)) {
            candidate++;
            policyNumber = "HDK-%d-%04d".formatted(year, candidate);
        }
        return policyNumber;
    }

    private CustomerPolicySummaryDto toSummaryDto(CustomerPolicy policy, boolean fullyPaid) {
        InsuranceProduct product = policy.getProduct();
        Customer owner = policy.getCustomer();
        return new CustomerPolicySummaryDto(
                policy.getPolicyId(),
                policy.getPolicyNumber(),
                owner.getCustomerId(),
                owner.getCustomerName(),
                product.getPolicyName(),
                product.getPolicyType(),
                policy.getPolicyTermYears(),
                policy.getPolicyStartDate(),
                policy.getPolicyMaturityDate(),
                policy.getPremiumFrequency(),
                policy.getPremiumAmount(),
                policy.getSumInsured(),
                policy.getTotalPremiumPayable(),
                policy.getPolicyStatus(),
                fullyPaid
        );
    }
}
