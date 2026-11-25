package com.healthdekho.ims.security;

import com.healthdekho.ims.entity.Customer;
import com.healthdekho.ims.repository.CustomerRepository;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.security.core.userdetails.UserDetailsService;
import org.springframework.security.core.userdetails.UsernameNotFoundException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CustomerUserDetailsService implements UserDetailsService {

    private final CustomerRepository customerRepository;

    public CustomerUserDetailsService(CustomerRepository customerRepository) {
        this.customerRepository = customerRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public UserDetails loadUserByUsername(String username) throws UsernameNotFoundException {
        Customer customer = customerRepository.findByEmailIgnoreCase(username.trim())
                .filter(c -> c.getPasswordHash() != null && !c.getPasswordHash().isBlank())
                .orElseThrow(() -> new UsernameNotFoundException("Customer not found for email: " + username));
        return new AuthenticatedUser(customer);
    }
}
