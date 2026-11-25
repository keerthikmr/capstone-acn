package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.ClaimDecision;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ClaimDecisionRepository extends JpaRepository<ClaimDecision, Long> {

    List<ClaimDecision> findByClaimClaimIdOrderByDecisionTimestampDescDecisionIdDesc(Long claimId);
}
