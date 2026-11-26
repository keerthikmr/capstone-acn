package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.PremiumPayment;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;

public interface PremiumPaymentRepository extends JpaRepository<PremiumPayment, Long> {

    @EntityGraph(attributePaths = {"installment"})
    List<PremiumPayment> findByInstallmentPolicyPolicyIdOrderByPaymentDateDescPaymentIdDesc(Long policyId);

    boolean existsByInstallmentPolicyPolicyId(Long policyId);

    @Query(value = "SELECT nextval('payment_txn_seq')", nativeQuery = true)
    Long nextTransactionSequence();
}
