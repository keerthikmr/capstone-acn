package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.CustomerStatus;

import java.time.LocalDate;

public record ManagedCustomerDto(
        Long customerId,
        String fullName,
        LocalDate dateOfBirth,
        String phone,
        String email,
        boolean self,
        CustomerStatus status
) {
}
