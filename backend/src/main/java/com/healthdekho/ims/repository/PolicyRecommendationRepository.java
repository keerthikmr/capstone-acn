package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.PolicyRecommendation;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface PolicyRecommendationRepository extends JpaRepository<PolicyRecommendation, Long> {

    @EntityGraph(attributePaths = {"product", "customer"})
    List<PolicyRecommendation> findByCustomerCustomerIdOrderByCreatedAtDescRecommendationIdDesc(Long customerId);
}
