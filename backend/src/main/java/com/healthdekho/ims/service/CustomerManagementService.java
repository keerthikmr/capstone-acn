package com.healthdekho.ims.service;

import com.healthdekho.ims.dto.CreateManagedCustomerRequest;
import com.healthdekho.ims.dto.DeleteCustomerResponse;
import com.healthdekho.ims.dto.ManagedCustomerDto;
import com.healthdekho.ims.dto.UpdateCustomerResponse;
import com.healthdekho.ims.dto.UpdateManagedCustomerRequest;
import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerPolicy;
import com.healthdekho.ims.entity.CustomerStatus;
import com.healthdekho.ims.entity.PolicyStatus;
import com.healthdekho.ims.entity.Role;
import com.healthdekho.ims.exception.BusinessValidationException;
import com.healthdekho.ims.exception.DuplicateCustomerException;
import com.healthdekho.ims.exception.ResourceNotFoundException;
import com.healthdekho.ims.repository.AiRecommendationRequestRepository;
import com.healthdekho.ims.repository.CustomerPolicyRepository;
import com.healthdekho.ims.repository.CustomerRepository;
import com.healthdekho.ims.repository.InsuranceClaimRepository;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.security.JwtService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Allows an authenticated account holder to add and manage multiple customer profiles
 * (e.g., self and family dependents) under a single login account.
 */
@Service
public class CustomerManagementService {

    private final CustomerRepository customerRepository;
    private final CustomerPolicyRepository customerPolicyRepository;
    private final AiRecommendationRequestRepository recommendationRequestRepository;
    private final InsuranceClaimRepository claimRepository;
    private final JwtService jwtService;
    private final String adminEmail;

    public CustomerManagementService(
            CustomerRepository customerRepository,
            CustomerPolicyRepository customerPolicyRepository,
            AiRecommendationRequestRepository recommendationRequestRepository,
            InsuranceClaimRepository claimRepository,
            JwtService jwtService,
            @Value("${app.admin.email:ops.admin@healthdekho.com}") String adminEmail
    ) {
        this.customerRepository = customerRepository;
        this.customerPolicyRepository = customerPolicyRepository;
        this.recommendationRequestRepository = recommendationRequestRepository;
        this.claimRepository = claimRepository;
        this.jwtService = jwtService;
        this.adminEmail = adminEmail != null ? adminEmail.trim() : "ops.admin@healthdekho.com";
    }

    @Transactional(readOnly = true)
    public List<ManagedCustomerDto> getManagedCustomersForAccount(Long accountCustomerId) {
        if (!isCustomerAccount(accountCustomerId)) {
            return List.of();
        }
        return getAuthorizedCustomers(accountCustomerId).stream()
                .map(c -> toDto(c, c.getCustomerId().equals(accountCustomerId)))
                .toList();
    }

    @Transactional(readOnly = true)
    public List<Long> getAuthorizedCustomerIds(Long accountCustomerId) {
        if (!isCustomerAccount(accountCustomerId)) {
            return List.of();
        }
        return getAuthorizedCustomers(accountCustomerId).stream()
                .map(Customer::getCustomerId)
                .toList();
    }

    @Transactional(readOnly = true)
    public Customer resolveTargetCustomer(Long accountCustomerId, Long requestedCustomerId) {
        requireCustomerAccount(accountCustomerId);
        Customer accountHolder = loadCustomer(accountCustomerId);
        if (requestedCustomerId == null || requestedCustomerId.equals(accountCustomerId)) {
            return accountHolder;
        }
        Customer target = loadCustomer(requestedCustomerId);
        if (target.getStatus() != CustomerStatus.ACTIVE
                || target.getManagedBy() == null
                || !target.getManagedBy().getCustomerId().equals(accountCustomerId)) {
            throw new AccessDeniedException(
                    "You are not authorized to manage customer ID: " + requestedCustomerId
            );
        }
        return target;
    }

    public boolean canAccessCustomer(AuthenticatedUser user, Customer customer) {
        if (user.isAdmin()) {
            return true;
        }
        if (customer.getCustomerId().equals(user.getCustomerId())) {
            return true;
        }
        return customer.getManagedBy() != null
                && customer.getManagedBy().getCustomerId().equals(user.getCustomerId());
    }

    @Transactional
    public ManagedCustomerDto createManagedCustomer(Long accountCustomerId, CreateManagedCustomerRequest request) {
        requireCustomerAccount(accountCustomerId);
        Customer accountHolder = loadCustomer(accountCustomerId);

        ValidatedProfile profile = validateAndNormalizeProfile(
                accountCustomerId,
                null,
                false,
                request.fullName(),
                request.dateOfBirth(),
                request.phone(),
                request.email()
        );

        Customer managedCustomer = new Customer();
        managedCustomer.setFullName(profile.fullName());
        managedCustomer.setDateOfBirth(profile.dateOfBirth());
        managedCustomer.setPhone(profile.phone());
        managedCustomer.setEmail(profile.email());
        managedCustomer.setPasswordHash(null);
        managedCustomer.setRole(Role.CUSTOMER);
        managedCustomer.setStatus(CustomerStatus.ACTIVE);
        managedCustomer.setManagedBy(accountHolder);

        Customer saved = customerRepository.save(managedCustomer);
        return toDto(saved, false);
    }

    @Transactional
    public UpdateCustomerResponse updateManagedCustomer(
            Long accountCustomerId,
            Long targetCustomerId,
            UpdateManagedCustomerRequest request
    ) {
        requireCustomerAccount(accountCustomerId);
        Customer target = resolveTargetCustomer(accountCustomerId, targetCustomerId);
        boolean isSelf = target.getCustomerId().equals(accountCustomerId);

        ValidatedProfile profile = validateAndNormalizeProfile(
                accountCustomerId,
                target.getCustomerId(),
                isSelf,
                request.fullName(),
                request.dateOfBirth(),
                request.phone(),
                request.email()
        );

        String previousEmail = target.getEmail();
        target.setFullName(profile.fullName());
        target.setDateOfBirth(profile.dateOfBirth());
        target.setPhone(profile.phone());
        target.setEmail(profile.email());

        Customer saved = customerRepository.save(target);
        String refreshedToken = null;
        if (isSelf && previousEmail != null && !previousEmail.equalsIgnoreCase(saved.getEmail())) {
            refreshedToken = jwtService.generateToken(new AuthenticatedUser(saved));
        }

        return new UpdateCustomerResponse(toDto(saved, isSelf), refreshedToken);
    }

    @Transactional
    public DeleteCustomerResponse deleteManagedCustomer(Long accountCustomerId, Long targetCustomerId) {
        requireCustomerAccount(accountCustomerId);
        Customer target = resolveTargetCustomer(accountCustomerId, targetCustomerId);
        boolean isSelf = target.getCustomerId().equals(accountCustomerId);

        if (isSelf) {
            List<Customer> dependents = customerRepository
                    .findByManagedByCustomerIdAndStatusOrderByCustomerIdAsc(accountCustomerId, CustomerStatus.ACTIVE);
            if (!dependents.isEmpty()) {
                throw new BusinessValidationException(
                        "Please remove all managed customers before removing your account."
                );
            }
        }

        List<CustomerPolicy> activePolicies = customerPolicyRepository
                .findByCustomerCustomerIdAndStatusNotOrderByCreatedAtDesc(
                        target.getCustomerId(),
                        PolicyStatus.CANCELLED
                );
        if (!activePolicies.isEmpty()) {
            String policySummary = activePolicies.stream()
                    .map(p -> "%s (%s)".formatted(p.getPolicyNumber(), p.getProduct().getPolicyName()))
                    .reduce((a, b) -> a + ", " + b)
                    .orElse("");
            throw new BusinessValidationException(
                    "Cannot remove '%s' because they still have registered policy/policies: %s. Please de-register from those policies first."
                            .formatted(target.getFullName(), policySummary)
            );
        }

        boolean hasAnyHistoricalPolicy = !customerPolicyRepository
                .findByCustomerCustomerIdOrderByCreatedAtDesc(target.getCustomerId())
                .isEmpty();
        boolean hasClaims = claimRepository.existsByCustomerCustomerId(target.getCustomerId());

        if (hasAnyHistoricalPolicy || hasClaims) {
            target.setStatus(CustomerStatus.INACTIVE);
            customerRepository.save(target);
            return new DeleteCustomerResponse(
                    target.getCustomerId(),
                    isSelf,
                    isSelf
                            ? "Account '%s' has been deactivated (historical cancelled policies preserved).".formatted(target.getFullName())
                            : "Removed '%s' from active policy holders (historical cancelled policies/claims preserved).".formatted(target.getFullName())
            );
        }

        recommendationRequestRepository.deleteByCustomerCustomerId(target.getCustomerId());
        customerRepository.delete(target);
        return new DeleteCustomerResponse(
                target.getCustomerId(),
                isSelf,
                isSelf
                        ? "Account '%s' has been removed.".formatted(target.getFullName())
                        : "Removed customer '%s'.".formatted(target.getFullName())
        );
    }

    private ValidatedProfile validateAndNormalizeProfile(
            Long accountCustomerId,
            Long excludeCustomerId,
            boolean emailRequired,
            String rawFullName,
            LocalDate dateOfBirth,
            String rawPhone,
            String rawEmail
    ) {
        String normalizedName = normalizeName(rawFullName);
        if (normalizedName.isEmpty()) {
            throw new BusinessValidationException("Customer full name is required.");
        }
        if (dateOfBirth == null || dateOfBirth.isAfter(LocalDate.now())) {
            throw new BusinessValidationException("Date of birth cannot be in the future.");
        }
        String normalizedPhone = rawPhone == null ? "" : rawPhone.trim();
        if (normalizedPhone.isEmpty()) {
            throw new BusinessValidationException("Phone number is required.");
        }

        boolean duplicateExists = getAuthorizedCustomers(accountCustomerId).stream()
                .filter(c -> excludeCustomerId == null || !c.getCustomerId().equals(excludeCustomerId))
                .anyMatch(existing -> normalizeName(existing.getFullName()).equalsIgnoreCase(normalizedName)
                        && existing.getDateOfBirth().equals(dateOfBirth));
        if (duplicateExists) {
            throw new DuplicateCustomerException(
                    "A customer with name '%s' and date of birth %s already exists under your account."
                            .formatted(normalizedName, dateOfBirth)
            );
        }

        String normalizedEmail = null;
        if (rawEmail != null && !rawEmail.isBlank()) {
            normalizedEmail = rawEmail.trim().toLowerCase(Locale.ROOT);
            if (normalizedEmail.equalsIgnoreCase(adminEmail)) {
                throw new DuplicateCustomerException(
                        "A customer with email '%s' already exists.".formatted(normalizedEmail)
                );
            }
            String candidateEmail = normalizedEmail;
            customerRepository.findByEmailIgnoreCase(candidateEmail)
                    .filter(existing -> excludeCustomerId == null || !existing.getCustomerId().equals(excludeCustomerId))
                    .ifPresent(existing -> {
                        throw new DuplicateCustomerException(
                                "A customer with email '%s' already exists.".formatted(candidateEmail)
                        );
                    });
        } else if (emailRequired) {
            throw new BusinessValidationException("Account holder email address is required.");
        }

        return new ValidatedProfile(normalizedName, dateOfBirth, normalizedPhone, normalizedEmail);
    }

    private List<Customer> getAuthorizedCustomers(Long accountCustomerId) {
        Customer accountHolder = loadCustomer(accountCustomerId);
        List<Customer> all = new ArrayList<>();
        all.add(accountHolder);
        all.addAll(customerRepository.findByManagedByCustomerIdAndStatusOrderByCustomerIdAsc(
                accountCustomerId,
                CustomerStatus.ACTIVE
        ));
        return all;
    }

    private Customer loadCustomer(Long customerId) {
        return customerRepository.findById(customerId)
                .orElseThrow(() -> new ResourceNotFoundException("Customer not found for ID: " + customerId));
    }

    private static boolean isCustomerAccount(Long accountCustomerId) {
        return accountCustomerId != null && accountCustomerId > 0L;
    }

    private static void requireCustomerAccount(Long accountCustomerId) {
        if (!isCustomerAccount(accountCustomerId)) {
            throw new BusinessValidationException("Sign in with a customer account to manage policy holders.");
        }
    }

    private ManagedCustomerDto toDto(Customer customer, boolean self) {
        return new ManagedCustomerDto(
                customer.getCustomerId(),
                customer.getFullName(),
                customer.getDateOfBirth(),
                customer.getPhone(),
                customer.getEmail(),
                self,
                customer.getStatus()
        );
    }

    private static String normalizeName(String name) {
        return name == null ? "" : name.trim().replaceAll("\\s+", " ");
    }

    private record ValidatedProfile(
            String fullName,
            LocalDate dateOfBirth,
            String phone,
            String email
    ) {
    }
}
