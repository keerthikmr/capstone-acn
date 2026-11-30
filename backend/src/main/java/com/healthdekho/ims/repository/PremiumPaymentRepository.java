package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.PremiumPayment;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Collection;
import java.util.List;

public interface PremiumPaymentRepository extends JpaRepository<PremiumPayment, Long> {

    @EntityGraph(attributePaths = {"installment"})
    List<PremiumPayment> findByInstallmentPolicyPolicyIdOrderByPaymentDateDescPaymentIdDesc(Long policyId);

    @EntityGraph(attributePaths = {"installment"})
    List<PremiumPayment> findByInstallmentPolicyPolicyIdIn(Collection<Long> policyIds);

    boolean existsByInstallmentPolicyPolicyId(Long policyId);

    boolean existsByTransactionReferenceIgnoreCase(String transactionReference);

    boolean existsByReceiptNumberIgnoreCase(String receiptNumber);

    @Query("SELECT COALESCE(MAX(p.paymentId), 0) FROM PremiumPayment p")
    Long findMaxPaymentId();
}
