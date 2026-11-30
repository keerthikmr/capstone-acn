package com.healthdekho.ims.dto;

import com.healthdekho.ims.entity.Role;

import java.time.LocalDate;

public record CustomerProfileDto(
        Long customerId,
        String email,
        String customerName,
        LocalDate dateOfBirth,
        String phoneNumber,
        String address,
        Role role
) {
}
