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
import jakarta.persistence.Transient;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * Insurance claim record mapped 1:1 to the {@code insurance_claims} table.
 */
@Entity
@Table(name = "insurance_claims")
public class InsuranceClaim {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "claim_id")
    private Long claimId;

    @Column(name = "claim_number", nullable = false, unique = true, length = 50)
    private String claimNumber;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "policy_id", nullable = false)
    private CustomerPolicy policy;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "customer_id", nullable = false)
    private Customer customer;

    @Column(name = "claim_date", nullable = false)
    private LocalDate claimDate;

    @Column(name = "claim_amount", nullable = false, precision = 15, scale = 2)
    private BigDecimal claimAmount;

    @Column(name = "claim_description", nullable = false, columnDefinition = "TEXT")
    private String claimDescription;

    @Column(name = "documents_attached")
    private Boolean documentsAttached = Boolean.FALSE;

    @Enumerated(EnumType.STRING)
    @Column(name = "document_status", length = 30)
    private DocumentStatus documentStatus = DocumentStatus.PENDING;

    @Enumerated(EnumType.STRING)
    @Column(name = "premium_compliance_status", length = 30)
    private PremiumComplianceStatus premiumComplianceStatus = PremiumComplianceStatus.PENDING;

    @Column(name = "ai_assessment_summary", columnDefinition = "TEXT")
    private String aiAssessmentSummary;

    @Enumerated(EnumType.STRING)
    @Column(name = "claim_status", length = 30)
    private ClaimStatus claimStatus = ClaimStatus.SUBMITTED;

    @Column(name = "decision_reason", columnDefinition = "TEXT")
    private String decisionReason;

    @Column(name = "approver_id", length = 100)
    private String approverId;

    @Column(name = "decision_timestamp")
    private LocalDateTime decisionTimestamp;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @PrePersist
    protected void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = LocalDateTime.now();
        }
        if (this.documentsAttached == null) {
            this.documentsAttached = Boolean.FALSE;
        }
        if (this.documentStatus == null) {
            this.documentStatus = DocumentStatus.PENDING;
        }
        if (this.premiumComplianceStatus == null) {
            this.premiumComplianceStatus = PremiumComplianceStatus.PENDING;
        }
        if (this.claimStatus == null) {
            this.claimStatus = ClaimStatus.SUBMITTED;
        }
    }

    public Long getClaimId() {
        return claimId;
    }

    public void setClaimId(Long claimId) {
        this.claimId = claimId;
    }

    public String getClaimNumber() {
        return claimNumber;
    }

    public void setClaimNumber(String claimNumber) {
        this.claimNumber = claimNumber;
    }

    public CustomerPolicy getPolicy() {
        return policy;
    }

    public void setPolicy(CustomerPolicy policy) {
        this.policy = policy;
    }

    public Customer getCustomer() {
        return customer;
    }

    public void setCustomer(Customer customer) {
        this.customer = customer;
    }

    public LocalDate getClaimDate() {
        return claimDate;
    }

    public void setClaimDate(LocalDate claimDate) {
        this.claimDate = claimDate;
    }

    public BigDecimal getClaimAmount() {
        return claimAmount;
    }

    public void setClaimAmount(BigDecimal claimAmount) {
        this.claimAmount = claimAmount;
    }

    public String getClaimDescription() {
        return claimDescription;
    }

    public void setClaimDescription(String claimDescription) {
        this.claimDescription = claimDescription;
    }

    public boolean isDocumentsAttached() {
        return Boolean.TRUE.equals(documentsAttached);
    }

    public void setDocumentsAttached(Boolean documentsAttached) {
        this.documentsAttached = Boolean.TRUE.equals(documentsAttached);
    }

    public DocumentStatus getDocumentStatus() {
        return documentStatus != null ? documentStatus : DocumentStatus.PENDING;
    }

    public void setDocumentStatus(DocumentStatus documentStatus) {
        this.documentStatus = documentStatus;
    }

    @Transient
    public boolean isDocumentVerified() {
        return getDocumentStatus() == DocumentStatus.VERIFIED;
    }

    public PremiumComplianceStatus getPremiumComplianceStatus() {
        return premiumComplianceStatus != null ? premiumComplianceStatus : PremiumComplianceStatus.PENDING;
    }

    public void setPremiumComplianceStatus(PremiumComplianceStatus premiumComplianceStatus) {
        this.premiumComplianceStatus = premiumComplianceStatus;
    }

    public String getAiAssessmentSummary() {
        return aiAssessmentSummary;
    }

    public void setAiAssessmentSummary(String aiAssessmentSummary) {
        this.aiAssessmentSummary = aiAssessmentSummary;
    }

    public ClaimStatus getClaimStatus() {
        return claimStatus != null ? claimStatus : ClaimStatus.SUBMITTED;
    }

    public void setClaimStatus(ClaimStatus claimStatus) {
        this.claimStatus = claimStatus;
    }

    public String getDecisionReason() {
        return decisionReason;
    }

    public void setDecisionReason(String decisionReason) {
        this.decisionReason = decisionReason;
    }

    public String getApproverId() {
        return approverId;
    }

    public void setApproverId(String approverId) {
        this.approverId = approverId;
    }

    public LocalDateTime getDecisionTimestamp() {
        return decisionTimestamp;
    }

    public void setDecisionTimestamp(LocalDateTime decisionTimestamp) {
        this.decisionTimestamp = decisionTimestamp;
    }

    public LocalDateTime getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(LocalDateTime createdAt) {
        this.createdAt = createdAt;
    }
}
