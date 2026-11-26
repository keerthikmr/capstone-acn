package com.healthdekho.ims.service;

import com.healthdekho.ims.ai.SpringAiRecommendationAdvisor;
import com.healthdekho.ims.dto.RecommendationItemDto;
import com.healthdekho.ims.dto.RecommendationRequestDto;
import com.healthdekho.ims.dto.RecommendationResponseDto;
import com.healthdekho.ims.entity.AiRecommendationItem;
import com.healthdekho.ims.entity.AiRecommendationRequest;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.AiRecommendationRequestRepository;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.CustomerRepository;
import com.healthdekho.ims.repository.InsuranceProductRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.Period;
import java.util.List;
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
    private final AiRecommendationRequestRepository recommendationRequestRepository;
    private final SpringAiRecommendationAdvisor recommendationAdvisor;
    private final String modelVersion;
    private final String promptVersion;

    public RecommendationService(
            CustomerRepository customerRepository,
            InsuranceProductRepository productRepository,
            CustomerPolicyRepository customerPolicyRepository,
            AiRecommendationRequestRepository recommendationRequestRepository,
            SpringAiRecommendationAdvisor recommendationAdvisor,
            @Value("${app.ai.model-version:deployment-v1}") String modelVersion,
            @Value("${app.ai.prompt-version:rec-v1}") String promptVersion
    ) {
        this.customerRepository = customerRepository;
        this.productRepository = productRepository;
        this.customerPolicyRepository = customerPolicyRepository;
        this.recommendationRequestRepository = recommendationRequestRepository;
        this.recommendationAdvisor = recommendationAdvisor;
        this.modelVersion = modelVersion;
        this.promptVersion = promptVersion;
    }

    @Transactional
    public RecommendationResponseDto generateRecommendations(Long customerId, RecommendationRequestDto request) {
        if (customerId == null || customerId <= 0L) {
            throw new BusinessValidationException("Sign in with a customer account to generate recommendations.");
        }
        Customer customer = customerRepository.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer not found for ID: " + customerId));

        LocalDate effectiveDob = request.dateOfBirth() != null
                ? request.dateOfBirth()
                : customer.getDateOfBirth();

        LocalDate today = LocalDate.now();
        if (effectiveDob.isAfter(today)) {
            throw new BusinessValidationException("Date of birth cannot be in the future.");
        }

        int calculatedAge = Period.between(effectiveDob, today).getYears();

        Set<Long> registeredProductIds = customerPolicyRepository
                .findByCustomerCustomerIdOrderByCreatedAtDesc(customer.getCustomerId())
                .stream()
                .map(policy -> policy.getProduct().getProductId())
                .collect(Collectors.toSet());

        List<InsuranceProduct> eligibleProducts = productRepository.findByActiveTrueOrderByProductIdAsc()
                .stream()
                .filter(product -> !registeredProductIds.contains(product.getProductId()))
                .filter(product -> calculatedAge >= product.getMinEntryAge()
                        && calculatedAge <= product.getMaxEntryAge())
                .toList();

        SpringAiRecommendationAdvisor.AdvisorResult advisorResult = recommendationAdvisor.advise(
                calculatedAge,
                request.insuranceGoals(),
                request.preferredTerm(),
                request.preferredPolicyType(),
                eligibleProducts
        );

        AiRecommendationRequest recommendationRequest = new AiRecommendationRequest();
        recommendationRequest.setCustomer(customer);
        recommendationRequest.setInsuranceGoals(trimToNull(request.insuranceGoals()));
        recommendationRequest.setPreferredTerm(trimToNull(request.preferredTerm()));
        recommendationRequest.setPreferredPolicyType(request.preferredPolicyType());
        recommendationRequest.setCalculatedAge(calculatedAge);
        recommendationRequest.setModelName(advisorResult.modelName());
        recommendationRequest.setModelVersion(modelVersion);
        recommendationRequest.setPromptVersion(promptVersion);

        List<SpringAiRecommendationAdvisor.RecommendedChoice> choices = advisorResult.choices();
        for (int i = 0; i < choices.size(); i++) {
            SpringAiRecommendationAdvisor.RecommendedChoice choice = choices.get(i);
            AiRecommendationItem item = new AiRecommendationItem();
            item.setProduct(choice.product());
            item.setRankOrder(i + 1);
            item.setRecommendationReason(choice.reason());
            item.setSuitability(choice.suitability());
            item.setSelectedForRegistration(false);
            recommendationRequest.addItem(item);
        }

        AiRecommendationRequest saved = recommendationRequestRepository.save(recommendationRequest);
        return toResponseDto(saved);
    }

    @Transactional(readOnly = true)
    public List<RecommendationResponseDto> getRecommendationHistory(Long customerId) {
        if (customerId == null || customerId <= 0L) {
            return List.of();
        }
        return recommendationRequestRepository.findByCustomerCustomerIdOrderByRequestedAtDesc(customerId)
                .stream()
                .map(this::toResponseDto)
                .toList();
    }

    private RecommendationResponseDto toResponseDto(AiRecommendationRequest entity) {
        List<RecommendationItemDto> itemDtos = entity.getItems().stream()
                .map(item -> {
                    InsuranceProduct product = item.getProduct();
                    return new RecommendationItemDto(
                            item.getRecommendationItemId(),
                            product.getProductId(),
                            product.getProductCode(),
                            product.getPolicyName(),
                            product.getPolicyType(),
                            product.getTermMonths(),
                            product.getSumInsured(),
                            product.getPremiumFrequency(),
                            product.getPremiumAmount(),
                            item.getRankOrder(),
                            item.getRecommendationReason(),
                            item.getSuitability(),
                            item.isSelectedForRegistration()
                    );
                })
                .toList();

        return new RecommendationResponseDto(
                entity.getRecommendationRequestId(),
                entity.getCustomer().getCustomerId(),
                entity.getCustomer().getFullName(),
                entity.getCalculatedAge(),
                entity.getInsuranceGoals(),
                entity.getPreferredTerm(),
                entity.getPreferredPolicyType(),
                entity.getModelName(),
                entity.getModelVersion(),
                entity.getPromptVersion(),
                entity.getRequestedAt(),
                itemDtos
        );
    }

    private static String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}
