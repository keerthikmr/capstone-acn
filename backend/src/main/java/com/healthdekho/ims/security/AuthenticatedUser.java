package com.healthdekho.ims.security;

import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.entity.Role;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

import java.util.Collection;
import java.util.List;

/**
 * Spring Security principal wrapping an authenticated HealthDekho customer.
 */
public class AuthenticatedUser implements UserDetails {

    private final Long customerId;
    private final String email;
    private final String passwordHash;
    private final String customerName;
    private final Role role;

    public AuthenticatedUser(Customer customer) {
        this(customer, "");
    }

    public AuthenticatedUser(Customer customer, String passwordHash) {
        this.customerId = customer.getCustomerId();
        this.email = customer.getEmail();
        this.passwordHash = passwordHash != null ? passwordHash : "";
        this.customerName = customer.getCustomerName();
        this.role = customer.getRole() != null ? customer.getRole() : Role.CUSTOMER;
    }

    public Long getCustomerId() {
        return customerId;
    }

    public String getCustomerName() {
        return customerName;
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
        return true;
    }

    @Override
    public boolean isCredentialsNonExpired() {
        return true;
    }

    @Override
    public boolean isEnabled() {
        return true;
    }
}
