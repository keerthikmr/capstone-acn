package com.healthdekho.ims.repository;

import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerStatus;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface CustomerRepository extends JpaRepository<Customer, Long> {

    Optional<Customer> findByEmailIgnoreCase(String email);

    boolean existsByEmailIgnoreCase(String email);

    List<Customer> findByManagedByCustomerIdOrderByCustomerIdAsc(Long managerCustomerId);

    List<Customer> findByManagedByCustomerIdAndStatusOrderByCustomerIdAsc(
            Long managerCustomerId,
            CustomerStatus status
    );
}
