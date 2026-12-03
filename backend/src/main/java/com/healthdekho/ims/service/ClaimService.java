package com.healthdekho.ims.service;

import com.healthdekho.ims.ai.SpringAiClaimAssessmentAdvisor;
import com.healthdekho.ims.dto.ClaimAssessmentDto;
import com.healthdekho.ims.dto.ClaimDecisionDto;
import com.healthdekho.ims.dto.ClaimDecisionRequest;
import com.healthdekho.ims.dto.ClaimDetailDto;
import com.healthdekho.ims.dto.ClaimRegistrationRequest;
import com.healthdekho.ims.dto.ClaimSummaryDto;
import com.healthdekho.ims.dto.DocumentVerificationRequest;
import com.healthdekho.ims.dto.PagedResponse;
import com.healthdekho.ims.entity.ClaimAssessment;
import com.healthdekho.ims.entity.ClaimDecision;
import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.InsuranceClaim;
import com.healthdekho.ims.entity.PolicyValidityStatus;
import com.healthdekho.ims.entity.PremiumComplianceStatus;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.ClaimAssessmentRepository;
import com.healthdekho.ims.repository.ClaimDecisionRepository;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.InsuranceClaimRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Orchestrates claim registration, deterministic compliance checks, Spring AI advisory summaries,
 * document verification, and controlled approval decisions (persisted 1:1 to PDF Section 5.4).
 */
@Service
public class ClaimService {

    private final InsuranceClaimRepository claimRepository;
    private final ClaimAssessmentRepository assessmentRepository;
    private final ClaimDecisionRepository decisionRepository;
    private final CustomerPolicyRepository policyRepository;
    private final CustomerManagementService customerManagementService;
    private final ClaimComplianceService complianceService;
    private final SpringAiClaimAssessmentAdvisor aiAssessmentAdvisor;
    private final String modelVersion;
    private final String claimPromptVersion;

    public ClaimService(
            InsuranceClaimRepository claimRepository,
            ClaimAssessmentRepository assessmentRepository,
            ClaimDecisionRepository decisionRepository,
            CustomerPolicyRepository policyRepository,
            CustomerManagementService customerManagementService,
            ClaimComplianceService complianceService,
            SpringAiClaimAssessmentAdvisor aiAssessmentAdvisor,
            @Value("${app.ai.model-version:deployment-v1}") String modelVersion,
            @Value("${app.ai.claim-prompt-version:claim-v1}") String claimPromptVersion
    ) {
        this.claimRepository = claimRepository;
        this.assessmentRepository = assessmentRepository;
        this.decisionRepository = decisionRepository;
        this.policyRepository = policyRepository;
        this.customerManagementService = customerManagementService;
        this.complianceService = complianceService;
        this.aiAssessmentAdvisor = aiAssessmentAdvisor;
        this.modelVersion = modelVersion;
        this.claimPromptVersion = claimPromptVersion;
    }

    @Transactional
    public ClaimDetailDto registerClaim(ClaimRegistrationRequest request, AuthenticatedUser user) {
        String policyNumber = request.policyNumber().trim();
        CustomerPolicy policy = policyRepository.findByPolicyNumberIgnoreCase(policyNumber)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Policy not found with identifier: " + policyNumber));

        if (!customerManagementService.canAccessCustomer(user, policy.getCustomer())) {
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
        claim.setClaimNumber(generateClaimNumber(request.claimDate()));
        claim.setPolicy(policy);
        claim.setCustomer(policy.getCustomer());
        claim.setClaimDate(request.claimDate());
        claim.setClaimAmount(request.claimAmount());
        claim.setDescription(description);
        claim.setDocumentStatus(
                request.supportingDocumentsAvailable() ? DocumentStatus.AVAILABLE : DocumentStatus.NOT_AVAILABLE
        );
        claim.setClaimStatus(
                request.supportingDocumentsAvailable() ? ClaimStatus.PENDING_REVIEW : ClaimStatus.PENDING_DOCUMENTS
        );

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

        List<Long> authorizedCustomerIds = user.isAdmin()
                ? List.of()
                : customerManagementService.getAuthorizedCustomerIds(user.getCustomerId());

        Specification<InsuranceClaim> spec = (root, query, cb) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (!user.isAdmin()) {
                predicates.add(root.get("customer").get("customerId").in(authorizedCustomerIds));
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
                        Sort.by(Sort.Order.desc("submittedAt"), Sort.Order.desc("claimId"))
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
            boolean docsPresent = claim.getDocumentStatus() == DocumentStatus.AVAILABLE
                    || claim.getDocumentStatus() == DocumentStatus.VERIFIED;
            claim.setClaimStatus(docsPresent ? ClaimStatus.PENDING_REVIEW : ClaimStatus.PENDING_DOCUMENTS);
            claimRepository.save(claim);
        }
        assessClaimInternal(claim);
        return buildClaimDetailDto(claim);
    }

    @Transactional
    public ClaimDetailDto updateDocumentVerification(
            String claimNumber,
            DocumentVerificationRequest request,
            AuthenticatedUser user
    ) {
        InsuranceClaim claim = loadAuthorizedClaim(claimNumber, user);
        if (claim.getClaimStatus() == ClaimStatus.APPROVED) {
            throw new BusinessValidationException("Cannot modify supporting documents for an already approved claim.");
        }

        if (request.documentStatus() == DocumentStatus.NOT_AVAILABLE && request.documentVerified()) {
            throw new BusinessValidationException(
                    "Documents cannot be marked as verified when document status is NOT_AVAILABLE."
            );
        }

        DocumentStatus persistedStatus;
        if (request.documentStatus() == DocumentStatus.NOT_AVAILABLE) {
            persistedStatus = DocumentStatus.NOT_AVAILABLE;
        } else if (request.documentVerified()) {
            persistedStatus = DocumentStatus.VERIFIED;
        } else {
            persistedStatus = DocumentStatus.AVAILABLE;
        }
        claim.setDocumentStatus(persistedStatus);

        if (claim.getClaimStatus() != ClaimStatus.REJECTED) {
            claim.setClaimStatus(
                    persistedStatus == DocumentStatus.NOT_AVAILABLE
                            ? ClaimStatus.PENDING_DOCUMENTS
                            : ClaimStatus.PENDING_REVIEW
            );
        }

        InsuranceClaim savedClaim = claimRepository.save(claim);
        assessClaimInternal(savedClaim);
        return buildClaimDetailDto(savedClaim);
    }

    @Transactional
    public ClaimDetailDto recordDecision(
            String claimNumber,
            ClaimDecisionRequest request,
            AuthenticatedUser user
    ) {
        InsuranceClaim claim = loadAuthorizedClaim(claimNumber, user);
        ClaimComplianceService.ComplianceEvaluation compliance = complianceService.evaluate(claim);

        if (request.finalStatus() == ClaimStatus.APPROVED && !compliance.deterministicEligible()) {
            String failures = String.join(" ", compliance.failureReasons());
            throw new BusinessValidationException(
                    "Claim %s cannot be approved because mandatory business rules failed: %s"
                            .formatted(claim.getClaimNumber(), failures)
            );
        }

        String reasons = request.decisionReasons() != null ? request.decisionReasons().trim() : "";
        if (reasons.isEmpty()) {
            if (request.finalStatus() == ClaimStatus.APPROVED) {
                reasons = "All mandatory deterministic conditions satisfied.";
            } else {
                throw new BusinessValidationException(
                        "Decision reasons are required when setting claim status to " + request.finalStatus() + "."
                );
            }
        }

        if (assessmentRepository.findTopByClaimClaimIdOrderByAssessedAtDescAssessmentIdDesc(claim.getClaimId()).isEmpty()) {
            assessClaimInternal(claim);
        }

        claim.setClaimStatus(request.finalStatus());
        claimRepository.save(claim);

        ClaimDecision decision = new ClaimDecision();
        decision.setClaim(claim);
        decision.setFinalStatus(request.finalStatus());
        decision.setDecisionReasons(reasons);
        decision.setProcessingUserId("OPS-USER-" + user.getCustomerId());
        decisionRepository.save(decision);

        return buildClaimDetailDto(claim);
    }

    private ClaimAssessment assessClaimInternal(InsuranceClaim claim) {
        ClaimComplianceService.ComplianceEvaluation compliance = complianceService.evaluate(claim);
        SpringAiClaimAssessmentAdvisor.ClaimAssessmentAdvice advice = aiAssessmentAdvisor.assess(claim, compliance);

        ClaimAssessment assessment = new ClaimAssessment();
        assessment.setClaim(claim);
        assessment.setPremiumCompliance(compliance.premiumCompliance());
        assessment.setPolicyValidity(compliance.policyValidity());
        assessment.setDocumentVerified(compliance.documentVerified());
        assessment.setAiSummary(advice.summary());
        assessment.setModelName(advice.modelName());
        assessment.setModelVersion(modelVersion);
        return assessmentRepository.save(assessment);
    }

    private InsuranceClaim loadAuthorizedClaim(String claimNumber, AuthenticatedUser user) {
        InsuranceClaim claim = claimRepository.findByClaimNumberIgnoreCase(claimNumber.trim())
                .orElseThrow(() -> new ResourceNotFoundException(
                        "Claim not found with identifier: " + claimNumber));
        if (!customerManagementService.canAccessCustomer(user, claim.getCustomer())) {
            throw new AccessDeniedException(
                    "You are not authorized to access claim " + claim.getClaimNumber());
        }
        return claim;
    }

    private synchronized String generateClaimNumber(LocalDate claimDate) {
        long candidate = claimRepository.findMaxClaimId() + 1;
        String claimNumber = String.format("CLM-%d-%04d", claimDate.getYear(), candidate);
        while (claimRepository.existsByClaimNumberIgnoreCase(claimNumber)) {
            candidate++;
            claimNumber = String.format("CLM-%d-%04d", claimDate.getYear(), candidate);
        }
        return claimNumber;
    }

    private DocumentStatus toApiDocumentStatus(DocumentStatus status) {
        return status == DocumentStatus.VERIFIED ? DocumentStatus.AVAILABLE : status;
    }

    private ClaimSummaryDto toSummaryDto(InsuranceClaim claim) {
        return new ClaimSummaryDto(
                claim.getClaimId(),
                claim.getClaimNumber(),
                claim.getPolicy().getPolicyNumber(),
                claim.getPolicy().getProduct().getPolicyName(),
                claim.getCustomer().getCustomerId(),
                claim.getCustomer().getFullName(),
                claim.getClaimDate(),
                claim.getClaimAmount(),
                claim.getPolicy().getSumInsured(),
                toApiDocumentStatus(claim.getDocumentStatus()),
                claim.isDocumentVerified(),
                claim.getClaimStatus(),
                claim.getSubmittedAt()
        );
    }

    private ClaimDetailDto buildClaimDetailDto(InsuranceClaim claim) {
        ClaimComplianceService.ComplianceEvaluation currentCompliance = complianceService.evaluate(claim);
        List<ClaimAssessmentDto> assessments = assessmentRepository
                .findByClaimClaimIdOrderByAssessedAtDescAssessmentIdDesc(claim.getClaimId())
                .stream()
                .map(a -> toAssessmentDto(a, currentCompliance))
                .toList();

        List<ClaimDecisionDto> decisions = decisionRepository
                .findByClaimClaimIdOrderByDecisionTimestampDescDecisionIdDesc(claim.getClaimId())
                .stream()
                .map(this::toDecisionDto)
                .toList();

        ClaimAssessmentDto latest = assessments.isEmpty() ? null : assessments.get(0);

        return new ClaimDetailDto(
                claim.getClaimId(),
                claim.getClaimNumber(),
                claim.getPolicy().getPolicyId(),
                claim.getPolicy().getPolicyNumber(),
                claim.getPolicy().getProduct().getPolicyName(),
                claim.getPolicy().getProduct().getPolicyType().name(),
                claim.getPolicy().getStartDate(),
                claim.getPolicy().getMaturityDate(),
                claim.getPolicy().getStatus().name(),
                claim.getPolicy().getSumInsured(),
                claim.getCustomer().getCustomerId(),
                claim.getCustomer().getFullName(),
                claim.getClaimDate(),
                claim.getClaimAmount(),
                claim.getDescription(),
                toApiDocumentStatus(claim.getDocumentStatus()),
                claim.isDocumentVerified(),
                claim.getClaimStatus(),
                claim.getSubmittedAt(),
                latest,
                assessments,
                decisions
        );
    }

    private ClaimAssessmentDto toAssessmentDto(
            ClaimAssessment assessment,
            ClaimComplianceService.ComplianceEvaluation currentCompliance
    ) {
        boolean paymentDefault = assessment.getPremiumCompliance() != PremiumComplianceStatus.COMPLIANT;
        boolean deterministicEligible = assessment.getPremiumCompliance() == PremiumComplianceStatus.COMPLIANT
                && assessment.getPolicyValidity() == PolicyValidityStatus.VALID
                && assessment.isDocumentVerified()
                && currentCompliance.amountWithinSumInsured();
        boolean fallbackUsed = assessment.getModelName() != null
                && (assessment.getModelName().toLowerCase(Locale.ROOT).contains("fallback")
                || assessment.getModelName().toLowerCase(Locale.ROOT).contains("mock"));

        return new ClaimAssessmentDto(
                assessment.getAssessmentId(),
                assessment.getPremiumCompliance(),
                paymentDefault,
                assessment.getPolicyValidity(),
                assessment.isDocumentVerified(),
                deterministicEligible,
                currentCompliance.summaryText(),
                assessment.getAiSummary(),
                assessment.getModelName(),
                assessment.getModelVersion(),
                claimPromptVersion,
                fallbackUsed,
                assessment.getAssessedAt()
        );
    }

    private ClaimDecisionDto toDecisionDto(ClaimDecision decision) {
        return new ClaimDecisionDto(
                decision.getDecisionId(),
                decision.getFinalStatus(),
                decision.getDecisionReasons(),
                decision.getProcessingUserId(),
                decision.getDecisionTimestamp()
        );
    }
}
