package com.healthdekho.ims.entity;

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
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * Auditable claim assessment snapshot mapped 1:1 to PDF Section 5.4.
 */
@Entity
@Table(name = "claim_assessment")
public class ClaimAssessment {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "assessment_id")
    private Long assessmentId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "claim_id", nullable = false)
    private InsuranceClaim claim;

    @Enumerated(EnumType.STRING)
    @Column(name = "premium_compliance", nullable = false, length = 30)
    private PremiumComplianceStatus premiumCompliance;

    @Enumerated(EnumType.STRING)
    @Column(name = "policy_validity", nullable = false, length = 30)
    private PolicyValidityStatus policyValidity;

    @Column(name = "document_verified", nullable = false)
    private boolean documentVerified;

    @Column(name = "ai_summary", nullable = false, columnDefinition = "TEXT")
    private String aiSummary;

    @Column(name = "model_name", nullable = false, length = 100)
    private String modelName;

    @Column(name = "model_version", nullable = false, length = 100)
    private String modelVersion;

    @Column(name = "assessed_at", nullable = false, updatable = false)
    private Instant assessedAt;

    @PrePersist
    protected void onCreate() {
        if (this.assessedAt == null) {
            this.assessedAt = Instant.now();
        }
    }

    public Long getAssessmentId() {
        return assessmentId;
    }

    public void setAssessmentId(Long assessmentId) {
        this.assessmentId = assessmentId;
    }

    public InsuranceClaim getClaim() {
        return claim;
    }

    public void setClaim(InsuranceClaim claim) {
        this.claim = claim;
    }

    public PremiumComplianceStatus getPremiumCompliance() {
        return premiumCompliance;
    }

    public void setPremiumCompliance(PremiumComplianceStatus premiumCompliance) {
        this.premiumCompliance = premiumCompliance;
    }

    public PolicyValidityStatus getPolicyValidity() {
        return policyValidity;
    }

    public void setPolicyValidity(PolicyValidityStatus policyValidity) {
        this.policyValidity = policyValidity;
    }

    public boolean isDocumentVerified() {
        return documentVerified;
    }

    public void setDocumentVerified(boolean documentVerified) {
        this.documentVerified = documentVerified;
    }

    public String getAiSummary() {
        return aiSummary;
    }

    public void setAiSummary(String aiSummary) {
        this.aiSummary = aiSummary;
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

    public Instant getAssessedAt() {
        return assessedAt;
    }

    public void setAssessedAt(Instant assessedAt) {
        this.assessedAt = assessedAt;
    }
}
