package com.healthdekho.ims.security;

import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.Role;
import com.healthdekho.ims.repository.CustomerRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CustomerUserDetailsService implements UserDetailsService {

    private final CustomerRepository customerRepository;
    private final String adminEmail;
    private final String adminPasswordHash;

    public CustomerUserDetailsService(
            CustomerRepository customerRepository,
            @Value("${app.admin.email:ops.admin@healthdekho.com}") String adminEmail,
            @Value("${app.admin.password:}") String adminPassword
    ) {
        this.customerRepository = customerRepository;
        this.adminEmail = adminEmail != null ? adminEmail.trim() : "ops.admin@healthdekho.com";
        this.adminPasswordHash = (adminPassword != null && !adminPassword.isBlank())
                ? new BCryptPasswordEncoder().encode(adminPassword)
                : null;
    }

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        String normalized = username == null ? "" : username.trim();
        if (adminPasswordHash != null
                && (normalized.equalsIgnoreCase(adminEmail) || normalized.equalsIgnoreCase("admin"))) {
            return new AuthenticatedUser(
                    0L,
                    adminEmail,
                    adminPasswordHash,
                    "Operations Admin",
                    Role.ADMIN,
                    true
            );
        }

        Customer customer = customerRepository.findByEmailIgnoreCase(normalized)
                .filter(c -> c.getPasswordHash() != null && !c.getPasswordHash().isBlank())
                .orElseThrow(() -> new UsernameNotFoundException("Customer not found for email: " + username));
        return new AuthenticatedUser(customer);
    }
}
