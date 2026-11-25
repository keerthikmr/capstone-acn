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
 * Auditable claim assessment snapshot keeping deterministic validations separate from AI summary.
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

    @Column(name = "payment_default", nullable = false)
    private boolean paymentDefault;

    @Enumerated(EnumType.STRING)
    @Column(name = "policy_validity", nullable = false, length = 30)
    private PolicyValidityStatus policyValidity;

    @Column(name = "document_verified", nullable = false)
    private boolean documentVerified;

    @Column(name = "deterministic_eligible", nullable = false)
    private boolean deterministicEligible;

    @Column(name = "validation_reasons", nullable = false, columnDefinition = "TEXT")
    private String validationReasons;

    @Column(name = "ai_summary", nullable = false, columnDefinition = "TEXT")
    private String aiSummary;

    @Column(name = "model_name", nullable = false, length = 100)
    private String modelName;

    @Column(name = "model_version", nullable = false, length = 100)
    private String modelVersion;

    @Column(name = "prompt_version", nullable = false, length = 50)
    private String promptVersion;

    @Column(name = "ai_fallback_used", nullable = false)
    private boolean aiFallbackUsed;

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

    public boolean isPaymentDefault() {
        return paymentDefault;
    }

    public void setPaymentDefault(boolean paymentDefault) {
        this.paymentDefault = paymentDefault;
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

    public boolean isDeterministicEligible() {
        return deterministicEligible;
    }

    public void setDeterministicEligible(boolean deterministicEligible) {
        this.deterministicEligible = deterministicEligible;
    }

    public String getValidationReasons() {
        return validationReasons;
    }

    public void setValidationReasons(String validationReasons) {
        this.validationReasons = validationReasons;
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

    public String getPromptVersion() {
        return promptVersion;
    }

    public void setPromptVersion(String promptVersion) {
        this.promptVersion = promptVersion;
    }

    public boolean isAiFallbackUsed() {
        return aiFallbackUsed;
    }

    public void setAiFallbackUsed(boolean aiFallbackUsed) {
        this.aiFallbackUsed = aiFallbackUsed;
    }

    public Instant getAssessedAt() {
        return assessedAt;
    }

    public void setAssessedAt(Instant assessedAt) {
        this.assessedAt = assessedAt;
    }
}
