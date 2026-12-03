package com.healthdekho.ims.dto;

public record DeleteCustomerResponse(
        Long customerId,
        boolean accountRemoved,
        String message
) {
}
