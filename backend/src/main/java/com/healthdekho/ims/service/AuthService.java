package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.CustomerProfileDto;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.LoginResponse;
import com.healthdekho.ims.dto.SignupRequest;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerStatus;
import com.healthdekho.ims.entity.Role;
import com.healthdekho.ims.exception.AccountAlreadyExistsException;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.CustomerRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.security.JwtService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Locale;

/**
 * Handles customer authentication, registration, and current user profile retrieval.
 */
@Service
public class AuthService {

    private final AuthenticationManager authenticationManager;
    private final CustomerRepository customerRepository;
    private final JwtService jwtService;
    private final PasswordEncoder passwordEncoder;
    private final String adminEmail;

    public AuthService(
            AuthenticationManager authenticationManager,
            CustomerRepository customerRepository,
            JwtService jwtService,
            PasswordEncoder passwordEncoder,
            @Value("${app.admin.email:ops.admin@healthdekho.com}") String adminEmail
    ) {
        this.authenticationManager = authenticationManager;
        this.customerRepository = customerRepository;
        this.jwtService = jwtService;
        this.passwordEncoder = passwordEncoder;
        this.adminEmail = adminEmail != null ? adminEmail.trim() : "ops.admin@healthdekho.com";
    }

    @Transactional(readOnly = true)
    public LoginResponse login(LoginRequest request) {
        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(request.email().trim(), request.password())
        );

        AuthenticatedUser principal = (AuthenticatedUser) authentication.getPrincipal();
        return buildAuthResponse(principal, getCurrentCustomerProfile(principal));
    }

    /**
     * Registers a new active customer account and returns an authenticated session payload.
     */
    @Transactional
    public LoginResponse signup(SignupRequest request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        if (normalizedEmail.equalsIgnoreCase(adminEmail)
                || customerRepository.existsByEmailIgnoreCase(normalizedEmail)) {
            throw new AccountAlreadyExistsException("An account with this email address already exists.");
        }
        if (request.dateOfBirth().isAfter(LocalDate.now())) {
            throw new BusinessValidationException("Date of birth cannot be in the future.");
        }

        Customer customer = new Customer();
        customer.setEmail(normalizedEmail);
        customer.setPasswordHash(passwordEncoder.encode(request.password()));
        customer.setFullName(request.fullName().trim());
        customer.setDateOfBirth(request.dateOfBirth());
        customer.setPhone(request.phone().trim());
        customer.setRole(Role.CUSTOMER);
        customer.setStatus(CustomerStatus.ACTIVE);

        Customer saved = customerRepository.save(customer);
        AuthenticatedUser principal = new AuthenticatedUser(saved);
        return buildAuthResponse(principal, toProfileDto(saved));
    }

    private LoginResponse buildAuthResponse(AuthenticatedUser principal, CustomerProfileDto profile) {
        String token = jwtService.generateToken(principal);
        return new LoginResponse(
                token,
                "Bearer",
                jwtService.getExpirationMs(),
                profile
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
