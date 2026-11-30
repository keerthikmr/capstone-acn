package com.healthdekho.ims.service;

import com.healthdekho.ims.ai.SpringAiClaimAssessmentAdvisor;
import com.healthdekho.ims.dto.ClaimAssessmentDto;
import com.healthdekho.ims.dto.ClaimDetailDto;
import com.healthdekho.ims.dto.ClaimRegistrationRequest;
import com.healthdekho.ims.dto.ClaimSummaryDto;
import com.healthdekho.ims.dto.PagedResponse;
import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.InsuranceClaim;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.InsuranceClaimRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Customer-facing claim showcase service mapped 1:1 to {@code insurance_claims}.
 */
@Service
public class ClaimService {

    private final InsuranceClaimRepository claimRepository;
    private final CustomerPolicyRepository policyRepository;
    private final ClaimComplianceService complianceService;
    private final SpringAiClaimAssessmentAdvisor aiAssessmentAdvisor;

    public ClaimService(
            InsuranceClaimRepository claimRepository,
            CustomerPolicyRepository policyRepository,
            ClaimComplianceService complianceService,
            SpringAiClaimAssessmentAdvisor aiAssessmentAdvisor
    ) {
        this.claimRepository = claimRepository;
        this.policyRepository = policyRepository;
        this.complianceService = complianceService;
        this.aiAssessmentAdvisor = aiAssessmentAdvisor;
    }

    @Transactional
    public ClaimDetailDto registerClaim(ClaimRegistrationRequest request, AuthenticatedUser user) {
        String policyNumber = request.policyNumber().trim();
        CustomerPolicy policy = policyRepository.findByPolicyNumberIgnoreCase(policyNumber)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Policy not found with identifier: " + policyNumber));

        if (!user.isAdmin() && !policy.getCustomer().getCustomerId().equals(user.getCustomerId())) {
            throw new AccessDeniedException(
                    "You are not authorized to file a claim for policy " + policy.getPolicyNumber());
        }

        if (request.claimAmount().compareTo(BigDecimal.ZERO) <= 0) {
            throw new BusinessValidationException("Claim amount must be greater than zero.");
        }

        String description = request.claimDescription().trim();
        if (description.isEmpty()) {
            throw new BusinessValidationException("Claim description is required.");
        }

        InsuranceClaim claim = new InsuranceClaim();
        claim.setClaimNumber(generateClaimNumber());
        claim.setPolicy(policy);
        claim.setCustomer(policy.getCustomer());
        claim.setClaimDate(request.claimDate());
        claim.setClaimAmount(request.claimAmount());
        claim.setClaimDescription(description);
        claim.setDocumentsAttached(request.documentsAttached());
        claim.setDocumentStatus(DocumentStatus.PENDING);
        claim.setClaimStatus(request.documentsAttached() ? ClaimStatus.PENDING_REVIEW : ClaimStatus.PENDING_DOCUMENTS);

        InsuranceClaim savedClaim = claimRepository.save(claim);
        assessClaimInternal(savedClaim);
        return buildClaimDetailDto(savedClaim);
    }

    @Transactional(readOnly = true)
    public PagedResponse<ClaimSummaryDto> listClaims(
            ClaimStatus claimStatus,
            String policyNumber,
            String claimNumber,
            int page,
            int size,
            AuthenticatedUser user
    ) {
        int safePage = Math.max(page, 0);
        int safeSize = Math.min(Math.max(size, 1), 50);

        Specification<InsuranceClaim> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (!user.isAdmin()) {
                predicates.add(cb.equal(root.get("customer").get("customerId"), user.getCustomerId()));
            }
            if (claimStatus != null) {
                predicates.add(cb.equal(root.get("claimStatus"), claimStatus));
            }
            if (policyNumber != null && !policyNumber.isBlank()) {
                Join<InsuranceClaim, CustomerPolicy> policyJoin = root.join("policy");
                predicates.add(cb.like(
                        cb.lower(policyJoin.get("policyNumber")),
                        "%" + policyNumber.trim().toLowerCase(Locale.ROOT) + "%"
                ));
            }
            if (claimNumber != null && !claimNumber.isBlank()) {
                predicates.add(cb.like(
                        cb.lower(root.get("claimNumber")),
                        "%" + claimNumber.trim().toLowerCase(Locale.ROOT) + "%"
                ));
            }
            return cb.and(predicates.toArray(Predicate[]::new));
        };

        Page<InsuranceClaim> claimPage = claimRepository.findAll(
                spec,
                PageRequest.of(
                        safePage,
                        safeSize,
                        Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("claimId"))
                )
        );

        List<ClaimSummaryDto> content = claimPage.getContent().stream()
                .map(this::toSummaryDto)
                .toList();

        return new PagedResponse<>(
                content,
                claimPage.getNumber(),
                claimPage.getSize(),
                claimPage.getTotalElements(),
                claimPage.getTotalPages(),
                claimPage.isLast()
        );
    }

    @Transactional(readOnly = true)
    public ClaimDetailDto getClaimDetails(String claimNumber, AuthenticatedUser user) {
        InsuranceClaim claim = loadAuthorizedClaim(claimNumber, user);
        return buildClaimDetailDto(claim);
    }

    @Transactional
    public ClaimDetailDto assessClaim(String claimNumber, AuthenticatedUser user) {
        InsuranceClaim claim = loadAuthorizedClaim(claimNumber, user);
        if (claim.getClaimStatus() != ClaimStatus.APPROVED && claim.getClaimStatus() != ClaimStatus.REJECTED) {
            claim.setClaimStatus(claim.isDocumentsAttached() || claim.isDocumentVerified()
                    ? ClaimStatus.PENDING_REVIEW
                    : ClaimStatus.PENDING_DOCUMENTS);
        }
        assessClaimInternal(claim);
        return buildClaimDetailDto(claim);
    }

    private void assessClaimInternal(InsuranceClaim claim) {
        ClaimComplianceService.ComplianceEvaluation compliance = complianceService.evaluate(claim);
        SpringAiClaimAssessmentAdvisor.ClaimAssessmentAdvice advice = aiAssessmentAdvisor.assess(claim, compliance);
        claim.setPremiumComplianceStatus(compliance.premiumCompliance());
        claim.setAiAssessmentSummary(advice.summary());
        claimRepository.save(claim);
    }

    private InsuranceClaim loadAuthorizedClaim(String claimNumber, AuthenticatedUser user) {
        InsuranceClaim claim = claimRepository.findByClaimNumberIgnoreCase(claimNumber.trim())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Claim not found with identifier: " + claimNumber));
        if (!user.isAdmin() && !claim.getCustomer().getCustomerId().equals(user.getCustomerId())) {
            throw new AccessDeniedException(
                    "You are not authorized to access claim " + claim.getClaimNumber());
        }
        return claim;
    }

    private synchronized String generateClaimNumber() {
        long candidate = claimRepository.findMaxClaimId() + 1001;
        String claimNumber = String.format("CLM-%04d", candidate);
        while (claimRepository.existsByClaimNumberIgnoreCase(claimNumber)) {
            candidate++;
            claimNumber = String.format("CLM-%04d", candidate);
        }
        return claimNumber;
    }

    private ClaimSummaryDto toSummaryDto(InsuranceClaim claim) {
        return new ClaimSummaryDto(
                claim.getClaimId(),
                claim.getClaimNumber(),
                claim.getPolicy().getPolicyNumber(),
                claim.getPolicy().getProduct().getPolicyName(),
                claim.getCustomer().getCustomerId(),
                claim.getCustomer().getCustomerName(),
                claim.getClaimDate(),
                claim.getClaimAmount(),
                claim.getPolicy().getSumInsured(),
                claim.isDocumentsAttached(),
                claim.getDocumentStatus(),
                claim.isDocumentVerified(),
                claim.getPremiumComplianceStatus(),
                claim.getClaimStatus(),
                claim.getCreatedAt()
        );
    }

    private ClaimDetailDto buildClaimDetailDto(InsuranceClaim claim) {
        ClaimComplianceService.ComplianceEvaluation currentCompliance = complianceService.evaluate(claim);
        LocalDateTime assessedAt = claim.getDecisionTimestamp() != null
                ? claim.getDecisionTimestamp()
                : claim.getCreatedAt();
        ClaimAssessmentDto latestAssessment = new ClaimAssessmentDto(
                claim.getPremiumComplianceStatus(),
                currentCompliance.paymentDefault(),
                currentCompliance.policyValidity(),
                claim.isDocumentVerified(),
                currentCompliance.deterministicEligible(),
                currentCompliance.summaryText(),
                claim.getAiAssessmentSummary(),
                assessedAt
        );

        return new ClaimDetailDto(
                claim.getClaimId(),
                claim.getClaimNumber(),
                claim.getPolicy().getPolicyId(),
                claim.getPolicy().getPolicyNumber(),
                claim.getPolicy().getProduct().getPolicyName(),
                claim.getPolicy().getProduct().getPolicyType(),
                claim.getPolicy().getPolicyStartDate(),
                claim.getPolicy().getPolicyMaturityDate(),
                claim.getPolicy().getPolicyStatus().name(),
                claim.getPolicy().getSumInsured(),
                claim.getCustomer().getCustomerId(),
                claim.getCustomer().getCustomerName(),
                claim.getClaimDate(),
                claim.getClaimAmount(),
                claim.getClaimDescription(),
                claim.isDocumentsAttached(),
                claim.getDocumentStatus(),
                claim.isDocumentVerified(),
                claim.getPremiumComplianceStatus(),
                claim.getAiAssessmentSummary(),
                claim.getClaimStatus(),
                claim.getDecisionReason(),
                claim.getApproverId(),
                claim.getDecisionTimestamp(),
                claim.getCreatedAt(),
                latestAssessment
        );
    }
}
