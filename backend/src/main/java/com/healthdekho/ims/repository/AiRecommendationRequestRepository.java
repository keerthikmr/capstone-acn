package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.AiRecommendationRequest;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface AiRecommendationRequestRepository extends JpaRepository<AiRecommendationRequest, Long> {

    @EntityGraph(attributePaths = {"items", "items.product", "customer"})
    List<AiRecommendationRequest> findByCustomerCustomerIdOrderByRequestedAtDesc(Long customerId);
}
