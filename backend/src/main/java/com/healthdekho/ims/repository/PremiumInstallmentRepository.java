package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.PremiumInstallment;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;

public interface PremiumInstallmentRepository extends JpaRepository<PremiumInstallment, Long> {

    List<PremiumInstallment> findByPolicyPolicyIdOrderByInstallmentNumberAsc(Long policyId);

    List<PremiumInstallment> findByPolicyPolicyIdIn(Collection<Long> policyIds);
}
