package com.healthdekho.ims.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.entity.InsuranceProduct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Spring AI integration component that generates personalized recommendations strictly bounded
 * to eligible active products retrieved from PostgreSQL, with deterministic fallback support.
 */
@Component
public class SpringAiRecommendationAdvisor {

    private static final Logger log = LoggerFactory.getLogger(SpringAiRecommendationAdvisor.class);
    private static final Pattern TERM_DIGITS_PATTERN = Pattern.compile("(\\d+)");

    private final ObjectProvider<ChatClient.Builder> chatClientBuilderProvider;
    private final ObjectMapper objectMapper;
    private final boolean mockEnabled;
    private final String configuredModelName;

    public SpringAiRecommendationAdvisor(
            ObjectProvider<ChatClient.Builder> chatClientBuilderProvider,
            ObjectMapper objectMapper,
            @Value("${app.ai.mock-enabled:false}") boolean mockEnabled,
            @Value("${app.ai.model-name:global.anthropic.claude-haiku-4-5-20251001-v1:0}") String configuredModelName
    ) {
        this.chatClientBuilderProvider = chatClientBuilderProvider;
        this.objectMapper = objectMapper;
        this.mockEnabled = mockEnabled;
        this.configuredModelName = configuredModelName;
    }

    public AdvisorResult advise(
            int customerAge,
            String customerGoal,
            String preferredTerm,
            String preferredPolicyType,
            List<InsuranceProduct> eligibleProducts
    ) {
        if (eligibleProducts.isEmpty()) {
            return new AdvisorResult(configuredModelName, List.of());
        }

        if (canUseLiveModel()) {
            Optional<List<RecommendedChoice>> liveChoices = invokeSpringAiModel(
                    customerAge,
                    customerGoal,
                    preferredTerm,
                    preferredPolicyType,
                    eligibleProducts
            );
            if (liveChoices.isPresent() && !liveChoices.get().isEmpty()) {
                return new AdvisorResult(configuredModelName, liveChoices.get());
            }
        }

        List<RecommendedChoice> fallbackChoices = buildDeterministicRecommendations(
                customerAge,
                customerGoal,
                preferredTerm,
                preferredPolicyType,
                eligibleProducts
        );
        String effectiveModel = mockEnabled ? configuredModelName : configuredModelName + " (deterministic-fallback)";
        return new AdvisorResult(effectiveModel, fallbackChoices);
    }

    private boolean canUseLiveModel() {
        return !mockEnabled && chatClientBuilderProvider.getIfAvailable() != null;
    }

    private Optional<List<RecommendedChoice>> invokeSpringAiModel(
            int customerAge,
            String customerGoal,
            String preferredTerm,
            String preferredPolicyType,
            List<InsuranceProduct> eligibleProducts
    ) {
        try {
            ChatClient.Builder builder = chatClientBuilderProvider.getIfAvailable();
            if (builder == null) {
                return Optional.empty();
            }

            Map<String, InsuranceProduct> byCode = new LinkedHashMap<>();
            for (InsuranceProduct product : eligibleProducts) {
                byCode.put(product.getProductCode().toUpperCase(Locale.ROOT), product);
            }

            List<Map<String, Object>> catalogPayload = eligibleProducts.stream()
                    .map(p -> Map.<String, Object>of(
                            "productCode", p.getProductCode(),
                            "policyName", p.getPolicyName(),
                            "policyType", p.getPolicyType(),
                            "policyTermYears", p.getPolicyTermYears(),
                            "premiumFrequency", p.getPremiumFrequency().name(),
                            "premiumAmount", p.getPremiumAmount(),
                            "sumInsured", p.getSumInsured(),
                            "entryAgeRange", p.getMinEntryAge() + "-" + p.getMaxEntryAge()
                    ))
                    .toList();

            String catalogJson = serializeCatalog(catalogPayload);
            int targetCount = Math.min(3, eligibleProducts.size());
            String userPrompt = """
                    Customer Profile:
                    - Customer Age: %d years
                    - Customer Goal: %s
                    - Preferred Term: %s
                    - Preferred Policy Type: %s

                    Eligible Insurance Products (ONLY recommend from this list using exact productCode):
                    %s

                    Return exactly %d ranked product recommendation(s) from the eligible list above, ordered from strongest fit to weakest fit.
                    Include the best primary match(es) AND closer/secondary or alternative eligible matches so up to 3 options are compared whenever available.
                    Assign suitability values strictly as HIGH, MEDIUM, or LOW based on match strength:
                    - HIGH: strong match for preferred policy type, term, and/or stated goal
                    - MEDIUM: partial or closer match (e.g., aligns with age/term or related protection needs)
                    - LOW: broader eligible alternative from the catalog
                    Provide a concise, specific recommendation reason for each selected product.
                    """.formatted(
                    customerAge,
                    customerGoal != null && !customerGoal.isBlank() ? customerGoal : "General protection",
                    preferredTerm != null && !preferredTerm.isBlank() ? preferredTerm : "Flexible",
                    preferredPolicyType != null && !preferredPolicyType.isBlank() ? preferredPolicyType : "ANY",
                    catalogJson,
                    targetCount
            );

            AiRecommendationOutput aiOutput = builder.build()
                    .prompt()
                    .system("You are an insurance product advisor for HealthDekho. "
                            + "Only recommend products present in the provided eligible catalog. "
                            + "Never invent product codes or alter pricing. "
                            + "Always rank up to 3 eligible products including secondary/closer matches with distinct HIGH, MEDIUM, or LOW suitability labels.")
                    .user(userPrompt)
                    .call()
                    .entity(AiRecommendationOutput.class);

            if (aiOutput == null || aiOutput.recommendations() == null) {
                return Optional.empty();
            }

            List<RecommendedChoice> validated = new ArrayList<>();
            Map<Long, Boolean> seenProductIds = new LinkedHashMap<>();

            for (AiRecommendationOutput.AiRecommendedProductItem item : aiOutput.recommendations()) {
                if (item.productCode() == null) {
                    continue;
                }
                InsuranceProduct matched = byCode.get(item.productCode().trim().toUpperCase(Locale.ROOT));
                if (matched == null || seenProductIds.containsKey(matched.getProductId())) {
                    continue;
                }
                seenProductIds.put(matched.getProductId(), Boolean.TRUE);
                String suitability = normalizeSuitability(item.suitability());
                String reason = (item.reason() != null && !item.reason().isBlank())
                        ? item.reason().trim()
                        : "Aligned with your age profile and stated insurance goals.";
                validated.add(new RecommendedChoice(matched, suitability, reason));
                if (validated.size() >= targetCount) {
                    break;
                }
            }

            if (validated.isEmpty()) {
                return Optional.empty();
            }

            if (validated.size() < targetCount) {
                List<InsuranceProduct> remaining = eligibleProducts.stream()
                        .filter(p -> !seenProductIds.containsKey(p.getProductId()))
                        .toList();
                List<RecommendedChoice> supplemental = buildDeterministicRecommendations(
                        customerAge,
                        customerGoal,
                        preferredTerm,
                        preferredPolicyType,
                        remaining,
                        targetCount - validated.size()
                );
                validated.addAll(supplemental);
            }

            return Optional.of(validated);
        } catch (Exception ex) {
            log.warn("Spring AI Bedrock model invocation failed, using deterministic fallback: {}", ex.getMessage());
            return Optional.empty();
        }
    }

    private List<RecommendedChoice> buildDeterministicRecommendations(
            int customerAge,
            String customerGoal,
            String preferredTerm,
            String preferredPolicyType,
            List<InsuranceProduct> eligibleProducts
    ) {
        return buildDeterministicRecommendations(
                customerAge,
                customerGoal,
                preferredTerm,
                preferredPolicyType,
                eligibleProducts,
                3
        );
    }

    private List<RecommendedChoice> buildDeterministicRecommendations(
            int customerAge,
            String customerGoal,
            String preferredTerm,
            String preferredPolicyType,
            List<InsuranceProduct> eligibleProducts,
            int maxResults
    ) {
        Integer desiredTermYears = parsePreferredTermYears(preferredTerm);
        String goalsLower = customerGoal == null ? "" : customerGoal.toLowerCase(Locale.ROOT);
        String normalizedPrefType = preferredPolicyType == null ? "" : preferredPolicyType.trim().toUpperCase(Locale.ROOT);

        List<ScoredProduct> ranked = eligibleProducts.stream()
                .map(product -> scoreProduct(product, customerAge, goalsLower, desiredTermYears, normalizedPrefType))
                .sorted(Comparator.comparingInt(ScoredProduct::score).reversed()
                        .thenComparing(sp -> sp.product().getProductId()))
                .limit(maxResults)
                .toList();

        return ranked.stream()
                .map(sp -> {
                    String level = sp.score() >= 65 ? "HIGH" : (sp.score() >= 30 ? "MEDIUM" : "LOW");
                    return new RecommendedChoice(
                            sp.product(),
                            level + " — Recommended based on the customer goal and available product information.",
                            buildReason(sp.product(), customerAge, normalizedPrefType, desiredTermYears, goalsLower)
                    );
                })
                .toList();
    }

    private ScoredProduct scoreProduct(
            InsuranceProduct product,
            int age,
            String goalsLower,
            Integer desiredTermYears,
            String preferredPolicyType
    ) {
        int score = 15;
        String productTypeUpper = product.getPolicyType() != null
                ? product.getPolicyType().trim().toUpperCase(Locale.ROOT)
                : "";

        if (!preferredPolicyType.isEmpty() && productTypeUpper.equals(preferredPolicyType)) {
            score += 40;
        }

        if (desiredTermYears != null) {
            int diff = Math.abs(product.getPolicyTermYears() - desiredTermYears);
            if (diff == 0) {
                score += 30;
            } else if (diff <= 2) {
                score += 20;
            } else if (diff <= 5) {
                score += 10;
            }
        }

        if ((productTypeUpper.contains("LIFE") || productTypeUpper.contains("TERM"))
                && (goalsLower.contains("life") || goalsLower.contains("term")
                || goalsLower.contains("family") || goalsLower.contains("income")
                || goalsLower.contains("protection") || goalsLower.contains("dependent"))) {
            score += 25;
        } else if (productTypeUpper.contains("HEALTH")
                && (goalsLower.contains("health") || goalsLower.contains("medical")
                || goalsLower.contains("family") || goalsLower.contains("hospital"))) {
            score += 25;
        } else if (productTypeUpper.contains("MOTOR")
                && (goalsLower.contains("motor") || goalsLower.contains("vehicle")
                || goalsLower.contains("car") || goalsLower.contains("bike") || goalsLower.contains("auto"))) {
            score += 25;
        } else if (productTypeUpper.contains("SAVING")
                && (goalsLower.contains("saving") || goalsLower.contains("wealth")
                || goalsLower.contains("retire") || goalsLower.contains("corpus"))) {
            score += 25;
        }

        if (age >= product.getMinEntryAge() && age <= product.getMaxEntryAge()) {
            score += 10;
        }

        return new ScoredProduct(product, score);
    }

    private String buildReason(
            InsuranceProduct product,
            int age,
            String preferredPolicyType,
            Integer desiredTermYears,
            String goalsLower
    ) {
        List<String> reasons = new ArrayList<>();
        if (!preferredPolicyType.isEmpty()
                && product.getPolicyType() != null
                && product.getPolicyType().trim().equalsIgnoreCase(preferredPolicyType)) {
            reasons.add("matches your preferred %s category".formatted(preferredPolicyType));
        }
        if (desiredTermYears != null && Math.abs(product.getPolicyTermYears() - desiredTermYears) <= 2) {
            reasons.add("its %d-year term aligns closely with your %d-year target"
                    .formatted(product.getPolicyTermYears(), desiredTermYears));
        }
        if (!goalsLower.isBlank()) {
            reasons.add("supports your goal profile at entry age %d".formatted(age));
        }
        if (reasons.isEmpty()) {
            reasons.add("eligible %s plan with %s billing and %s coverage"
                    .formatted(product.getPolicyType(), product.getPremiumFrequency().name(), product.getSumInsured()));
        }
        String joined = String.join("; ", reasons);
        return Character.toUpperCase(joined.charAt(0)) + joined.substring(1) + ".";
    }

    private Integer parsePreferredTermYears(String text) {
        if (text == null || text.isBlank()) {
            return null;
        }
        Matcher matcher = TERM_DIGITS_PATTERN.matcher(text);
        if (!matcher.find()) {
            return null;
        }
        int value = Integer.parseInt(matcher.group(1));
        if (value <= 0) {
            return null;
        }
        String lower = text.toLowerCase(Locale.ROOT);
        return lower.contains("month") ? Math.max(1, (int) Math.round(value / 12.0)) : value;
    }

    private String normalizeSuitability(String raw) {
        if (raw == null || raw.isBlank()) {
            return "MEDIUM";
        }
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "HIGH", "MEDIUM", "LOW" -> upper;
            default -> raw.trim();
        };
    }

    private String serializeCatalog(List<Map<String, Object>> catalogPayload) {
        try {
            return objectMapper.writeValueAsString(catalogPayload);
        } catch (JsonProcessingException ex) {
            return catalogPayload.toString();
        }
    }

    private record ScoredProduct(InsuranceProduct product, int score) {
    }

    public record RecommendedChoice(
            InsuranceProduct product,
            String suitabilityDescription,
            String reason
    ) {
    }

    public record AdvisorResult(
            String modelName,
            List<RecommendedChoice> choices
    ) {
    }
}
