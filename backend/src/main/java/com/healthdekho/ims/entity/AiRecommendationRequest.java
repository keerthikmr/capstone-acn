package com.healthdekho.ims.entity;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * Persisted audit record for each AI insurance recommendation interaction.
 */
@Entity
@Table(name = "ai_recommendation_request")
public class AiRecommendationRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "recommendation_request_id")
    private Long recommendationRequestId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "customer_id", nullable = false)
    private Customer customer;

    @Column(name = "insurance_goals", columnDefinition = "TEXT")
    private String insuranceGoals;

    @Column(name = "preferred_term", length = 50)
    private String preferredTerm;

    @Enumerated(EnumType.STRING)
    @Column(name = "preferred_policy_type", length = 50)
    private PolicyType preferredPolicyType;

    @Column(name = "calculated_age", nullable = false)
    private Integer calculatedAge;

    @Column(name = "model_name", nullable = false, length = 100)
    private String modelName;

    @Column(name = "model_version", nullable = false, length = 100)
    private String modelVersion;

    @Column(name = "prompt_version", nullable = false, length = 50)
    private String promptVersion;

    @Column(name = "requested_at", nullable = false, updatable = false)
    private Instant requestedAt;

    @OneToMany(mappedBy = "recommendationRequest", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("rankOrder ASC")
    private List<AiRecommendationItem> items = new ArrayList<>();

    @PrePersist
    protected void onCreate() {
        if (this.requestedAt == null) {
            this.requestedAt = Instant.now();
        }
    }

    public Long getRecommendationRequestId() {
        return recommendationRequestId;
    }

    public void setRecommendationRequestId(Long recommendationRequestId) {
        this.recommendationRequestId = recommendationRequestId;
    }

    public Customer getCustomer() {
        return customer;
    }

    public void setCustomer(Customer customer) {
        this.customer = customer;
    }

    public String getInsuranceGoals() {
        return insuranceGoals;
    }

    public void setInsuranceGoals(String insuranceGoals) {
        this.insuranceGoals = insuranceGoals;
    }

    public String getPreferredTerm() {
        return preferredTerm;
    }

    public void setPreferredTerm(String preferredTerm) {
        this.preferredTerm = preferredTerm;
    }

    public PolicyType getPreferredPolicyType() {
        return preferredPolicyType;
    }

    public void setPreferredPolicyType(PolicyType preferredPolicyType) {
        this.preferredPolicyType = preferredPolicyType;
    }

    public Integer getCalculatedAge() {
        return calculatedAge;
    }

    public void setCalculatedAge(Integer calculatedAge) {
        this.calculatedAge = calculatedAge;
    }

    public String getModelName() {
        return modelName;
    }

    public void setModelName(String modelName) {
        this.modelName = modelName;
    }

    public String getModelVersion() {
        return modelVersion;
    }

    public void setModelVersion(String modelVersion) {
        this.modelVersion = modelVersion;
    }

    public String getPromptVersion() {
        return promptVersion;
    }

    public void setPromptVersion(String promptVersion) {
        this.promptVersion = promptVersion;
    }

    public Instant getRequestedAt() {
        return requestedAt;
    }

    public List<AiRecommendationItem> getItems() {
        return items;
    }

    public void addItem(AiRecommendationItem item) {
        item.setRecommendationRequest(this);
        this.items.add(item);
    }
}
