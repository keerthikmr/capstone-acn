package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.PagedResponse;
import com.healthdekho.ims.dto.PolicySearchResultDto;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.PaymentStatus;
import com.healthdekho.ims.entity.PremiumInstallment;
import com.healthdekho.ims.entity.PremiumPayment;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.PremiumInstallmentRepository;
import com.healthdekho.ims.repository.PremiumPaymentRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.JoinType;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * Supports paginated customer insurance policy searches using Spring Data JPA Specifications
 * and Java 21 Stream / Collectors.groupingBy aggregation.
 */
@Service
public class PolicySearchService {

    private final CustomerPolicyRepository customerPolicyRepository;
    private final PremiumInstallmentRepository installmentRepository;
    private final PremiumPaymentRepository paymentRepository;

    public PolicySearchService(
            CustomerPolicyRepository customerPolicyRepository,
            PremiumInstallmentRepository installmentRepository,
            PremiumPaymentRepository paymentRepository
    ) {
        this.customerPolicyRepository = customerPolicyRepository;
        this.installmentRepository = installmentRepository;
        this.paymentRepository = paymentRepository;
    }

    @Transactional(readOnly = true)
    public PagedResponse<PolicySearchResultDto> searchPolicies(
            String customerName,
            String policyNumber,
            LocalDate dateOfBirth,
            int page,
            int size,
            AuthenticatedUser user
    ) {
        String normalizedName = normalizeBlank(customerName);
        String normalizedPolicy = normalizeBlank(policyNumber);

        validateSearchCriteria(normalizedName, normalizedPolicy, dateOfBirth);

        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 50);
        Pageable pageable = PageRequest.of(safePage, safeSize, Sort.by(Sort.Direction.DESC, "createdAt"));

        Specification<CustomerPolicy> spec = buildSpecification(
                normalizedName,
                normalizedPolicy,
                dateOfBirth,
                user
        );

        Page<CustomerPolicy> policyPage = customerPolicyRepository.findAll(spec, pageable);
        List<Long> policyIds = policyPage.getContent().stream()
                .map(CustomerPolicy::getPolicyId)
                .toList();

        Map<Long, List<PremiumInstallment>> installmentsByPolicy = policyIds.isEmpty()
                ? Map.of()
                : installmentRepository.findByPolicyPolicyIdIn(policyIds).stream()
                        .collect(Collectors.groupingBy(inst -> inst.getPolicy().getPolicyId()));

        List<PremiumPayment> payments = policyIds.isEmpty()
                ? List.of()
                : paymentRepository.findByInstallmentPolicyPolicyIdIn(policyIds);
        Map<Long, BigDecimal> recordedPenalties = PremiumCalculationHelper.aggregateRecordedPenalties(payments);

        LocalDate today = LocalDate.now();
        List<PolicySearchResultDto> results = policyPage.getContent().stream()
                .map(policy -> toSearchResultDto(
                        policy,
                        installmentsByPolicy.getOrDefault(policy.getPolicyId(), List.of()),
                        recordedPenalties,
                        today
                ))
                .toList();

        return new PagedResponse<>(
                results,
                policyPage.getNumber(),
                policyPage.getSize(),
                policyPage.getTotalElements(),
                policyPage.getTotalPages(),
                policyPage.isLast()
        );
    }

    private void validateSearchCriteria(String customerName, String policyNumber, LocalDate dateOfBirth) {
        if (customerName == null && policyNumber == null && dateOfBirth == null) {
            throw new BusinessValidationException(
                    "Please enter a Policy Identifier, Customer Name, or Policy Identifier with Date of Birth."
            );
        }
        if (dateOfBirth != null && dateOfBirth.isAfter(LocalDate.now())) {
            throw new BusinessValidationException("Date of birth cannot be in the future.");
        }
        if (dateOfBirth != null && policyNumber == null && customerName == null) {
            throw new BusinessValidationException(
                    "Date of birth search must be combined with a Policy Identifier or Customer Name."
            );
        }
    }

    private Specification<CustomerPolicy> buildSpecification(
            String customerName,
            String policyNumber,
            LocalDate dateOfBirth,
            AuthenticatedUser user
    ) {
        return (root, query, cb) -> {
            if (query != null && query.getResultType() != Long.class && query.getResultType() != long.class) {
                root.fetch("customer", JoinType.INNER);
                root.fetch("product", JoinType.INNER);
            }
            Join<CustomerPolicy, Customer> customerJoin = root.join("customer", JoinType.INNER);

            List<Predicate> predicates = new ArrayList<>();
            if (!user.isAdmin()) {
                Join<Customer, Customer> managerJoin = customerJoin.join("managedBy", JoinType.LEFT);
                predicates.add(cb.or(
                        cb.equal(customerJoin.get("customerId"), user.getCustomerId()),
                        cb.equal(managerJoin.get("customerId"), user.getCustomerId())
                ));
            }
            if (policyNumber != null) {
                predicates.add(cb.equal(cb.lower(root.get("policyNumber")), policyNumber.toLowerCase()));
            }
            if (customerName != null) {
                predicates.add(cb.like(cb.lower(customerJoin.get("fullName")), "%" + customerName.toLowerCase() + "%"));
            }
            if (dateOfBirth != null) {
                predicates.add(cb.equal(customerJoin.get("dateOfBirth"), dateOfBirth));
            }
            return cb.and(predicates.toArray(new Predicate[0]));
        };
    }

    private PolicySearchResultDto toSearchResultDto(
            CustomerPolicy policy,
            List<PremiumInstallment> installments,
            Map<Long, BigDecimal> recordedPenalties,
            LocalDate referenceDate
    ) {
        BigDecimal totalPaid = PremiumCalculationHelper.sumPaidAmount(installments);
        BigDecimal remaining = PremiumCalculationHelper.calculateRemainingPolicyBalance(
                policy, installments, recordedPenalties
        );
        PaymentStatus paymentStatus = PremiumCalculationHelper.resolvePolicyPaymentStatus(
                policy,
                installments,
                recordedPenalties,
                referenceDate
        );

        return new PolicySearchResultDto(
                policy.getPolicyId(),
                policy.getPolicyNumber(),
                policy.getCustomer().getFullName(),
                policy.getCustomer().getDateOfBirth(),
                policy.getProduct().getPolicyName(),
                policy.getProduct().getPolicyType(),
                policy.getStartDate(),
                policy.getMaturityDate(),
                policy.getTotalPremiumPayable(),
                paymentStatus,
                totalPaid,
                remaining
        );
    }

    private static String normalizeBlank(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
