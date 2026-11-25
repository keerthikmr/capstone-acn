package com.healthdekho.ims.controller;

import com.healthdekho.ims.dto.RecommendationRequestDto;
import com.healthdekho.ims.dto.RecommendationResponseDto;
import com.healthdekho.ims.security.AuthenticatedUser;
import com.healthdekho.ims.service.RecommendationService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/recommendations")
public class RecommendationController {

    private final RecommendationService recommendationService;

    public RecommendationController(RecommendationService recommendationService) {
        this.recommendationService = recommendationService;
    }

    @PostMapping
    public ResponseEntity<RecommendationResponseDto> generateRecommendations(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody RecommendationRequestDto request
    ) {
        RecommendationResponseDto response = recommendationService.generateRecommendations(
                user.getCustomerId(),
                request
        );
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping
    public ResponseEntity<List<RecommendationResponseDto>> getRecommendationHistory(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(recommendationService.getRecommendationHistory(user.getCustomerId()));
    }
}
