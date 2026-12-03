package com.healthdekho.ims.dto;

public record UpdateCustomerResponse(
        ManagedCustomerDto customer,
        String refreshedToken
) {
}
