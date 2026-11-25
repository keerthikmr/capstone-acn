package com.healthdekho.ims.controller;

import com.healthdekho.ims.dto.PolicyPaymentDetailsDto;
import com.healthdekho.ims.dto.PremiumPaymentRequest;
import com.healthdekho.ims.dto.PremiumPaymentResultDto;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.service.PaymentService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/payments")
public class PaymentController {

    private final PaymentService paymentService;

    public PaymentController(PaymentService paymentService) {
        this.paymentService = paymentService;
    }

    @GetMapping("/policies/{policyNumber}")
    public ResponseEntity<PolicyPaymentDetailsDto> getPolicyPaymentDetails(
            @PathVariable String policyNumber,
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(paymentService.getPolicyPaymentDetails(policyNumber, user));
    }

    @PostMapping
    public ResponseEntity<PremiumPaymentResultDto> processPayment(
            @Valid @RequestBody PremiumPaymentRequest request,
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(paymentService.processPayments(request, user));
    }
}
