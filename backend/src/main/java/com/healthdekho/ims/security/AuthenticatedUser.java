package com.healthdekho.ims.security;

import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.CustomerStatus;
import com.healthdekho.ims.entity.Role;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

/**
 * Spring Security principal wrapping an authenticated HealthDekho customer or in-memory operations admin.
 */
public class AuthenticatedUser implements UserDetails {

    private final Long customerId;
    private final String email;
    private final String passwordHash;
    private final String fullName;
    private final Role role;
    private final boolean active;

    public AuthenticatedUser(Customer customer) {
        this.customerId = customer.getCustomerId();
        this.email = customer.getEmail();
        this.passwordHash = customer.getPasswordHash();
        this.fullName = customer.getFullName();
        this.role = customer.getRole() != null ? customer.getRole() : Role.CUSTOMER;
        this.active = customer.getStatus() == CustomerStatus.ACTIVE;
    }

    public AuthenticatedUser(
            Long customerId,
            String email,
            String passwordHash,
            String fullName,
            Role role,
            boolean active
    ) {
        this.customerId = customerId;
        this.email = email;
        this.passwordHash = passwordHash;
        this.fullName = fullName;
        this.role = role;
        this.active = active;
    }

    public Long getCustomerId() {
        return customerId;
    }

    public String getFullName() {
        return fullName;
    }

    public Role getRole() {
        return role;
    }

    public boolean isAdmin() {
        return role == Role.ADMIN;
    }

    @Override
    public Collection<? extends GrantedAuthority> getAuthorities() {
        return List.of(new SimpleGrantedAuthority("ROLE_" + role.name()));
    }

    @Override
    public String getPassword() {
        return passwordHash;
    }

    @Override
    public String getUsername() {
        return email;
    }

    @Override
    public boolean isAccountNonExpired() {
        return true;
    }

    @Override
    public boolean isAccountNonLocked() {
        return active;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return active;
    }
}
