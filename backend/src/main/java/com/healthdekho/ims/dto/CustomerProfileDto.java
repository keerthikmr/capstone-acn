package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.CustomerStatus;
import com.healthdekho.ims.entity.Role;

import java.time.LocalDate;

public record CustomerProfileDto(
        Long customerId,
        String email,
        String fullName,
        LocalDate dateOfBirth,
        String phone,
        Role role,
        CustomerStatus status
) {
}
