package com.healthdekho.ims.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.healthdekho.ims.entity.InsuranceProduct;
import com.healthdekho.ims.entity.PolicyType;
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
    private final String openAiApiKey;
    private final String configuredModelName;

    public SpringAiRecommendationAdvisor(
            ObjectProvider<ChatClient.Builder> chatClientBuilderProvider,
            ObjectMapper objectMapper,
            @Value("${app.ai.mock-enabled:false}") boolean mockEnabled,
            @Value("${spring.ai.openai.api-key:}") String openAiApiKey,
            @Value("${app.ai.model-name:gpt-4o-mini}") String configuredModelName
    ) {
        this.chatClientBuilderProvider = chatClientBuilderProvider;
        this.objectMapper = objectMapper;
        this.mockEnabled = mockEnabled;
        this.openAiApiKey = openAiApiKey;
        this.configuredModelName = configuredModelName;
    }

    public AdvisorResult advise(
            int calculatedAge,
            String insuranceGoals,
            String preferredTerm,
            PolicyType preferredPolicyType,
            List<InsuranceProduct> eligibleProducts
    ) {
        if (eligibleProducts.isEmpty()) {
            return new AdvisorResult(configuredModelName, List.of());
        }

        if (canUseLiveModel()) {
            Optional<List<RecommendedChoice>> liveChoices = invokeSpringAiModel(
                    calculatedAge,
                    insuranceGoals,
                    preferredTerm,
                    preferredPolicyType,
                    eligibleProducts
            );
            if (liveChoices.isPresent() && !liveChoices.get().isEmpty()) {
                return new AdvisorResult(configuredModelName, liveChoices.get());
            }
        }

        List<RecommendedChoice> fallbackChoices = buildDeterministicRecommendations(
                calculatedAge,
                insuranceGoals,
                preferredTerm,
                preferredPolicyType,
                eligibleProducts
        );
        String effectiveModel = mockEnabled ? configuredModelName : configuredModelName + " (deterministic-fallback)";
        return new AdvisorResult(effectiveModel, fallbackChoices);
    }

    private boolean canUseLiveModel() {
        if (mockEnabled) {
            return false;
        }
        if (chatClientBuilderProvider.getIfAvailable() == null) {
            return false;
        }
        if (openAiApiKey == null || openAiApiKey.isBlank()) {
            return false;
        }
        return !openAiApiKey.equals("sk-placeholder-set-via-env")
                && !openAiApiKey.equals("your-api-key-here");
    }

    private Optional<List<RecommendedChoice>> invokeSpringAiModel(
            int calculatedAge,
            String insuranceGoals,
            String preferredTerm,
            PolicyType preferredPolicyType,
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
                            "policyType", p.getPolicyType().name(),
                            "termMonths", p.getTermMonths(),
                            "premiumFrequency", p.getPremiumFrequency().name(),
                            "premiumAmount", p.getPremiumAmount(),
                            "sumInsured", p.getSumInsured(),
                            "entryAgeRange", p.getMinEntryAge() + "-" + p.getMaxEntryAge()
                    ))
                    .toList();

            String catalogJson = serializeCatalog(catalogPayload);
            String userPrompt = """
                    Customer Profile:
                    - Calculated Age: %d years
                    - Insurance Goals: %s
                    - Preferred Term: %s
                    - Preferred Policy Type: %s

                    Eligible Insurance Products (ONLY recommend from this list using exact productCode):
                    %s

                    Rank up to 3 most suitable products. Use suitability values HIGH, MEDIUM, or LOW.
                    Provide a concise, specific recommendation reason for each selected product.
                    """.formatted(
                    calculatedAge,
                    insuranceGoals != null && !insuranceGoals.isBlank() ? insuranceGoals : "General protection",
                    preferredTerm != null && !preferredTerm.isBlank() ? preferredTerm : "Flexible",
                    preferredPolicyType != null ? preferredPolicyType.name() : "ANY",
                    catalogJson
            );

            AiRecommendationOutput aiOutput = builder.build()
                    .prompt()
                    .system("You are an insurance product advisor for HealthDekho. "
                            + "Only recommend products present in the provided eligible catalog. "
                            + "Never invent product codes or alter pricing.")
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
            }

            return validated.isEmpty() ? Optional.empty() : Optional.of(validated);
        } catch (Exception ex) {
            log.warn("Spring AI model invocation failed, using deterministic fallback: {}", ex.getMessage());
            return Optional.empty();
        }
    }

    private List<RecommendedChoice> buildDeterministicRecommendations(
            int calculatedAge,
            String insuranceGoals,
            String preferredTerm,
            PolicyType preferredPolicyType,
            List<InsuranceProduct> eligibleProducts
    ) {
        Integer desiredTermMonths = parsePreferredTermMonths(preferredTerm);
        String goalsLower = insuranceGoals == null ? "" : insuranceGoals.toLowerCase(Locale.ROOT);

        List<ScoredProduct> ranked = eligibleProducts.stream()
                .map(product -> scoreProduct(product, calculatedAge, goalsLower, desiredTermMonths, preferredPolicyType))
                .sorted(Comparator.comparingInt(ScoredProduct::score).reversed()
                        .thenComparing(sp -> sp.product().getProductId()))
                .limit(3)
                .toList();

        return ranked.stream()
                .map(sp -> new RecommendedChoice(
                        sp.product(),
                        sp.score() >= 50 ? "HIGH" : (sp.score() >= 25 ? "MEDIUM" : "LOW"),
                        buildReason(sp.product(), calculatedAge, preferredPolicyType, desiredTermMonths, goalsLower)
                ))
                .toList();
    }

    private ScoredProduct scoreProduct(
            InsuranceProduct product,
            int age,
            String goalsLower,
            Integer desiredTermMonths,
            PolicyType preferredPolicyType
    ) {
        int score = 15;

        if (preferredPolicyType != null && product.getPolicyType() == preferredPolicyType) {
            score += 40;
        }

        if (desiredTermMonths != null) {
            int diff = Math.abs(product.getTermMonths() - desiredTermMonths);
            if (diff == 0) {
                score += 30;
            } else if (diff <= 24) {
                score += 20;
            } else if (diff <= 60) {
                score += 10;
            }
        }

        score += switch (product.getPolicyType()) {
            case TERM -> (goalsLower.contains("term") || goalsLower.contains("family")
                    || goalsLower.contains("income") || goalsLower.contains("protection")) ? 25 : 0;
            case HEALTH -> (goalsLower.contains("health") || goalsLower.contains("medical")
                    || goalsLower.contains("critical") || goalsLower.contains("hospital")) ? 25 : 0;
            case SAVINGS -> (goalsLower.contains("saving") || goalsLower.contains("wealth")
                    || goalsLower.contains("retire") || goalsLower.contains("corpus")) ? 25 : 0;
        };

        if (age >= product.getMinEntryAge() && age <= product.getMaxEntryAge()) {
            score += 10;
        }

        return new ScoredProduct(product, score);
    }

    private String buildReason(
            InsuranceProduct product,
            int age,
            PolicyType preferredPolicyType,
            Integer desiredTermMonths,
            String goalsLower
    ) {
        List<String> reasons = new ArrayList<>();
        if (preferredPolicyType != null && product.getPolicyType() == preferredPolicyType) {
            reasons.add("matches your preferred %s category".formatted(preferredPolicyType.name()));
        }
        if (desiredTermMonths != null && Math.abs(product.getTermMonths() - desiredTermMonths) <= 24) {
            reasons.add("its %d-month term aligns closely with your %d-month target"
                    .formatted(product.getTermMonths(), desiredTermMonths));
        }
        if (!goalsLower.isBlank()) {
            reasons.add("supports your goal profile at entry age %d".formatted(age));
        }
        if (reasons.isEmpty()) {
            reasons.add("eligible %s plan with %s billing and %s coverage"
                    .formatted(product.getPolicyType().name(), product.getPremiumFrequency().name(), product.getSumInsured()));
        }
        String joined = String.join("; ", reasons);
        return Character.toUpperCase(joined.charAt(0)) + joined.substring(1) + ".";
    }

    private Integer parsePreferredTermMonths(Object termInput) {
        if (termInput instanceof Integer months) {
            return months > 0 ? months : null;
        }
        if (termInput instanceof String text && !text.isBlank()) {
            Matcher matcher = TERM_DIGITS_PATTERN.matcher(text);
            if (!matcher.find()) {
                return null;
            }
            int value = Integer.parseInt(matcher.group(1));
            String lower = text.toLowerCase(Locale.ROOT);
            return lower.contains("month") ? value : value * 12;
        }
        return null;
    }

    private String normalizeSuitability(String raw) {
        if (raw == null || raw.isBlank()) {
            return "MEDIUM";
        }
        String upper = raw.trim().toUpperCase(Locale.ROOT);
        return switch (upper) {
            case "HIGH", "MEDIUM", "LOW" -> upper;
            default -> "MEDIUM";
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
            String suitability,
            String reason
    ) {
    }

    public record AdvisorResult(
            String modelName,
            List<RecommendedChoice> choices
    ) {
    }
}
