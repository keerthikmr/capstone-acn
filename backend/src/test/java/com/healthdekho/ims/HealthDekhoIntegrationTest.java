package com.healthdekho.ims;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.ai.ClaimAssessmentTools;
import com.healthdekho.ims.dto.ClaimDecisionRequest;
import com.healthdekho.ims.dto.ClaimRegistrationRequest;
import com.healthdekho.ims.dto.CreateManagedCustomerRequest;
import com.healthdekho.ims.dto.DocumentVerificationRequest;
import com.healthdekho.ims.dto.InstallmentPaymentRequestItem;
import com.healthdekho.ims.dto.LoginRequest;
import com.healthdekho.ims.dto.PolicyCustomizationOptions;
import com.healthdekho.ims.dto.PolicyRegistrationRequest;
import com.healthdekho.ims.dto.PremiumPaymentRequest;
import com.healthdekho.ims.dto.RecommendationRequestDto;
import com.healthdekho.ims.dto.UpdateManagedCustomerRequest;
import com.healthdekho.ims.entity.ClaimStatus;
import com.healthdekho.ims.entity.DocumentStatus;
import com.healthdekho.ims.entity.PolicyType;
import com.healthdekho.ims.entity.PremiumFrequency;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Transactional
class HealthDekhoIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ClaimAssessmentTools claimAssessmentTools;

    @Test
    void loginRejectsInvalidCredentialsAndAuthenticatesSeededCustomer() throws Exception {
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new LoginRequest("aarav.sharma@example.com", "WrongPassword"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.message", containsString("Invalid email or password")));

        String token = loginAs("aarav.sharma@example.com");

        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("aarav.sharma@example.com")))
                .andExpect(jsonPath("$.fullName", is("Aarav Sharma")));
    }

    @Test
    void dashboardAndAvailableProductsExcludeAlreadyRegisteredPolicies() throws Exception {
        String token = loginAs("aarav.sharma@example.com");

        mockMvc.perform(get("/api/dashboard/policies")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].policyNumber", is("HDP-2026-0001")));

        // Aarav already registered for HD-TERM-001 (productId 2001)
        mockMvc.perform(get("/api/products/available")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(4)))
                .andExpect(jsonPath("$[*].productCode", everyItem(not(is("HD-TERM-001")))));
    }

    @Test
    void aiRecommendationsExcludeRegisteredProductsAndPersistRequest() throws Exception {
        String token = loginAs("aarav.sharma@example.com");

        RecommendationRequestDto futureDobRequest = new RecommendationRequestDto(
                LocalDate.now().plusDays(1),
                "Family health",
                "1 year",
                PolicyType.HEALTH
        );
        mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(futureDobRequest)))
                .andExpect(status().isBadRequest());

        RecommendationRequestDto validRequest = new RecommendationRequestDto(
                null,
                "Comprehensive family health coverage",
                "1 year",
                PolicyType.HEALTH
        );

        MvcResult result = mockMvc.perform(post("/api/recommendations")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validRequest)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.calculatedAge", greaterThan(20)))
                .andExpect(jsonPath("$.recommendations", hasSize(greaterThan(0))))
                .andExpect(jsonPath("$.recommendations[*].productCode", everyItem(not(is("HD-TERM-001")))))
                .andExpect(jsonPath("$.recommendations[*].productCode", hasItem("HD-HEALTH-001")))
                .andReturn();

        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        long recommendationItemId = body.get("recommendations").get(0).get("recommendationItemId").asLong();
        long recommendedProductId = body.get("recommendations").get(0).get("productId").asLong();

        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(recommendedProductId, LocalDate.now(), recommendationItemId))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.policyNumber", containsString("HDP-")));

        mockMvc.perform(get("/api/recommendations")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].recommendations[0].selectedForRegistration", is(true)));
    }

    @Test
    void policyRegistrationPreventsDuplicatesAndGeneratesInstallments() throws Exception {
        String rohanToken = loginAs("rohan.verma@example.com");

        // Rohan registers for HD-HEALTH-001 (productId 2002: 12 months, YEARLY, 18000.00)
        MvcResult created = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(2002L, LocalDate.now(), null))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.installmentCount", is(1)))
                .andExpect(jsonPath("$.totalPremiumPayable", is(18000.00)))
                .andReturn();

        String policyNumber = objectMapper.readTree(created.getResponse().getContentAsString())
                .get("policyNumber").asText();

        // Duplicate registration must fail with 409 Conflict
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new PolicyRegistrationRequest(2002L, LocalDate.now(), null))))
                .andExpect(status().isConflict());

        // Pay the single installment and verify policy transitions to FULLY_PAID
        MvcResult detailsResult = mockMvc.perform(get("/api/payments/policies/" + policyNumber)
                        .header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.installments", hasSize(1)))
                .andReturn();

        long installmentId = objectMapper.readTree(detailsResult.getResponse().getContentAsString())
                .get("installments").get(0).get("installmentId").asLong();

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                policyNumber,
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(installmentId, new BigDecimal("18000.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updatedPolicyDetails.policyStatus", is("FULLY_PAID")))
                .andExpect(jsonPath("$.updatedPolicyDetails.totalRemainingAmount", is(0.0)));

        // Duplicate payment against PAID installment must fail
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                policyNumber,
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(installmentId, new BigDecimal("100.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("already fully paid")));
    }

    @Test
    void latePaymentAfterGracePeriodAppliesTenPercentPenaltyAndPreventsOverpayment() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");

        // Installment 4002 on HDP-2026-0001 has scheduled=1250.00, paid=500.00, graceEnd=2027-01-20
        // Paying on 2027-02-01 (past grace period) incurs 10% of 750.00 = 75.00 penalty -> total due 825.00
        LocalDate latePaymentDate = LocalDate.of(2027, 2, 1);

        // Overpayment attempt (900.00 > 825.00) must be rejected
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "CARD",
                                latePaymentDate,
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("900.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("exceeds outstanding balance")));

        // Exact payment including 10% penalty (825.00) succeeds
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "CARD",
                                latePaymentDate,
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("825.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions[0].penaltyAmount", is(75.00)))
                .andExpect(jsonPath("$.transactions[0].amountPaid", is(825.00)));
    }

    @Test
    void policySearchSupportsCriteriaValidationAndRoleScoping() throws Exception {
        String adminToken = loginAs("ops.admin@healthdekho.com");
        String aaravToken = loginAs("aarav.sharma@example.com");

        mockMvc.perform(get("/api/policies/search")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/policies/search")
                        .param("policyNumber", "HDP-2026-0002")
                        .param("dateOfBirth", "1985-09-22")
                        .header("Authorization", "Bearer " + adminToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].customerName", is("Meera Iyer")));

        // Customer cannot view another customer's policy in payment lookup
        mockMvc.perform(get("/api/payments/policies/HDP-2026-0002")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isForbidden());
    }

    @Test
    void enforcesSequentialInstallmentPaymentOrder() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");

        // Installment 4002 (#2) has 750.00 remaining; 4003 (#3) has 1250.00 remaining.
        // Paying #3 directly while #2 is unpaid must fail.
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.of(2026, 12, 25),
                                List.of(new InstallmentPaymentRequestItem(4003L, new BigDecimal("1250.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Upcoming installment #2 must be paid before paying future installment #3")));

        // Partially paying #2 while also selecting #3 must fail.
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.of(2026, 12, 25),
                                List.of(
                                        new InstallmentPaymentRequestItem(4002L, new BigDecimal("500.00")),
                                        new InstallmentPaymentRequestItem(4003L, new BigDecimal("1250.00"))
                                )
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("Installment #2 must be paid in full before paying future installment #3")));

        // Paying #2 in full along with #3 sequentially succeeds.
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.of(2026, 12, 25),
                                List.of(
                                        new InstallmentPaymentRequestItem(4002L, new BigDecimal("750.00")),
                                        new InstallmentPaymentRequestItem(4003L, new BigDecimal("1250.00"))
                                )
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.transactions", hasSize(2)))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[1].paymentStatus", is("PAID")))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[2].paymentStatus", is("PAID")));
    }

    @Test
    void accountHolderCanManageMultipleCustomersWithPerCustomerDuplicateChecks() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");
        String meeraToken = loginAs("meera.iyer@example.com");

        // Duplicate of account holder (name + DOB) must fail with 409 Conflict
        mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "  aarav   sharma ",
                                LocalDate.of(1990, 4, 15),
                                "9876501001",
                                null
                        ))))
                .andExpect(status().isConflict());

        // Add dependent customer (child/dependent eligible for HD-TERM-001)
        MvcResult createdCust = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Vivaan Sharma",
                                LocalDate.of(2006, 5, 10),
                                "9876501099",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.fullName", is("Vivaan Sharma")))
                .andExpect(jsonPath("$.self", is(false)))
                .andReturn();

        long vivaanId = objectMapper.readTree(createdCust.getResponse().getContentAsString())
                .get("customerId").asLong();

        // Duplicate dependent (same name + DOB) under same account must fail with 409 Conflict
        mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "vivaan sharma",
                                LocalDate.of(2006, 5, 10),
                                "9876501088",
                                null
                        ))))
                .andExpect(status().isConflict());

        // HD-TERM-001 (2001) is already owned by Aarav, but available for Vivaan
        mockMvc.perform(get("/api/products/available")
                        .param("customerId", String.valueOf(vivaanId))
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].productCode", hasItem("HD-TERM-001")));

        // Register HD-TERM-001 (2001) for Vivaan -> succeeds (duplicate check is per-customer, not per-account)
        MvcResult childPolicy = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2001L,
                                LocalDate.now(),
                                null,
                                vivaanId
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customerName", is("Vivaan Sharma")))
                .andReturn();

        String childPolicyNumber = objectMapper.readTree(childPolicy.getResponse().getContentAsString())
                .get("policyNumber").asText();

        // Registering HD-TERM-001 again for Vivaan must fail with 409 Conflict
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2001L,
                                LocalDate.now(),
                                null,
                                vivaanId
                        ))))
                .andExpect(status().isConflict());

        // Account holder sees Vivaan's policy on dashboard, search, and payments
        mockMvc.perform(get("/api/dashboard/policies")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].customerName", hasItem("Vivaan Sharma")));

        mockMvc.perform(get("/api/policies/search")
                        .param("customerName", "Vivaan")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].policyNumber", is(childPolicyNumber)));

        mockMvc.perform(get("/api/payments/policies/" + childPolicyNumber)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customerName", is("Vivaan Sharma")));

        // Unrelated account holder (Meera) must get 403 Forbidden for Vivaan's customerId and policy
        mockMvc.perform(get("/api/products/available")
                        .param("customerId", String.valueOf(vivaanId))
                        .header("Authorization", "Bearer " + meeraToken))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/payments/policies/" + childPolicyNumber)
                        .header("Authorization", "Bearer " + meeraToken))
                .andExpect(status().isForbidden());
    }

    @Test
    void accountHolderCanEditAndRemoveSelfAndManagedCustomersWithGuards() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");

        // Create two managed dependents under Aarav
        MvcResult firstDep = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Ananya Sharma",
                                LocalDate.of(2005, 3, 14),
                                "9876501055",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long ananyaId = objectMapper.readTree(firstDep.getResponse().getContentAsString()).get("customerId").asLong();

        // Editing Ananya to match Aarav's own name + DOB must fail with 409 Conflict
        mockMvc.perform(put("/api/customers/" + ananyaId)
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new UpdateManagedCustomerRequest(
                                "Aarav Sharma",
                                LocalDate.of(1990, 4, 15),
                                "9876501055",
                                null
                        ))))
                .andExpect(status().isConflict());

        // Valid edit of Ananya
        mockMvc.perform(put("/api/customers/" + ananyaId)
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new UpdateManagedCustomerRequest(
                                "Ananya K Sharma",
                                LocalDate.of(2005, 3, 14),
                                "9876501066",
                                "ananya.k@example.com"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customer.fullName", is("Ananya K Sharma")))
                .andExpect(jsonPath("$.customer.phone", is("9876501066")));

        // Cannot remove self while managed dependents still exist
        mockMvc.perform(delete("/api/customers/1001")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("managed customers before removing")));

        // Remove Ananya (has 0 policies) -> succeeds
        mockMvc.perform(delete("/api/customers/" + ananyaId)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountRemoved", is(false)));

        // Edit self (Rohan) including email -> returns refreshedToken that works on /api/auth/me
        String rohanToken = loginAs("rohan.verma@example.com");
        MvcResult selfEdit = mockMvc.perform(put("/api/customers/1003")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new UpdateManagedCustomerRequest(
                                "Rohan K Verma",
                                LocalDate.of(2000, 1, 10),
                                "9876501999",
                                "rohan.updated@example.com"
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customer.fullName", is("Rohan K Verma")))
                .andExpect(jsonPath("$.refreshedToken").isNotEmpty())
                .andReturn();

        String newRohanToken = objectMapper.readTree(selfEdit.getResponse().getContentAsString())
                .get("refreshedToken").asText();

        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + newRohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email", is("rohan.updated@example.com")))
                .andExpect(jsonPath("$.fullName", is("Rohan K Verma")));

        // Remove self (Rohan, 0 policies, 0 dependents) -> succeeds and disables login
        mockMvc.perform(delete("/api/customers/1003")
                        .header("Authorization", "Bearer " + newRohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountRemoved", is(true)));

        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new LoginRequest("rohan.updated@example.com", "Password@123"))))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void customPolicyRegistrationCalculatesInstallmentsAssignsUniqueNameAndPreventsDuplicates() throws Exception {
        String rohanToken = loginAs("rohan.verma@example.com");
        String aaravToken = loginAs("aarav.sharma@example.com");
        String meeraToken = loginAs("meera.iyer@example.com");

        // Rohan customizes HD-HEALTH-001 (2002): 24m HALF_YEARLY ₹25L No Room Rent Cap + Consumables + Restoration
        MvcResult customRes = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2002L,
                                LocalDate.now(),
                                null,
                                null,
                                true,
                                new PolicyCustomizationOptions(
                                        24,
                                        PremiumFrequency.HALF_YEARLY,
                                        new BigDecimal("2500000.00"),
                                        "NO_ROOM_CAP",
                                        "NONE",
                                        List.of("CONSUMABLES", "RESTORATION"),
                                        null
                                )
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.customized", is(true)))
                .andExpect(jsonPath("$.termMonths", is(24)))
                .andExpect(jsonPath("$.installmentCount", is(4)))
                .andExpect(jsonPath("$.policyNumber", containsString("HDP-")))
                .andExpect(jsonPath("$.policyName", containsString("Custom")))
                .andExpect(jsonPath("$.customizationSummary", containsString("No Room Rent Cap")))
                .andExpect(jsonPath("$.customizationSummary", containsString("Consumables Cover")))
                .andReturn();

        String customPolicyNumber = objectMapper.readTree(customRes.getResponse().getContentAsString())
                .get("policyNumber").asText();

        // Rohan cannot register another policy (standard or custom) for the same product 2002
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + rohanToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2002L,
                                LocalDate.now(),
                                null,
                                null,
                                true,
                                new PolicyCustomizationOptions(
                                        36,
                                        PremiumFrequency.YEARLY,
                                        new BigDecimal("1500000.00"),
                                        "SINGLE_PRIVATE_AC",
                                        "COPAY_10",
                                        List.of(),
                                        "Another Health Plan"
                                )
                        ))))
                .andExpect(status().isConflict());

        // Payment schedule for the custom policy uses the 4 HALF_YEARLY installments and custom name
        mockMvc.perform(get("/api/payments/policies/" + customPolicyNumber)
                        .header("Authorization", "Bearer " + rohanToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.customized", is(true)))
                .andExpect(jsonPath("$.termMonths", is(24)))
                .andExpect(jsonPath("$.installments", hasSize(4)));

        // Aarav registers a custom policy with an explicit unique name
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2002L,
                                LocalDate.now(),
                                null,
                                null,
                                true,
                                new PolicyCustomizationOptions(
                                        24,
                                        PremiumFrequency.YEARLY,
                                        new BigDecimal("1500000.00"),
                                        "NO_ROOM_CAP",
                                        "NONE",
                                        List.of("NCB_BOOSTER"),
                                        "Sharma Family Gold Health"
                                )
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.policyName", is("Sharma Family Gold Health")));

        // Meera cannot reuse the same custom policy name (case-insensitive)
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + meeraToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2001L,
                                LocalDate.now(),
                                null,
                                null,
                                true,
                                new PolicyCustomizationOptions(
                                        360,
                                        PremiumFrequency.YEARLY,
                                        new BigDecimal("10000000.00"),
                                        "LUMP_SUM",
                                        "NONE",
                                        List.of("ADB"),
                                        "sharma family gold health"
                                )
                        ))))
                .andExpect(status().isConflict());

        // Unchanged preset submitted as customized must fail validation with 400
        mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + meeraToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2001L,
                                LocalDate.now(),
                                null,
                                null,
                                true,
                                new PolicyCustomizationOptions(
                                        240,
                                        PremiumFrequency.MONTHLY,
                                        new BigDecimal("5000000.00"),
                                        "LUMP_SUM",
                                        "NONE",
                                        List.of(),
                                        null
                                )
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("No customizations selected")));
    }

    @Test
    void fe1ClaimLifecycleEnforcesDeterministicGatesAndAdminWorkflow() throws Exception {
        String meeraToken = loginAs("meera.iyer@example.com");
        String aaravToken = loginAs("aarav.sharma@example.com");
        String adminToken = loginAs("ops.admin@healthdekho.com");

        // 1. Seeded claim CLM-2027-0001 is accessible to Meera and Admin, forbidden to Aarav
        mockMvc.perform(get("/api/claims/CLM-2027-0001")
                        .header("Authorization", "Bearer " + meeraToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimStatus", is("APPROVED")))
                .andExpect(jsonPath("$.latestAssessment.premiumCompliance", is("COMPLIANT")));

        mockMvc.perform(get("/api/claims/CLM-2027-0001")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isForbidden());

        // 2. Meera files a valid claim on HDP-2026-0002 (FULLY_PAID, within 2026-11-20..2027-11-19)
        MvcResult createdClaim = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + meeraToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                "HDP-2026-0002",
                                LocalDate.of(2027, 4, 10),
                                new BigDecimal("50000.00"),
                                "Inpatient surgical procedure claim.",
                                true
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.claimStatus", is("PENDING_REVIEW")))
                .andExpect(jsonPath("$.documentStatus", is("AVAILABLE")))
                .andExpect(jsonPath("$.documentVerified", is(false)))
                .andExpect(jsonPath("$.latestAssessment.premiumCompliance", is("COMPLIANT")))
                .andExpect(jsonPath("$.latestAssessment.policyValidity", is("VALID")))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(false)))
                .andReturn();

        String validClaimNumber = objectMapper.readTree(createdClaim.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Customer cannot verify documents or record final decisions
        mockMvc.perform(patch("/api/claims/" + validClaimNumber + "/documents")
                        .header("Authorization", "Bearer " + meeraToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.AVAILABLE, true))))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/claims/" + validClaimNumber + "/decision")
                        .header("Authorization", "Bearer " + meeraToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.APPROVED, "Self-approve attempt"))))
                .andExpect(status().isForbidden());

        // Admin cannot approve before supporting documents are verified
        mockMvc.perform(post("/api/claims/" + validClaimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.APPROVED, "Premature approval"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("mandatory business rules failed")));

        // Admin verifies supporting documents -> deterministicEligible becomes true
        mockMvc.perform(patch("/api/claims/" + validClaimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.AVAILABLE, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.documentVerified", is(true)))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(true)));

        // Admin can now approve the claim and decision metadata is persisted
        mockMvc.perform(post("/api/claims/" + validClaimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.APPROVED, "Verified policy, payments, and docs."))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimStatus", is("APPROVED")))
                .andExpect(jsonPath("$.decisions", hasSize(1)))
                .andExpect(jsonPath("$.decisions[0].processingUserId", is("OPS-USER-1004")));
    }

    @Test
    void fe1BlocksApprovalOnPaymentDefaultInvalidDatesAndMissingDocuments() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");
        String adminToken = loginAs("ops.admin@healthdekho.com");

        // 1. Premium compliance & payment default failure on HDP-2026-0001 (installment #2 due 2026-12-20 is PARTIALLY_PAID)
        MvcResult unpaidClaim = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                "HDP-2026-0001",
                                LocalDate.of(2027, 1, 15),
                                new BigDecimal("100000.00"),
                                "Claim submitted while installment #2 is partially paid.",
                                true
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.latestAssessment.premiumCompliance", is("NON_COMPLIANT")))
                .andExpect(jsonPath("$.latestAssessment.paymentDefault", is(true)))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(false)))
                .andReturn();

        String unpaidClaimNumber = objectMapper.readTree(unpaidClaim.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Even after verifying documents, payment default blocks approval
        mockMvc.perform(patch("/api/claims/" + unpaidClaimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.AVAILABLE, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(false)));

        mockMvc.perform(post("/api/claims/" + unpaidClaimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.APPROVED, "Override attempt"))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("cannot be approved")));

        mockMvc.perform(post("/api/claims/" + unpaidClaimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.REJECTED, "Unpaid due premium on claim date."))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimStatus", is("REJECTED")));

        // 2. Managed policyholder claim without documents starts PENDING_DOCUMENTS & validates window/sum insured
        MvcResult holderResult = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Kavya Sharma",
                                LocalDate.of(1994, 5, 10),
                                "9876501999",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long kavyaId = objectMapper.readTree(holderResult.getResponse().getContentAsString())
                .get("customerId").asLong();

        MvcResult kavyaPolicyRes = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2002L,
                                LocalDate.of(2026, 11, 20),
                                null,
                                kavyaId
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String kavyaPolicyNumber = objectMapper.readTree(kavyaPolicyRes.getResponse().getContentAsString())
                .get("policyNumber").asText();

        // Out-of-window claim date & missing documents
        MvcResult invalidClaim = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                kavyaPolicyNumber,
                                LocalDate.of(2028, 1, 5),
                                new BigDecimal("2500000.00"),
                                "Claim outside coverage window and exceeding sum insured.",
                                false
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.claimStatus", is("PENDING_DOCUMENTS")))
                .andExpect(jsonPath("$.documentStatus", is("NOT_AVAILABLE")))
                .andExpect(jsonPath("$.latestAssessment.policyValidity", is("INVALID")))
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(false)))
                .andReturn();

        String invalidClaimNumber = objectMapper.readTree(invalidClaim.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Cannot mark NOT_AVAILABLE documents as verified
        mockMvc.perform(patch("/api/claims/" + invalidClaimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.NOT_AVAILABLE, true))))
                .andExpect(status().isBadRequest());

        // Account holder can list claims including managed policyholder claims
        mockMvc.perform(get("/api/claims")
                        .header("Authorization", "Bearer " + aaravToken)
                        .param("claimNumber", invalidClaimNumber))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content", hasSize(1)))
                .andExpect(jsonPath("$.content[0].customerId", is((int) kavyaId)));
    }

    @Test
    void fe1ReassessmentSucceedsAfterPayingDueInstallmentAndToolsReturnDbSnapshots() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");
        String adminToken = loginAs("ops.admin@healthdekho.com");

        // Verify @Tool callbacks retrieve accurate PostgreSQL/H2 snapshots
        ClaimAssessmentTools.PolicyToolSnapshot policySnapshot =
                claimAssessmentTools.getPolicyDetails("HDP-2026-0002");
        org.assertj.core.api.Assertions.assertThat(policySnapshot.policyStatus()).isEqualTo("FULLY_PAID");
        ClaimAssessmentTools.PaymentComplianceToolSnapshot paymentSnapshot =
                claimAssessmentTools.getPremiumPaymentHistory("HDP-2026-0001", "2027-01-15");
        org.assertj.core.api.Assertions.assertThat(paymentSnapshot.premiumCompliance()).isEqualTo("NON_COMPLIANT");
        org.assertj.core.api.Assertions.assertThat(paymentSnapshot.paymentDefault()).isTrue();
        ClaimAssessmentTools.DocumentToolSnapshot docSnapshot =
                claimAssessmentTools.getDocumentStatus("CLM-2027-0001");
        org.assertj.core.api.Assertions.assertThat(docSnapshot.documentVerified()).isTrue();

        // Aarav files claim on HDP-2026-0001 for 2027-01-15 (installment #2 due 2026-12-20 is partially paid)
        MvcResult createdClaim = mockMvc.perform(post("/api/claims")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new ClaimRegistrationRequest(
                                "HDP-2026-0001",
                                LocalDate.of(2027, 1, 15),
                                new BigDecimal("250000.00"),
                                "Accident hospitalization claim.",
                                true
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.latestAssessment.premiumCompliance", is("NON_COMPLIANT")))
                .andExpect(jsonPath("$.latestAssessment.paymentDefault", is(true)))
                .andReturn();

        String claimNumber = objectMapper.readTree(createdClaim.getResponse().getContentAsString())
                .get("claimNumber").asText();

        // Aarav pays remaining balance (750.00) on installment #2 (ID 4002) within grace period
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                "HDP-2026-0001",
                                "UPI",
                                LocalDate.of(2026, 12, 22),
                                List.of(new InstallmentPaymentRequestItem(4002L, new BigDecimal("750.00")))
                        ))))
                .andExpect(status().isOk());

        // Re-assess claim -> premium compliance flips to COMPLIANT
        mockMvc.perform(post("/api/claims/" + claimNumber + "/assess")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latestAssessment.premiumCompliance", is("COMPLIANT")))
                .andExpect(jsonPath("$.latestAssessment.paymentDefault", is(false)))
                .andExpect(jsonPath("$.assessments", hasSize(2)));

        // Admin verifies documents and approves
        mockMvc.perform(patch("/api/claims/" + claimNumber + "/documents")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new DocumentVerificationRequest(DocumentStatus.AVAILABLE, true))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.latestAssessment.deterministicEligible", is(true)));

        mockMvc.perform(post("/api/claims/" + claimNumber + "/decision")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(
                                new ClaimDecisionRequest(ClaimStatus.APPROVED, "Due installments settled and docs verified."))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.claimStatus", is("APPROVED")));
    }

    @Test
    void policyDeregistrationCustomerRemovalCrossCheckAndDashboardTimelineWorkEndToEnd() throws Exception {
        String aaravToken = loginAs("aarav.sharma@example.com");

        // 1. Create dependent with unpaid policy -> removal blocked with policy list -> deregister (DELETED) -> removal succeeds
        MvcResult dep1Res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Riya Sharma",
                                LocalDate.of(1998, 7, 15),
                                "9876501881",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long riyaId = objectMapper.readTree(dep1Res.getResponse().getContentAsString()).get("customerId").asLong();

        MvcResult riyaPolRes = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2002L,
                                LocalDate.now().minusDays(45),
                                null,
                                riyaId
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String riyaPolicyNumber = objectMapper.readTree(riyaPolRes.getResponse().getContentAsString())
                .get("policyNumber").asText();

        // Dashboard timeline should flag Riya's backdated policy (45 days old -> > 1 month grace period -> PAST_GRACE with 10% penalty)
        mockMvc.perform(get("/api/dashboard/timeline")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pastGraceCount", greaterThan(0)))
                .andExpect(jsonPath("$.items[?(@.policyNumber=='" + riyaPolicyNumber + "')].stage", hasItem("PAST_GRACE")));

        // Removing Riya while policy is active fails with clear policy cross-check message
        mockMvc.perform(delete("/api/customers/" + riyaId)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString(riyaPolicyNumber)))
                .andExpect(jsonPath("$.message", containsString("de-register")));

        // De-register unpaid/unclaimed policy -> hard-deleted (DELETED)
        mockMvc.perform(post("/api/policies/" + riyaPolicyNumber + "/deregister")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("DELETED")));

        // Removing Riya now succeeds
        mockMvc.perform(delete("/api/customers/" + riyaId)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accountRemoved", is(false)));

        // 2. Dependent with a partial payment -> deregister marks CANCELLED -> removal archives dependent -> payment on cancelled policy rejected
        MvcResult dep2Res = mockMvc.perform(post("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new CreateManagedCustomerRequest(
                                "Dev Sharma",
                                LocalDate.of(1996, 3, 20),
                                "9876501882",
                                null
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        long devId = objectMapper.readTree(dep2Res.getResponse().getContentAsString()).get("customerId").asLong();

        MvcResult devPolRes = mockMvc.perform(post("/api/policies")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PolicyRegistrationRequest(
                                2001L,
                                LocalDate.now(),
                                null,
                                devId
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        String devPolicyNumber = objectMapper.readTree(devPolRes.getResponse().getContentAsString())
                .get("policyNumber").asText();

        JsonNode devSchedule = objectMapper.readTree(
                mockMvc.perform(get("/api/payments/policies/" + devPolicyNumber)
                                .header("Authorization", "Bearer " + aaravToken))
                        .andExpect(status().isOk())
                        .andReturn()
                        .getResponse()
                        .getContentAsString()
        );
        long inst1Id = devSchedule.get("installments").get(0).get("installmentId").asLong();
        long inst2Id = devSchedule.get("installments").get(1).get("installmentId").asLong();

        // Partial payment (500 out of 1250) on #1, then remaining 750 + partial 700 across #1 and #2 (1450 total)
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                devPolicyNumber,
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(inst1Id, new BigDecimal("500.00")))
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[0].paymentStatus", is("PARTIALLY_PAID")))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[0].outstandingAmount", is(750.00)));

        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                devPolicyNumber,
                                "CARD",
                                LocalDate.now(),
                                List.of(
                                        new InstallmentPaymentRequestItem(inst1Id, new BigDecimal("750.00")),
                                        new InstallmentPaymentRequestItem(inst2Id, new BigDecimal("700.00"))
                                )
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[0].paymentStatus", is("PAID")))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[1].paymentStatus", is("PARTIALLY_PAID")))
                .andExpect(jsonPath("$.updatedPolicyDetails.installments[1].outstandingAmount", is(550.00)));

        // De-register paid policy -> marked CANCELLED
        mockMvc.perform(post("/api/policies/" + devPolicyNumber + "/deregister")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.action", is("CANCELLED")))
                .andExpect(jsonPath("$.status", is("CANCELLED")));

        // Payment on cancelled policy is rejected
        mockMvc.perform(post("/api/payments")
                        .header("Authorization", "Bearer " + aaravToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new PremiumPaymentRequest(
                                devPolicyNumber,
                                "UPI",
                                LocalDate.now(),
                                List.of(new InstallmentPaymentRequestItem(inst2Id, new BigDecimal("100.00")))
                        ))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message", containsString("cancelled")));

        // Removing Dev now archives Dev and removes them from active GET /api/customers
        mockMvc.perform(delete("/api/customers/" + devId)
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/customers")
                        .header("Authorization", "Bearer " + aaravToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].customerId", not(hasItem((int) devId))));
    }

    private String loginAs(String email) throws Exception {
        MvcResult loginResult = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(new LoginRequest(email, "Password@123"))))
                .andExpect(status().isOk())
                .andReturn();

        return objectMapper.readTree(loginResult.getResponse().getContentAsString())
                .get("token").asText();
    }
}
