package com.healthdekho.ims.controller;

import com.healthdekho.ims.dto.PagedResponse;
import com.healthdekho.ims.dto.PolicyDeregistrationResponse;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.dto.PolicyRegistrationResponse;
import com.healthdekho.ims.dto.PolicySearchResultDto;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.service.PolicySearchService;
import com.healthdekho.ims.service.PolicyService;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/policies")
public class PolicyController {

    private final PolicyService policyService;
    private final PolicySearchService policySearchService;

    public PolicyController(PolicyService policyService, PolicySearchService policySearchService) {
        this.policyService = policyService;
        this.policySearchService = policySearchService;
    }

    @PostMapping
    public ResponseEntity<PolicyRegistrationResponse> registerPolicy(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody PolicyRegistrationRequest request
    ) {
        PolicyRegistrationResponse response = policyService.registerPolicy(user.getCustomerId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @PostMapping("/{policyNumber}/deregister")
    public ResponseEntity<PolicyDeregistrationResponse> deregisterPolicy(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable String policyNumber
    ) {
        return ResponseEntity.ok(policyService.deregisterPolicy(policyNumber, user));
    }

    @GetMapping("/search")
    public ResponseEntity<PagedResponse<PolicySearchResultDto>> searchPolicies(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) String customerName,
            @RequestParam(required = false) String policyNumber,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate dateOfBirth,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {
        return ResponseEntity.ok(
                policySearchService.searchPolicies(customerName, policyNumber, dateOfBirth, page, size, user)
        );
    }
}
