package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.InsuranceClaim;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;

public interface InsuranceClaimRepository
        extends JpaRepository<InsuranceClaim, Long>, JpaSpecificationExecutor<InsuranceClaim> {

    @EntityGraph(attributePaths = {"policy", "policy.product", "customer"})
    Optional<InsuranceClaim> findByClaimNumberIgnoreCase(String claimNumber);

    @Override
    @EntityGraph(attributePaths = {"policy", "policy.product", "customer"})
    Page<InsuranceClaim> findAll(Specification<InsuranceClaim> spec, Pageable pageable);

    boolean existsByPolicyPolicyId(Long policyId);

    boolean existsByCustomerCustomerId(Long customerId);

    @Query(value = "SELECT nextval('claim_number_seq')", nativeQuery = true)
    Long nextClaimSequence();
}
