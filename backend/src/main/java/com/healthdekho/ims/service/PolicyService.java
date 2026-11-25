package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.CustomerPolicySummaryDto;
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
import com.healthdekho.ims.repository.InsuranceProductRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.Period;
import java.time.Year;
import java.util.List;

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

    public PolicyService(
            CustomerPolicyRepository customerPolicyRepository,
            CustomerManagementService customerManagementService,
            InsuranceProductRepository productRepository,
            AiRecommendationItemRepository recommendationItemRepository,
            CustomPolicyPricingService customPolicyPricingService
    ) {
        this.customerPolicyRepository = customerPolicyRepository;
        this.customerManagementService = customerManagementService;
        this.productRepository = productRepository;
        this.recommendationItemRepository = recommendationItemRepository;
        this.customPolicyPricingService = customPolicyPricingService;
    }

    @Transactional(readOnly = true)
    public List<CustomerPolicySummaryDto> getCustomerDashboardPolicies(Long accountCustomerId) {
        List<Long> authorizedIds = customerManagementService.getAuthorizedCustomerIds(accountCustomerId);
        return customerPolicyRepository.findByCustomerCustomerIdInOrderByCreatedAtDesc(authorizedIds)
                .stream()
                .map(this::toSummaryDto)
                .toList();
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
