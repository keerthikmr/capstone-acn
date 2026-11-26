package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.AiRecommendationItem;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface AiRecommendationItemRepository extends JpaRepository<AiRecommendationItem, Long> {

    Optional<AiRecommendationItem> findByRecommendationItemIdAndRecommendationRequestCustomerCustomerId(
            Long recommendationItemId,
            Long customerId
    );
}
