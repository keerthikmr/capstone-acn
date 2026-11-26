package com.healthdekho.ims.controller;

import com.healthdekho.ims.dto.CustomerPolicySummaryDto;
import com.healthdekho.ims.dto.DashboardTimelineDto;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.service.PolicyService;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/dashboard")
public class DashboardController {

    private final PolicyService policyService;

    public DashboardController(PolicyService policyService) {
        this.policyService = policyService;
    }

    @GetMapping("/policies")
    public ResponseEntity<List<CustomerPolicySummaryDto>> getMyPolicies(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(policyService.getCustomerDashboardPolicies(user.getCustomerId()));
    }

    @GetMapping("/timeline")
    public ResponseEntity<DashboardTimelineDto> getTimeline(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(policyService.getDashboardTimeline(user.getCustomerId()));
    }
}
