package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.PolicyStatus;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface CustomerPolicyRepository
        extends JpaRepository<CustomerPolicy, Long>, JpaSpecificationExecutor<CustomerPolicy> {

    @EntityGraph(attributePaths = {"product", "customer"})
    List<CustomerPolicy> findByCustomerCustomerIdOrderByCreatedAtDesc(Long customerId);

    @EntityGraph(attributePaths = {"product", "customer"})
    List<CustomerPolicy> findByCustomerCustomerIdInOrderByCreatedAtDesc(Collection<Long> customerIds);

    @EntityGraph(attributePaths = {"product", "customer"})
    List<CustomerPolicy> findByCustomerCustomerIdAndStatusNotOrderByCreatedAtDesc(
            Long customerId,
            PolicyStatus status
    );

    @EntityGraph(attributePaths = {"product", "customer"})
    Optional<CustomerPolicy> findByPolicyNumberIgnoreCase(String policyNumber);

    boolean existsByCustomerCustomerIdAndProductProductId(Long customerId, Long productId);

    boolean existsByCustomerCustomerIdAndConfigurationSignature(Long customerId, String configurationSignature);

    boolean existsByPolicyNameIgnoreCase(String policyName);

    boolean existsByCustomerCustomerIdAndPolicyNameIgnoreCase(Long customerId, String policyName);

    @Query(value = "SELECT nextval('policy_number_seq')", nativeQuery = true)
    Long nextPolicySequence();
}
