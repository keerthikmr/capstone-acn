package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.InsuranceProductDto;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.InsuranceProductRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Provides master insurance product catalog queries and per-customer availability filtering.
 */
@Service
public class ProductService {

    private final InsuranceProductRepository productRepository;
    private final CustomerPolicyRepository customerPolicyRepository;
    private final CustomerManagementService customerManagementService;

    public ProductService(
            InsuranceProductRepository productRepository,
            CustomerPolicyRepository customerPolicyRepository,
            CustomerManagementService customerManagementService
    ) {
        this.productRepository = productRepository;
        this.customerPolicyRepository = customerPolicyRepository;
        this.customerManagementService = customerManagementService;
    }

    /**
     * Returns active insurance products that the target customer (self or managed dependent)
     * has not already registered for.
     */
    @Transactional(readOnly = true)
    public List<InsuranceProductDto> getAvailableProductsForAccount(Long accountCustomerId, Long targetCustomerId) {
        if ((accountCustomerId == null || accountCustomerId <= 0L) && targetCustomerId == null) {
            return getAvailableProductsForCustomer(accountCustomerId);
        }
        Customer targetCustomer = customerManagementService.resolveTargetCustomer(accountCustomerId, targetCustomerId);
        return getAvailableProductsForCustomer(targetCustomer.getCustomerId());
    }

    @Transactional(readOnly = true)
    public List<InsuranceProductDto> getAvailableProductsForCustomer(Long customerId) {
        Set<Long> registeredProductIds = (customerId == null || customerId <= 0L)
                ? Set.of()
                : customerPolicyRepository
                        .findByCustomerCustomerIdOrderByCreatedAtDesc(customerId)
                        .stream()
                        .map(policy -> policy.getProduct().getProductId())
                        .collect(Collectors.toSet());

        return productRepository.findByActiveTrueOrderByProductIdAsc()
                .stream()
                .filter(product -> !registeredProductIds.contains(product.getProductId()))
                .map(this::toDto)
                .toList();
    }

    @Transactional(readOnly = true)
    public InsuranceProductDto getActiveProductById(Long productId) {
        InsuranceProduct product = productRepository.findByProductIdAndActiveTrue(productId)
                .orElseThrow(() -> new ResourceNotFoundException("Active insurance product not found for ID: " + productId));
        return toDto(product);
    }

    public InsuranceProductDto toDto(InsuranceProduct product) {
        return new InsuranceProductDto(
                product.getProductId(),
                product.getProductCode(),
                product.getPolicyName(),
                product.getPolicyType(),
                product.getTermMonths(),
                product.getPremiumFrequency(),
                product.getPremiumAmount(),
                product.getSumInsured(),
                product.getMinEntryAge(),
                product.getMaxEntryAge(),
                product.isActive()
        );
    }
}
