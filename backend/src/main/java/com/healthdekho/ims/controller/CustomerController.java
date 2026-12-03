package com.healthdekho.ims.controller;

import com.healthdekho.ims.dto.CreateManagedCustomerRequest;
import com.healthdekho.ims.dto.DeleteCustomerResponse;
import com.healthdekho.ims.dto.ManagedCustomerDto;
import com.healthdekho.ims.dto.UpdateCustomerResponse;
import com.healthdekho.ims.dto.UpdateManagedCustomerRequest;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.service.CustomerManagementService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/customers")
public class CustomerController {

    private final CustomerManagementService customerManagementService;

    public CustomerController(CustomerManagementService customerManagementService) {
        this.customerManagementService = customerManagementService;
    }

    @GetMapping
    public ResponseEntity<List<ManagedCustomerDto>> getManagedCustomers(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(customerManagementService.getManagedCustomersForAccount(user.getCustomerId()));
    }

    @PostMapping
    public ResponseEntity<ManagedCustomerDto> createManagedCustomer(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody CreateManagedCustomerRequest request
    ) {
        ManagedCustomerDto created = customerManagementService.createManagedCustomer(user.getCustomerId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PutMapping("/{customerId}")
    public ResponseEntity<UpdateCustomerResponse> updateManagedCustomer(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable Long customerId,
            @Valid @RequestBody UpdateManagedCustomerRequest request
    ) {
        return ResponseEntity.ok(
                customerManagementService.updateManagedCustomer(user.getCustomerId(), customerId, request)
        );
    }

    @DeleteMapping("/{customerId}")
    public ResponseEntity<DeleteCustomerResponse> deleteManagedCustomer(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable Long customerId
    ) {
        return ResponseEntity.ok(
                customerManagementService.deleteManagedCustomer(user.getCustomerId(), customerId)
        );
    }
}
