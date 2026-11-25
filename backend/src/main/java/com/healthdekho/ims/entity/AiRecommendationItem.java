package com.healthdekho.ims.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Individual insurance product recommendation item linked to a recommendation request.
 */
@Entity
@Table(
        name = "ai_recommendation_item",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_ai_rec_item_req_product",
                columnNames = {"recommendation_request_id", "product_id"}
        )
)
public class AiRecommendationItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "recommendation_item_id")
    private Long recommendationItemId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "recommendation_request_id", nullable = false)
    private AiRecommendationRequest recommendationRequest;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "product_id", nullable = false)
    private InsuranceProduct product;

    @Column(name = "rank_order", nullable = false)
    private Integer rankOrder;

    @Column(name = "recommendation_reason", nullable = false, columnDefinition = "TEXT")
    private String recommendationReason;

    @Column(name = "suitability", nullable = false, length = 50)
    private String suitability;

    @Column(name = "selected_for_registration", nullable = false)
    private boolean selectedForRegistration = false;

    public Long getRecommendationItemId() {
        return recommendationItemId;
    }

    public void setRecommendationItemId(Long recommendationItemId) {
        this.recommendationItemId = recommendationItemId;
    }

    public AiRecommendationRequest getRecommendationRequest() {
        return recommendationRequest;
    }

    public void setRecommendationRequest(AiRecommendationRequest recommendationRequest) {
        this.recommendationRequest = recommendationRequest;
    }

    public InsuranceProduct getProduct() {
        return product;
    }

    public void setProduct(InsuranceProduct product) {
        this.product = product;
    }

    public Integer getRankOrder() {
        return rankOrder;
    }

    public void setRankOrder(Integer rankOrder) {
        this.rankOrder = rankOrder;
    }

    public String getRecommendationReason() {
        return recommendationReason;
    }

    public void setRecommendationReason(String recommendationReason) {
        this.recommendationReason = recommendationReason;
    }

    public String getSuitability() {
        return suitability;
    }

    public void setSuitability(String suitability) {
        this.suitability = suitability;
    }

    public boolean isSelectedForRegistration() {
        return selectedForRegistration;
    }

    public void setSelectedForRegistration(boolean selectedForRegistration) {
        this.selectedForRegistration = selectedForRegistration;
    }
}
