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
import com.healthdekho.ims.repository.CustomerRepository;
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
    private final CustomerRepository customerRepository;
    private final InsuranceProductRepository productRepository;
    private final AiRecommendationItemRepository recommendationItemRepository;

    public PolicyService(
            CustomerPolicyRepository customerPolicyRepository,
            CustomerRepository customerRepository,
            InsuranceProductRepository productRepository,
            AiRecommendationItemRepository recommendationItemRepository
    ) {
        this.customerPolicyRepository = customerPolicyRepository;
        this.customerRepository = customerRepository;
        this.productRepository = productRepository;
        this.recommendationItemRepository = recommendationItemRepository;
    }

    @Transactional(readOnly = true)
    public List<CustomerPolicySummaryDto> getCustomerDashboardPolicies(Long customerId) {
        return customerPolicyRepository.findByCustomerCustomerIdOrderByCreatedAtDesc(customerId)
                .stream()
                .map(this::toSummaryDto)
                .toList();
    }

    @Transactional
    public PolicyRegistrationResponse registerPolicy(Long customerId, PolicyRegistrationRequest request) {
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
        LocalDate maturityDate = calculateMaturityDate(startDate, product.getTermMonths());
        if (maturityDate.isBefore(startDate)) {
            throw new BusinessValidationException("Policy maturity date cannot precede the start date.");
        }

        int entryAge = Period.between(customer.getDateOfBirth(), startDate).getYears();
        if (entryAge < product.getMinEntryAge() || entryAge > product.getMaxEntryAge()) {
            throw new BusinessValidationException(
                    "Customer age (%d) is outside the eligible entry age range (%d-%d years) for %s."
                            .formatted(entryAge, product.getMinEntryAge(), product.getMaxEntryAge(), product.getPolicyName())
            );
        }

        if (customerPolicyRepository.existsByCustomerCustomerIdAndProductProductId(customerId, product.getProductId())) {
            throw new DuplicatePolicyException(
                    "You have already registered for product %s (%s)."
                            .formatted(product.getPolicyName(), product.getProductCode())
            );
        }

        int monthsPerInstallment = product.getPremiumFrequency().monthsPerInstallment();
        int installmentCount = Math.ceilDiv(product.getTermMonths(), monthsPerInstallment);
        BigDecimal totalPremiumPayable = product.getPremiumAmount()
                .multiply(BigDecimal.valueOf(installmentCount));

        String policyNumber = generatePolicyNumber(startDate);

        CustomerPolicy policy = new CustomerPolicy();
        policy.setPolicyNumber(policyNumber);
        policy.setCustomer(customer);
        policy.setProduct(product);
        policy.setStartDate(startDate);
        policy.setMaturityDate(maturityDate);
        policy.setPremiumFrequency(product.getPremiumFrequency());
        policy.setPremiumAmount(product.getPremiumAmount());
        policy.setSumInsured(product.getSumInsured());
        policy.setTotalPremiumPayable(totalPremiumPayable);
        policy.setStatus(PolicyStatus.ACTIVE);

        for (int index = 1; index <= installmentCount; index++) {
            LocalDate dueDate = startDate.plusMonths((long) (index - 1) * monthsPerInstallment);
            LocalDate gracePeriodEndDate = dueDate.plusMonths(1);

            PremiumInstallment installment = new PremiumInstallment();
            installment.setInstallmentNumber(index);
            installment.setDueDate(dueDate);
            installment.setGracePeriodEndDate(gracePeriodEndDate);
            installment.setScheduledAmount(product.getPremiumAmount());
            installment.setPenaltyAmount(BigDecimal.ZERO);
            installment.setPaidAmount(BigDecimal.ZERO);
            installment.setPaymentStatus(PaymentStatus.PENDING);
            policy.addInstallment(installment);
        }

        CustomerPolicy savedPolicy = customerPolicyRepository.save(policy);
        markRecommendationItemSelectedIfPresent(customerId, product.getProductId(), request.recommendationItemId());

        return new PolicyRegistrationResponse(
                savedPolicy.getPolicyId(),
                savedPolicy.getPolicyNumber(),
                customer.getFullName(),
                product.getPolicyName(),
                product.getPolicyType(),
                product.getTermMonths(),
                savedPolicy.getStartDate(),
                savedPolicy.getMaturityDate(),
                savedPolicy.getPremiumFrequency(),
                savedPolicy.getPremiumAmount(),
                savedPolicy.getSumInsured(),
                savedPolicy.getTotalPremiumPayable(),
                savedPolicy.getStatus(),
                installmentCount,
                "Policy %s registered successfully with %d scheduled installments."
                        .formatted(savedPolicy.getPolicyNumber(), installmentCount)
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
            Long customerId,
            Long productId,
            Long recommendationItemId
    ) {
        if (recommendationItemId == null) {
            return;
        }
        recommendationItemRepository
                .findByRecommendationItemIdAndRecommendationRequestCustomerCustomerId(recommendationItemId, customerId)
                .filter(item -> item.getProduct().getProductId().equals(productId))
                .ifPresent(item -> {
                    item.setSelectedForRegistration(true);
                    recommendationItemRepository.save(item);
                });
    }

    private CustomerPolicySummaryDto toSummaryDto(CustomerPolicy policy) {
        InsuranceProduct product = policy.getProduct();
        return new CustomerPolicySummaryDto(
                policy.getPolicyId(),
                policy.getPolicyNumber(),
                product.getPolicyName(),
                product.getPolicyType(),
                product.getTermMonths(),
                policy.getStartDate(),
                policy.getMaturityDate(),
                policy.getPremiumFrequency(),
                policy.getPremiumAmount(),
                policy.getSumInsured(),
                policy.getTotalPremiumPayable(),
                policy.getStatus()
        );
    }
}
