package com.healthdekho.ims.service;

import com.healthdekho.ims.ai.SpringAiRecommendationAdvisor;
import com.healthdekho.ims.dto.RecommendationItemDto;
import com.healthdekho.ims.dto.RecommendationRequestDto;
import com.healthdekho.ims.dto.RecommendationResponseDto;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PolicyRecommendation;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.CustomerRepository;
import com.healthdekho.ims.repository.InsuranceProductRepository;
import com.healthdekho.ims.repository.PolicyRecommendationRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.Period;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Generates, validates, and persists personalized AI insurance recommendations.
 */
@Service
public class RecommendationService {

        private final CustomerRepository customerRepository;
        private final InsuranceProductRepository productRepository;
        private final CustomerPolicyRepository customerPolicyRepository;
        private final PolicyRecommendationRepository recommendationRepository;
        private final SpringAiRecommendationAdvisor recommendationAdvisor;

        public RecommendationService(
                        CustomerRepository customerRepository,
                        InsuranceProductRepository productRepository,
                        CustomerPolicyRepository customerPolicyRepository,
                        PolicyRecommendationRepository recommendationRepository,
                        SpringAiRecommendationAdvisor recommendationAdvisor) {
                this.customerRepository = customerRepository;
                this.productRepository = productRepository;
                this.customerPolicyRepository = customerPolicyRepository;
                this.recommendationRepository = recommendationRepository;
                this.recommendationAdvisor = recommendationAdvisor;
        }

        @Transactional
        public RecommendationResponseDto generateRecommendations(Long customerId, RecommendationRequestDto request) {
                if (customerId == null || customerId <= 0L) {
                        throw new BusinessValidationException(
                                        "Sign in with a customer account to generate recommendations.");
                }
                Customer customer = customerRepository.findById(customerId)
                                .orElseThrow(() -> new ResourceNotFoundException(
                                                "Customer not found for ID: " + customerId));

                LocalDate effectiveDob = request.dateOfBirth() != null
                                ? request.dateOfBirth()
                                : customer.getDateOfBirth();

                LocalDate today = LocalDate.now();
                if (effectiveDob.isAfter(today)) {
                        throw new BusinessValidationException("Date of birth cannot be in the future.");
                }

                int customerAge = Period.between(effectiveDob, today).getYears();

                Set<Long> registeredProductIds = customerPolicyRepository
                                .findByCustomerCustomerIdOrderByCreatedAtDesc(customer.getCustomerId())
                                .stream()
                                .map(policy -> policy.getProduct().getProductId())
                                .collect(Collectors.toSet());

                List<InsuranceProduct> ageEligibleProducts = productRepository.findByActiveTrueOrderByProductIdAsc()
                                .stream()
                                .filter(product -> customerAge >= product.getMinEntryAge()
                                                && customerAge <= product.getMaxEntryAge())
                                .toList();

                if (ageEligibleProducts.isEmpty()) {
                        throw new BusinessValidationException(
                                        "No eligible insurance policies are available for age %d years."
                                                        .formatted(customerAge));
                }

                List<InsuranceProduct> eligibleProducts = ageEligibleProducts.stream()
                                .filter(product -> !registeredProductIds.contains(product.getProductId()))
                                .toList();

                if (eligibleProducts.isEmpty()) {
                        throw new BusinessValidationException(
                                        "All eligible insurance policies for age %d years are already registered."
                                                        .formatted(customerAge));
                }

                SpringAiRecommendationAdvisor.AdvisorResult advisorResult = recommendationAdvisor.advise(
                                customerAge,
                                request.customerGoal(),
                                request.preferredTerm(),
                                request.preferredPolicyType(),
                                eligibleProducts);

                String normalizedGoal = truncate(trimToNull(request.customerGoal()), 500);
                String aiModel = truncate(trimToNull(advisorResult.modelName()), 100);
                LocalDateTime batchTime = LocalDateTime.now().truncatedTo(ChronoUnit.SECONDS);

                List<PolicyRecommendation> savedRows = new ArrayList<>();
                for (SpringAiRecommendationAdvisor.RecommendedChoice choice : advisorResult.choices()) {
                        PolicyRecommendation entity = new PolicyRecommendation();
                        entity.setCustomer(customer);
                        entity.setProduct(choice.product());
                        entity.setCustomerGoal(normalizedGoal);
                        entity.setCustomerAge(customerAge);
                        entity.setRecommendationReason(choice.reason());
                        entity.setSuitabilityDescription(choice.suitabilityDescription());
                        entity.setAiModel(aiModel);
                        entity.setCreatedAt(batchTime);
                        savedRows.add(recommendationRepository.save(entity));
                }

                List<RecommendationItemDto> itemDtos = savedRows.stream()
                                .map(row -> toItemDto(row, registeredProductIds))
                                .toList();

                Long batchId = savedRows.isEmpty() ? null : savedRows.get(0).getRecommendationId();
                return new RecommendationResponseDto(
                                batchId,
                                customer.getCustomerId(),
                                customer.getCustomerName(),
                                customerAge,
                                normalizedGoal,
                                aiModel,
                                batchTime,
                                itemDtos);
        }

        @Transactional(readOnly = true)
        public List<RecommendationResponseDto> getRecommendationHistory(Long customerId) {
                if (customerId == null || customerId <= 0L) {
                        return List.of();
                }
                Set<Long> registeredProductIds = customerPolicyRepository
                                .findByCustomerCustomerIdOrderByCreatedAtDesc(customerId)
                                .stream()
                                .map(policy -> policy.getProduct().getProductId())
                                .collect(Collectors.toSet());

                List<PolicyRecommendation> rows = recommendationRepository
                                .findByCustomerCustomerIdOrderByCreatedAtDescRecommendationIdDesc(customerId)
                                .stream()
                                .sorted(Comparator.comparing(PolicyRecommendation::getRecommendationId).reversed())
                                .toList();

                Map<String, List<PolicyRecommendation>> grouped = new LinkedHashMap<>();
                for (PolicyRecommendation row : rows) {
                        LocalDateTime bucketTime = row.getCreatedAt() != null
                                        ? row.getCreatedAt().truncatedTo(ChronoUnit.SECONDS)
                                        : LocalDateTime.MIN;
                        String key = bucketTime + "|" + (row.getCustomerGoal() != null ? row.getCustomerGoal() : "")
                                        + "|" + (row.getAiModel() != null ? row.getAiModel() : "");
                        grouped.computeIfAbsent(key, ignored -> new ArrayList<>()).add(row);
                }

                return grouped.values().stream()
                                .map(group -> {
                                        List<PolicyRecommendation> orderedGroup = group.stream()
                                                        .sorted(Comparator.comparing(
                                                                        PolicyRecommendation::getRecommendationId))
                                                        .toList();
                                        PolicyRecommendation head = orderedGroup.get(0);
                                        List<RecommendationItemDto> items = orderedGroup.stream()
                                                        .map(r -> toItemDto(r, registeredProductIds))
                                                        .toList();
                                        return new RecommendationResponseDto(
                                                        head.getRecommendationId(),
                                                        head.getCustomer().getCustomerId(),
                                                        head.getCustomer().getCustomerName(),
                                                        head.getCustomerAge(),
                                                        head.getCustomerGoal(),
                                                        head.getAiModel(),
                                                        head.getCreatedAt(),
                                                        items);
                                })
                                .toList();
        }

        private RecommendationItemDto toItemDto(PolicyRecommendation entity, Set<Long> registeredProductIds) {
                InsuranceProduct product = entity.getProduct();
                return new RecommendationItemDto(
                                entity.getRecommendationId(),
                                product.getProductId(),
                                product.getProductCode(),
                                product.getPolicyName(),
                                product.getPolicyType(),
                                product.getPolicyTermYears(),
                                product.getSumInsured(),
                                product.getPremiumFrequency(),
                                product.getPremiumAmount(),
                                entity.getRecommendationReason(),
                                entity.getSuitabilityDescription(),
                                registeredProductIds.contains(product.getProductId()));
        }

        private static String trimToNull(String value) {
                if (value == null) {
                        return null;
                }
                String trimmed = value.trim();
                return trimmed.isEmpty() ? null : trimmed;
        }

        private static String truncate(String value, int maxLength) {
                if (value == null || value.length() <= maxLength) {
                        return value;
                }
                return value.substring(0, maxLength);
        }
}
