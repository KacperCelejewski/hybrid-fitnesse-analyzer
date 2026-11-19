package org.example.planning;

import com.fasterxml.jackson.databind.node.ObjectNode;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;

@RestController
@RequestMapping("/api/plans")
public class TrainingPlanController {

    private final TrainingPlanService service;
    private final PlanProjectionService projectionService;

    public TrainingPlanController(TrainingPlanService service, PlanProjectionService projectionService) {
        this.service = service;
        this.projectionService = projectionService;
    }

    @GetMapping("/current")
    public ResponseEntity<TrainingPlanResponse> current(Authentication auth) {
        return response(service.current(auth.getName()));
    }

    @GetMapping("/{id}/projection")
    public ResponseEntity<PlanProjectionResponse> projection(Authentication auth, @PathVariable Long id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(projectionService.get(auth.getName(), id));
    }

    @PostMapping("/generate")
    public ResponseEntity<TrainingPlanResponse> generate(Authentication auth, @Valid @RequestBody GeneratePlanRequest request) {
        return response(service.generate(auth.getName(), request));
    }

    @PatchMapping("/{id}/days/{date}")
    public ResponseEntity<TrainingPlanResponse> updateDay(Authentication auth, @PathVariable Long id,
                                                          @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
                                                          LocalDate date, @RequestBody ObjectNode changes) {
        return response(service.updateDay(auth.getName(), id, date, changes));
    }

    private static ResponseEntity<TrainingPlanResponse> response(TrainingPlanResponse plan) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(plan);
    }
}
