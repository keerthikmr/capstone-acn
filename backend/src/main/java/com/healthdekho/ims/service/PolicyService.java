package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.CustomerPolicySummaryDto;
import com.healthdekho.ims.dto.DashboardTimelineDto;
import com.healthdekho.ims.dto.PolicyDeregistrationResponse;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.dto.PolicyRegistrationResponse;
import com.healthdekho.ims.entity.AiRecommendationItem;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.PremiumInstallment;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.DuplicatePolicyException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.AiRecommendationItemRepository;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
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
 * Handles customer policy dashboard retrieval and deterministic policy registration.
 */
@Service
public class PolicyService {

    private final CustomerPolicyRepository customerPolicyRepository;
    private final CustomerManagementService customerManagementService;
    private final InsuranceProductRepository productRepository;
    private final AiRecommendationItemRepository recommendationItemRepository;
    private final CustomPolicyPricingService customPolicyPricingService;
    private final PremiumInstallmentRepository installmentRepository;
    private final PremiumPaymentRepository paymentRepository;
    private final InsuranceClaimRepository claimRepository;

    public PolicyService(
            CustomerPolicyRepository customerPolicyRepository,
            CustomerManagementService customerManagementService,
            InsuranceProductRepository productRepository,
            AiRecommendationItemRepository recommendationItemRepository,
            CustomPolicyPricingService customPolicyPricingService,
            PremiumInstallmentRepository installmentRepository,
            PremiumPaymentRepository paymentRepository,
            InsuranceClaimRepository claimRepository
    ) {
        this.customerPolicyRepository = customerPolicyRepository;
        this.customerManagementService = customerManagementService;
        this.productRepository = productRepository;
        this.recommendationItemRepository = recommendationItemRepository;
        this.customPolicyPricingService = customPolicyPricingService;
        this.installmentRepository = installmentRepository;
        this.paymentRepository = paymentRepository;
        this.claimRepository = claimRepository;
    }

    @Transactional(readOnly = true)
    public List<CustomerPolicySummaryDto> getCustomerDashboardPolicies(Long accountCustomerId) {
        List<Long> authorizedIds = customerManagementService.getAuthorizedCustomerIds(accountCustomerId);
        return customerPolicyRepository.findByCustomerCustomerIdInOrderByCreatedAtDesc(authorizedIds)
                .stream()
                .map(this::toSummaryDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public DashboardTimelineDto getDashboardTimeline(Long accountCustomerId) {
        LocalDate today = LocalDate.now();
        List<Long> authorizedIds = customerManagementService.getAuthorizedCustomerIds(accountCustomerId);
        List<CustomerPolicy> policies = customerPolicyRepository
                .findByCustomerCustomerIdInOrderByCreatedAtDesc(authorizedIds)
                .stream()
                .filter(p -> p.getStatus() != PolicyStatus.CANCELLED && p.getStatus() != PolicyStatus.LAPSED)
                .toList();

        List<Long> policyIds = policies.stream().map(CustomerPolicy::getPolicyId).toList();
        Map<Long, List<PremiumInstallment>> installmentsByPolicy = policyIds.isEmpty()
                ? Map.of()
                : installmentRepository.findByPolicyPolicyIdIn(policyIds).stream()
                        .collect(Collectors.groupingBy(inst -> inst.getPolicy().getPolicyId()));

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
                PaymentStatus effectiveStatus = PremiumCalculationHelper.resolveEffectiveStatus(inst, today);
                BigDecimal previewPenalty = PremiumCalculationHelper.calculatePotentialPenalty(inst, today);
                BigDecimal effectivePenalty = inst.getPenaltyAmount().add(previewPenalty);
                BigDecimal outstanding = inst.getScheduledAmount()
                        .add(effectivePenalty)
                        .subtract(inst.getPaidAmount())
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
                            policy.getEffectivePolicyName(),
                            policy.getCustomer().getCustomerId(),
                            policy.getCustomer().getFullName(),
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
                            policy.getEffectivePolicyName(),
                            policy.getCustomer().getCustomerId(),
                            policy.getCustomer().getFullName(),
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
                            policy.getEffectivePolicyName(),
                            policy.getCustomer().getCustomerId(),
                            policy.getCustomer().getFullName(),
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

            if (!policy.getMaturityDate().isBefore(today) && !policy.getMaturityDate().isAfter(today.plusDays(45))) {
                maturitySoonCount++;
                long daysToMaturity = ChronoUnit.DAYS.between(today, policy.getMaturityDate());
                items.add(new DashboardTimelineDto.DashboardTimelineItemDto(
                        "pol-mat-" + policy.getPolicyId(),
                        "POLICY",
                        "MATURITY_SOON",
                        "INFO",
                        policy.getPolicyId(),
                        policy.getPolicyNumber(),
                        policy.getEffectivePolicyName(),
                        policy.getCustomer().getCustomerId(),
                        policy.getCustomer().getFullName(),
                        null,
                        policy.getMaturityDate(),
                        null,
                        policy.getSumInsured(),
                        BigDecimal.ZERO,
                        daysToMaturity,
                        "Policy Maturing in %d Day(s)".formatted(daysToMaturity),
                        "Policy %s matures on %s."
                                .formatted(policy.getPolicyNumber(), policy.getMaturityDate())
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

        if (!customerManagementService.canAccessCustomer(user, policy.getCustomer())) {
            throw new AccessDeniedException(
                    "You are not authorized to de-register policy " + policy.getPolicyNumber());
        }
        if (policy.getStatus() == PolicyStatus.CANCELLED) {
            throw new BusinessValidationException(
                    "Policy %s is already cancelled / de-registered.".formatted(policy.getPolicyNumber()));
        }

        boolean hasPayments = paymentRepository.existsByInstallmentPolicyPolicyId(policy.getPolicyId());
        boolean hasClaims = claimRepository.existsByPolicyPolicyId(policy.getPolicyId());

        Long policyId = policy.getPolicyId();
        String resolvedNumber = policy.getPolicyNumber();
        Long customerId = policy.getCustomer().getCustomerId();
        String customerName = policy.getCustomer().getFullName();

        if (!hasPayments && !hasClaims) {
            customerPolicyRepository.delete(policy);
            return new PolicyDeregistrationResponse(
                    policyId,
                    resolvedNumber,
                    customerId,
                    customerName,
                    "DELETED",
                    PolicyStatus.CANCELLED,
                    "De-registered and removed unpaid policy %s (%s) from %s."
                            .formatted(resolvedNumber, policy.getEffectivePolicyName(), customerName)
            );
        }

        policy.setStatus(PolicyStatus.CANCELLED);
        customerPolicyRepository.save(policy);
        return new PolicyDeregistrationResponse(
                policyId,
                resolvedNumber,
                customerId,
                customerName,
                "CANCELLED",
                PolicyStatus.CANCELLED,
                "De-registered policy %s (%s). Marked CANCELLED to preserve payment/claim history."
                        .formatted(resolvedNumber, policy.getEffectivePolicyName())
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
    public PolicyRegistrationResponse registerPolicy(Long accountCustomerId, PolicyRegistrationRequest request) {
        Customer customer = customerManagementService.resolveTargetCustomer(accountCustomerId, request.customerId());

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

        if (customerPolicyRepository.existsByCustomerCustomerIdAndProductProductId(customer.getCustomerId(), product.getProductId())) {
            throw new DuplicatePolicyException(
                    "%s has already registered for product %s (%s)."
                            .formatted(customer.getFullName(), product.getPolicyName(), product.getProductCode())
            );
        }

        boolean customized = Boolean.TRUE.equals(request.customized());
        CustomPolicyPricingService.ResolvedPolicySpec spec = customized
                ? customPolicyPricingService.resolveCustom(product, entryAge, request.customization())
                : customPolicyPricingService.resolvePreset(product);

        if (customerPolicyRepository.existsByCustomerCustomerIdAndConfigurationSignature(
                customer.getCustomerId(), spec.configurationSignature())) {
            throw new DuplicatePolicyException(
                    "%s already owns a policy with this configuration."
                            .formatted(customer.getFullName())
            );
        }

        LocalDate maturityDate = calculateMaturityDate(startDate, spec.termMonths());
        if (maturityDate.isBefore(startDate)) {
            throw new BusinessValidationException("Policy maturity date cannot precede the start date.");
        }

        String policyNumber = generatePolicyNumber(startDate);
        String resolvedPolicyName;
        if (customized) {
            if (spec.policyName() != null) {
                if (customerPolicyRepository.existsByPolicyNameIgnoreCase(spec.policyName())) {
                    throw new DuplicatePolicyException(
                            "A custom policy named '%s' already exists. Please choose a unique policy name."
                                    .formatted(spec.policyName())
                    );
                }
                resolvedPolicyName = spec.policyName();
            } else {
                resolvedPolicyName = customPolicyPricingService.buildAutoCustomPolicyName(product, spec, policyNumber);
            }
        } else {
            resolvedPolicyName = product.getPolicyName();
        }

        int monthsPerInstallment = spec.premiumFrequency().monthsPerInstallment();
        int installmentCount = spec.installmentCount();

        CustomerPolicy policy = new CustomerPolicy();
        policy.setPolicyNumber(policyNumber);
        policy.setPolicyName(resolvedPolicyName);
        policy.setTermMonths(spec.termMonths());
        policy.setCustomized(spec.customized());
        policy.setCustomizationSummary(spec.customizationSummary());
        policy.setConfigurationSignature(spec.configurationSignature());
        policy.setCustomer(customer);
        policy.setProduct(product);
        policy.setStartDate(startDate);
        policy.setMaturityDate(maturityDate);
        policy.setPremiumFrequency(spec.premiumFrequency());
        policy.setPremiumAmount(spec.installmentPremium());
        policy.setSumInsured(spec.sumInsured());
        policy.setTotalPremiumPayable(spec.totalPremiumPayable());
        policy.setStatus(PolicyStatus.ACTIVE);

        for (int index = 1; index <= installmentCount; index++) {
            LocalDate dueDate = startDate.plusMonths((long) (index - 1) * monthsPerInstallment);
            LocalDate gracePeriodEndDate = dueDate.plusMonths(1);

            PremiumInstallment installment = new PremiumInstallment();
            installment.setInstallmentNumber(index);
            installment.setDueDate(dueDate);
            installment.setGracePeriodEndDate(gracePeriodEndDate);
            installment.setScheduledAmount(spec.installmentPremium());
            installment.setPenaltyAmount(BigDecimal.ZERO);
            installment.setPaidAmount(BigDecimal.ZERO);
            installment.setPaymentStatus(PaymentStatus.PENDING);
            policy.addInstallment(installment);
        }

        CustomerPolicy savedPolicy = customerPolicyRepository.save(policy);
        markRecommendationItemSelectedIfPresent(accountCustomerId, product.getProductId(), request.recommendationItemId());

        return new PolicyRegistrationResponse(
                savedPolicy.getPolicyId(),
                savedPolicy.getPolicyNumber(),
                customer.getFullName(),
                savedPolicy.getEffectivePolicyName(),
                product.getPolicyType(),
                savedPolicy.getEffectiveTermMonths(),
                savedPolicy.getStartDate(),
                savedPolicy.getMaturityDate(),
                savedPolicy.getPremiumFrequency(),
                savedPolicy.getPremiumAmount(),
                savedPolicy.getSumInsured(),
                savedPolicy.getTotalPremiumPayable(),
                savedPolicy.getStatus(),
                installmentCount,
                savedPolicy.isCustomized(),
                savedPolicy.getCustomizationSummary(),
                "Policy %s (%s) registered successfully with %d scheduled installments."
                        .formatted(savedPolicy.getPolicyNumber(), savedPolicy.getEffectivePolicyName(), installmentCount)
        );
    }

    public LocalDate calculateMaturityDate(LocalDate startDate, int termMonths) {
        return startDate.plusMonths(termMonths).minusDays(1);
    }

    private void validateProductTerms(InsuranceProduct product) {
        if (product.getTermMonths() == null || product.getTermMonths() <= 0) {
            throw new BusinessValidationException("Policy term must be positive.");
        }
        if (product.getPremiumAmount() == null || product.getPremiumAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException("Premium amount must be positive.");
        }
        if (product.getSumInsured() == null || product.getSumInsured().compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException("Sum insured must be positive.");
        }
    }

    private String generatePolicyNumber(LocalDate startDate) {
        Long seq = customerPolicyRepository.nextPolicySequence();
        int year = startDate != null ? startDate.getYear() : Year.now().getValue();
        return "HDP-%d-%04d".formatted(year, seq);
    }

    private void markRecommendationItemSelectedIfPresent(
            Long accountCustomerId,
            Long productId,
            Long recommendationItemId
    ) {
        if (recommendationItemId == null) {
            return;
        }
        List<Long> authorizedIds = customerManagementService.getAuthorizedCustomerIds(accountCustomerId);
        recommendationItemRepository
                .findByRecommendationItemIdAndRecommendationRequestCustomerCustomerIdIn(recommendationItemId, authorizedIds)
                .filter(item -> item.getProduct().getProductId().equals(productId))
                .ifPresent(item -> {
                    item.setSelectedForRegistration(true);
                    recommendationItemRepository.save(item);
                });
    }

    private CustomerPolicySummaryDto toSummaryDto(CustomerPolicy policy) {
        InsuranceProduct product = policy.getProduct();
        Customer owner = policy.getCustomer();
        return new CustomerPolicySummaryDto(
                policy.getPolicyId(),
                policy.getPolicyNumber(),
                owner.getCustomerId(),
                owner.getFullName(),
                policy.getEffectivePolicyName(),
                product.getPolicyType(),
                policy.getEffectiveTermMonths(),
                policy.getStartDate(),
                policy.getMaturityDate(),
                policy.getPremiumFrequency(),
                policy.getPremiumAmount(),
                policy.getSumInsured(),
                policy.getTotalPremiumPayable(),
                policy.getStatus(),
                policy.isCustomized(),
                policy.getCustomizationSummary()
        );
    }
}
