package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.CustomerPolicy;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface CustomerPolicyRepository
        extends JpaRepository<CustomerPolicy, Long>, JpaSpecificationExecutor<CustomerPolicy> {

    @EntityGraph(attributePaths = {"product", "customer"})
    List<CustomerPolicy> findByCustomerCustomerIdOrderByCreatedAtDesc(Long customerId);

    @EntityGraph(attributePaths = {"product", "customer"})
    Optional<CustomerPolicy> findByPolicyNumberIgnoreCase(String policyNumber);

    boolean existsByCustomerCustomerIdAndProductProductId(Long customerId, Long productId);

    @Query(value = "SELECT nextval('policy_number_seq')", nativeQuery = true)
    Long nextPolicySequence();
}
