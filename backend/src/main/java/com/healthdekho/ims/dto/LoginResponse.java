package com.healthdekho.ims.dto;

public record LoginResponse(
        String token,
        String tokenType,
        long expiresInMs,
        CustomerProfileDto customer
) {
}
