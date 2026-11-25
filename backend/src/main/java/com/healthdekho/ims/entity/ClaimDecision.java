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
 * Controlled claim approval or rejection decision record.
 */
@Entity
@Table(name = "claim_decision")
public class ClaimDecision {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "decision_id")
    private Long decisionId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "claim_id", nullable = false)
    private InsuranceClaim claim;

    @Enumerated(EnumType.STRING)
    @Column(name = "final_status", nullable = false, length = 30)
    private ClaimStatus finalStatus;

    @Column(name = "decision_reasons", nullable = false, columnDefinition = "TEXT")
    private String decisionReasons;

    @Column(name = "processing_user_id", nullable = false, length = 100)
    private String processingUserId;

    @Column(name = "decision_timestamp", nullable = false, updatable = false)
    private Instant decisionTimestamp;

    @PrePersist
    protected void onCreate() {
        if (this.decisionTimestamp == null) {
            this.decisionTimestamp = Instant.now();
        }
    }

    public Long getDecisionId() {
        return decisionId;
    }

    public void setDecisionId(Long decisionId) {
        this.decisionId = decisionId;
    }

    public InsuranceClaim getClaim() {
        return claim;
    }

    public void setClaim(InsuranceClaim claim) {
        this.claim = claim;
    }

    public ClaimStatus getFinalStatus() {
        return finalStatus;
    }

    public void setFinalStatus(ClaimStatus finalStatus) {
        this.finalStatus = finalStatus;
    }

    public String getDecisionReasons() {
        return decisionReasons;
    }

    public void setDecisionReasons(String decisionReasons) {
        this.decisionReasons = decisionReasons;
    }

    public String getProcessingUserId() {
        return processingUserId;
    }

    public void setProcessingUserId(String processingUserId) {
        this.processingUserId = processingUserId;
    }

    public Instant getDecisionTimestamp() {
        return decisionTimestamp;
    }

    public void setDecisionTimestamp(Instant decisionTimestamp) {
        this.decisionTimestamp = decisionTimestamp;
    }
}
