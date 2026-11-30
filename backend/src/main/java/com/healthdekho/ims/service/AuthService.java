package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.CustomerProfileDto;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.LoginResponse;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.Role;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.CustomerRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.security.JwtService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.Locale;

/**
 * Handles customer authentication against configured deployment password and profile retrieval.
 */
@Service
public class AuthService {

    private static final String SHA256_PREFIX = "sha256:";
    private static final LocalDate DEFAULT_CUSTOMER_DOB = LocalDate.of(1995, 1, 1);
    private static final String DEFAULT_CUSTOMER_PHONE = "9999999999";

    private final CustomerRepository customerRepository;
    private final JwtService jwtService;
    private final String expectedPasswordSha256;

    public AuthService(
            CustomerRepository customerRepository,
            JwtService jwtService,
            @Value("${app.admin.password:}") String configuredPassword
    ) {
        this.customerRepository = customerRepository;
        this.jwtService = jwtService;
        this.expectedPasswordSha256 = (configuredPassword != null && !configuredPassword.isBlank())
                ? sha256Hex(configuredPassword)
                : null;
    }

    @Transactional
    public LoginResponse login(LoginRequest request) {
        verifyPassword(request.password());

        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        Customer customer = customerRepository.findByEmailIgnoreCase(normalizedEmail)
                .orElseGet(() -> createCustomerForEmail(normalizedEmail));

        AuthenticatedUser principal = new AuthenticatedUser(customer);
        return buildAuthResponse(principal, toProfileDto(customer));
    }

    @Transactional(readOnly = true)
    public CustomerProfileDto getCurrentCustomerProfile(AuthenticatedUser principal) {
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
                customer.getCustomerName(),
                customer.getDateOfBirth(),
                customer.getPhoneNumber(),
                customer.getAddress(),
                Role.CUSTOMER
        );
    }

    private void verifyPassword(String rawOrEncryptedPassword) {
        if (expectedPasswordSha256 == null || rawOrEncryptedPassword == null || rawOrEncryptedPassword.isBlank()) {
            throw new BadCredentialsException("Invalid email or password.");
        }
        String trimmed = rawOrEncryptedPassword.trim();
        String presentedSha256 = trimmed.regionMatches(true, 0, SHA256_PREFIX, 0, SHA256_PREFIX.length())
                ? trimmed.substring(SHA256_PREFIX.length()).toLowerCase(Locale.ROOT)
                : sha256Hex(rawOrEncryptedPassword);

        byte[] expectedBytes = expectedPasswordSha256.getBytes(StandardCharsets.UTF_8);
        byte[] presentedBytes = presentedSha256.getBytes(StandardCharsets.UTF_8);
        if (!MessageDigest.isEqual(expectedBytes, presentedBytes)) {
            throw new BadCredentialsException("Invalid email or password.");
        }
    }

    private Customer createCustomerForEmail(String normalizedEmail) {
        Customer customer = new Customer();
        customer.setEmail(normalizedEmail);
        customer.setCustomerName(deriveCustomerName(normalizedEmail));
        customer.setDateOfBirth(DEFAULT_CUSTOMER_DOB);
        customer.setPhoneNumber(DEFAULT_CUSTOMER_PHONE);
        customer.setRole(Role.CUSTOMER);
        return customerRepository.save(customer);
    }

    private static String deriveCustomerName(String email) {
        int atIndex = email.indexOf('@');
        String localPart = atIndex > 0 ? email.substring(0, atIndex) : email;
        String[] parts = localPart.replace('.', ' ').replace('_', ' ').replace('-', ' ').trim().split("\\s+");
        StringBuilder name = new StringBuilder();
        for (String part : parts) {
            if (!part.isEmpty()) {
                if (!name.isEmpty()) {
                    name.append(' ');
                }
                name.append(Character.toUpperCase(part.charAt(0)));
                if (part.length() > 1) {
                    name.append(part.substring(1));
                }
            }
        }
        String result = name.isEmpty() ? "HealthDekho Customer" : name.toString();
        return result.length() > 100 ? result.substring(0, 100) : result;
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

    public static String sha256Hex(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                hex.append(String.format("%02x", b));
            }
            return hex.toString();
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm unavailable", ex);
        }
    }
}
