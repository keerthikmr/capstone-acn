package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.ClaimAssessment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ClaimAssessmentRepository extends JpaRepository<ClaimAssessment, Long> {

    List<ClaimAssessment> findByClaimClaimIdOrderByAssessedAtDescAssessmentIdDesc(Long claimId);

    Optional<ClaimAssessment> findTopByClaimClaimIdOrderByAssessedAtDescAssessmentIdDesc(Long claimId);
}
