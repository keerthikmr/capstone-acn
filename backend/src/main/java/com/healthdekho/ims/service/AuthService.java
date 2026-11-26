package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.CustomerProfileDto;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.LoginResponse;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerStatus;
import com.healthdekho.ims.entity.Role;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.CustomerRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.security.JwtService;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Handles customer authentication and current user profile retrieval.
 */
@Service
public class AuthService {

    private final AuthenticationManager authenticationManager;
    private final CustomerRepository customerRepository;
    private final JwtService jwtService;

    public AuthService(
            AuthenticationManager authenticationManager,
            CustomerRepository customerRepository,
            JwtService jwtService
    ) {
        this.authenticationManager = authenticationManager;
        this.customerRepository = customerRepository;
        this.jwtService = jwtService;
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.email().trim(), request.password())
        );

        AuthenticatedUser principal = (AuthenticatedUser) authentication.getPrincipal();
        String token = jwtService.generateToken(principal);

        return new LoginResponse(
                token,
                "Bearer",
                jwtService.getExpirationMs(),
                getCurrentCustomerProfile(principal)
        );
    }

    @Transactional(readOnly = true)
    public CustomerProfileDto getCurrentCustomerProfile(AuthenticatedUser principal) {
        if (principal.isAdmin() && (principal.getCustomerId() == null || principal.getCustomerId() == 0L)) {
            return new CustomerProfileDto(
                    0L,
                    principal.getUsername(),
                    principal.getFullName(),
                    null,
                    "Operations",
                    Role.ADMIN,
                    CustomerStatus.ACTIVE
            );
        }
        return toProfileDto(getCustomerEntity(principal.getCustomerId()));
    }

    @Transactional(readOnly = true)
    public Customer getCustomerEntity(Long customerId) {
        return customerRepository.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer not found for ID: " + customerId));
    }

    public CustomerProfileDto toProfileDto(Customer customer) {
        return new CustomerProfileDto(
                customer.getCustomerId(),
                customer.getEmail(),
                customer.getFullName(),
                customer.getDateOfBirth(),
                customer.getPhone(),
                customer.getRole(),
                customer.getStatus()
        );
    }
}
