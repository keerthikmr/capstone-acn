package com.healthdekho.ims.controller;

import com.healthdekho.ims.dto.ClaimDetailDto;
import com.healthdekho.ims.dto.ClaimRegistrationRequest;
import com.healthdekho.ims.dto.ClaimSummaryDto;
import com.healthdekho.ims.dto.PagedResponse;
import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.service.ClaimService;
import jakarta.validation.Valid;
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

/**
 * REST endpoints for customer claim showcase, registration, and AI-assisted assessment.
 */
@RestController
@RequestMapping("/api/claims")
public class ClaimController {

    private final ClaimService claimService;

    public ClaimController(ClaimService claimService) {
        this.claimService = claimService;
    }

    @PostMapping
    public ResponseEntity<ClaimDetailDto> registerClaim(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody ClaimRegistrationRequest request
    ) {
        ClaimDetailDto created = claimService.registerClaim(request, user);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @GetMapping
    public ResponseEntity<PagedResponse<ClaimSummaryDto>> listClaims(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) ClaimStatus claimStatus,
            @RequestParam(required = false) String policyNumber,
            @RequestParam(required = false) String claimNumber,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "10") int size
    ) {
        return ResponseEntity.ok(
                claimService.listClaims(claimStatus, policyNumber, claimNumber, page, size, user)
        );
    }

    @GetMapping("/{claimNumber}")
    public ResponseEntity<ClaimDetailDto> getClaimDetails(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable String claimNumber
    ) {
        return ResponseEntity.ok(claimService.getClaimDetails(claimNumber, user));
    }

    @PostMapping("/{claimNumber}/assess")
    public ResponseEntity<ClaimDetailDto> assessClaim(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable String claimNumber
    ) {
        return ResponseEntity.ok(claimService.assessClaim(claimNumber, user));
    }
}
