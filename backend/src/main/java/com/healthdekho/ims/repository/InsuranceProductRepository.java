package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.InsuranceProduct;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface InsuranceProductRepository extends JpaRepository<InsuranceProduct, Long> {

    List<InsuranceProduct> findByActiveTrueOrderByProductIdAsc();

    Optional<InsuranceProduct> findByProductIdAndActiveTrue(Long productId);

    Optional<InsuranceProduct> findByProductCodeIgnoreCaseAndActiveTrue(String productCode);
}
